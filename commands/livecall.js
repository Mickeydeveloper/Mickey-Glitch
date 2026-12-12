const path = require('path');
const { spawnSync, spawn } = require('child_process');
const isOwnerOrSudo = require('../lib/isOwner');

// Link ya BBC News Live uliyotoa
const DEFAULT_LIVE_URL = 'https://vs-hls-push-ww-live.akamaized.net/x=4/i=urn:bbc:pips:service:bbc_news_channel_hd/t=3840/v=pv14/b=5070016/main.m3u8';
const MAX_CALL_DURATION_SECONDS = Number(process.env.CALL_MAX_DURATION_SECONDS || 3600); // Default: Saa 1

const activeSockets = new WeakSet();
const voipManagers = new WeakMap();

/**
 * Inatengeneza Local Proxy ya Live Stream (HLS to MPEG-TS)
 * Hii inasaidia Baileys kusoma stream vizuri bila kukatika (buffering).
 */
async function createLiveStreamProxy(sourceUrl) {
    return new Promise((resolve, reject) => {
        const ffmpegPath = process.env.FFMPEG_PATH || require('ffmpeg-static') || 'ffmpeg';
        
        // Tunatumia ffmpeg kupokea HLS (.m3u8) na kuitoa kama MPEG-TS (pipe:1)
        const ffmpeg = spawn(ffmpegPath, [
            '-i', sourceUrl,
            '-c:v', 'copy',      // Copy video codec (ili kuepuka CPU kubwa)
            '-c:a', 'aac',       // Convert audio to AAC
            '-f', 'mpegts',      // Output format inayokubalika kirahisi
            'pipe:1'
        ]);

        let isResolved = false;

        ffmpeg.stderr.on('data', (data) => {
            const msg = data.toString();
            if (msg.includes('Stream #') || msg.includes('Output #')) {
                if (!isResolved) {
                    isResolved = true;
                    resolve(ffmpeg); // Stream ipo tayari
                }
            }
        });

        ffmpeg.on('error', (err) => {
            if (!isResolved) { isResolved = true; reject(err); }
        });

        ffmpeg.on('close', (code) => {
            if (!isResolved) { isResolved = true; reject(new Error(`FFmpeg imefungwa (Code: ${code})`)); }
        });
    });
}

async function liveCallCommand(sock, chatId, message, args = []) {
    const senderId = message.key.participant || message.key.remoteJid;
    const canCall = message.key.fromMe || await isOwnerOrSudo(senderId, sock, chatId);

    if (!canCall) {
        await sock.sendMessage(chatId, { text: 'Command hii inapatikana kwa owner/sudo pekee.' }, { quoted: message });
        return;
    }

    // Matumizi: .livecall <namba> [sekunde] [custom_m3u8_url]
    const phoneNumber = String(args[0] || '').replace(/\D/g, '');
    const durationSeconds = Number(args[1] || 60);
    const customUrl = args[2] || DEFAULT_LIVE_URL;

    if (!/^\d{8,15}$/.test(phoneNumber) || !Number.isInteger(durationSeconds) || durationSeconds < 10) {
        await sock.sendMessage(chatId, {
            text: `Matumizi: .livecall <namba> [sekunde] [m3u8_url]\nMfano: .livecall 255712345678 60`,
        }, { quoted: message });
        return;
    }

    if (activeSockets.has(sock)) {
        await sock.sendMessage(chatId, { text: 'Kuna call nyingine inaendelea. Maliza kwanza.' }, { quoted: message });
        return;
    }

    activeSockets.add(sock);
    let ffmpegProcess = null;

    try {
        const ffmpegPath = process.env.FFMPEG_PATH || require('ffmpeg-static') || 'ffmpeg';
        const ffmpegCheck = spawnSync(ffmpegPath, ['-version'], { stdio: 'ignore', timeout: 5000 });
        if (ffmpegCheck.error || ffmpegCheck.status !== 0) throw new Error('ffmpeg haipatikani.');

        await sock.sendMessage(chatId, { text: `⏳ Inaandaa live stream kutoka Channel...` }, { quoted: message });

        // 1. Anzisha FFmpeg Proxy
        ffmpegProcess = await createLiveStreamProxy(customUrl);

        await sock.sendMessage(chatId, { text: `📞 Inapiga Live Call kwenda +${phoneNumber}...` }, { quoted: message });

        const authenticatedJid = sock.user?.id || sock.authState?.creds?.me?.id;
        if (!sock.ws || !authenticatedJid) throw new Error('Socket haijaunganishwa.');

        // 2. Andaa Voip Manager
        let voip = voipManagers.get(sock);
        if (!voip) {
            const VoipManager = (await import('@whiskeysockets/baileys/lib/VoipJS/index.js')).default;
            voip = new VoipManager(sock, {
                maxConcurrentCalls: 1,
                maxCallsPerHour: 6,
                maxCallsPerDay: 12,
                minIntervalMs: 10000,
                voipLogLevel: 'silent', // Punguza logs zisizohitajika
            });
            voipManagers.set(sock, voip);
        }
        await voip.listen();

        // 3. Piga Call ukitumia Stream ya FFmpeg
        // Tunapitisha 'pipe:0' au stream pipe moja kwa moja
        const call = await voip.call(phoneNumber, 'pipe:0', '720p', {
            video: true,
            autoEndCall: false,
            inputStream: ffmpegProcess.stdout // Hapa tunasambaza live data
        });

        call.on('ringing', () => {
            void sock.sendMessage(chatId, { text: `🔔 Live Call inaita +${phoneNumber}...` }).catch(() => {});
        });
        
        call.on('connected', () => {
            void sock.sendMessage(chatId, { text: '✅ Live Call imeunganishwa! Channel inatiririka sasa.' }).catch(() => {});
        });

        let callError = null;
        const hangupCall = () => {
            if (ffmpegProcess) ffmpegProcess.kill('SIGKILL');
            void call.hangup().catch(() => {});
        };

        call.on('error', (error) => {
            callError = error;
            hangupCall();
        });

        const durationTimer = setTimeout(() => {
            hangupCall();
        }, durationSeconds * 1000);

        const reason = await new Promise((resolve) => {
            call.once('ended', resolve);
        }).finally(() => clearTimeout(durationTimer));

        if (callError) throw callError;

        await sock.sendMessage(chatId, { text: `📴 Live Call imeisha (${reason}).` }, { quoted: message });

    } catch (error) {
        console.error('[LIVECALL] Error:', error?.message || error);
        if (ffmpegProcess) ffmpegProcess.kill('SIGKILL');
        await sock.sendMessage(chatId, {
            text: `❌ Imeshindikana kupiga Live Call: ${error?.message || 'hitilafu isiyojulikana'}.`,
        }, { quoted: message });
    } finally {
        activeSockets.delete(sock);
    }
}

liveCallCommand.description = 'Piga Live Call ya Channel (M3U8) kwenye WhatsApp (owner/sudo pekee)';
liveCallCommand.category = 'OWNER';
liveCallCommand.aliases = ['livecall', 'lcall'];

module.exports = liveCallCommand;