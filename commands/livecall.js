const path = require('path');
const { spawnSync, spawn } = require('child_process');
const isOwnerOrSudo = require('../lib/isOwner');

// Link ya BBC News Live
const DEFAULT_LIVE_URL = 'https://vs-hls-push-ww-live.akamaized.net/x=4/i=urn:bbc:pips:service:bbc_news_channel_hd/t=3840/v=pv14/b=5070016/main.m3u8';

const activeSockets = new WeakSet();
const voipManagers = new WeakMap();

async function createLiveStreamProxy(sourceUrl) {
    return new Promise((resolve, reject) => {
        const ffmpegPath = process.env.FFMPEG_PATH || require('ffmpeg-static') || 'ffmpeg';
        
        // 🔥 TUMIA VIGEZO VYA KULAZIMISHA FFMPEG ISOME STREAM
        const ffmpeg = spawn(ffmpegPath, [
            // Lazimisha ffmpeg isome link yoyote (hata kama ina alama maalum)
            '-allowed_extensions', 'ALL', 
            '-extension_picky', 'false',
            // Ongeza User-Agent ya Browser ili BBC isikatae request
            '-user_agent', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
            '-referer', 'https://www.bbc.com/',
            // Weka buffer ndogo ili kuanza haraka
            '-analyzeduration', '10M',
            '-probesize', '10M',
            '-i', sourceUrl,
            '-c:v', 'copy',      // Copy video codec (Spare CPU)
            '-c:a', 'aac',       // Convert audio to AAC
            '-f', 'mpegts',      // Output format
            'pipe:1'
        ]);

        let isResolved = false;
        let hasStarted = false;

        // Kama ffmpeg inatoa data (stdout), inamaanisha imefanikiwa kusoma stream
        ffmpeg.stdout.on('data', () => {
            if (!isResolved) {
                isResolved = true;
                resolve(ffmpeg);
            }
        });

        // Rekodi stderr ili tuone kama kuna tatizo
        ffmpeg.stderr.on('data', (data) => {
            const msg = data.toString();
            // Kama tunaona 'Stream #' au 'Output #', inamaanisha imeanza vizuri
            if (msg.includes('Stream #') || msg.includes('Output #')) {
                hasStarted = true;
            }
        });

        ffmpeg.on('error', (err) => {
            if (!isResolved) { isResolved = true; reject(err); }
        });

        ffmpeg.on('close', (code) => {
            if (!isResolved) { 
                isResolved = true; 
                reject(new Error(`FFmpeg imefungwa (Code: ${code}). Link ya BBC inaweza kuwa na kizuizi au haipatikani.`)); 
            }
        });

        // Subiri hadi sekunde 15 kama stream haijaanza
        setTimeout(() => {
            if (!isResolved && !hasStarted) {
                ffmpeg.kill('SIGKILL');
                reject(new Error('Muda wa kusubiri stream umeisha (Timeout). Link ya BBC haijajibu.'));
            }
        }, 15000);
    });
}

async function liveCallCommand(sock, chatId, message, args = []) {
    const senderId = message.key.participant || message.key.remoteJid;
    const canCall = message.key.fromMe || await isOwnerOrSudo(senderId, sock, chatId);

    if (!canCall) {
        await sock.sendMessage(chatId, { text: 'Command hii inapatikana kwa owner/sudo pekee.' }, { quoted: message });
        return;
    }

    // Matumizi: .livecall <namba> [custom_m3u8_url]
    const phoneNumber = String(args[0] || '').replace(/\D/g, '');
    const customUrl = args[1] || DEFAULT_LIVE_URL;

    if (!/^\d{8,15}$/.test(phoneNumber)) {
        await sock.sendMessage(chatId, {
            text: `Matumizi: .livecall <namba> [m3u8_url]\nMfano: .livecall 255712345678`,
        }, { quoted: message });
        return;
    }

    if (activeSockets.has(sock)) {
        await sock.sendMessage(chatId, { text: 'Kuna call nyingine inaendelea. Maliza kwanza.' }, { quoted: message });
        return;
    }

    activeSockets.add(sock);
    let ffmpegProcess = null;
    let call = null;

    try {
        const ffmpegPath = process.env.FFMPEG_PATH || require('ffmpeg-static') || 'ffmpeg';
        const ffmpegCheck = spawnSync(ffmpegPath, ['-version'], { stdio: 'ignore', timeout: 5000 });
        if (ffmpegCheck.error || ffmpegCheck.status !== 0) throw new Error('ffmpeg haipatikani.');

        await sock.sendMessage(chatId, { text: `⏳ Inaandaa live stream kutoka Channel...` }, { quoted: message });

        // 1. Anzisha FFmpeg Proxy na Vigezo vipya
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
                voipLogLevel: 'silent', 
            });
            voipManagers.set(sock, voip);
        }
        await voip.listen();

        // 3. Piga Call ukitumia Stream ya FFmpeg
        call = await voip.call(phoneNumber, 'pipe:0', '720p', {
            video: true,
            autoEndCall: false,
            inputStream: ffmpegProcess.stdout 
        });

        call.on('ringing', () => {
            void sock.sendMessage(chatId, { text: `🔔 Live Call inaita +${phoneNumber}...` }).catch(() => {});
        });
        
        call.on('connected', () => {
            void sock.sendMessage(chatId, { text: '✅ Live Call imeunganishwa! Channel inatiririka sasa.' }).catch(() => {});
        });

        let callError = null;
        
        const cleanup = () => {
            if (ffmpegProcess) {
                try { ffmpegProcess.kill('SIGKILL'); } catch(e){}
                ffmpegProcess = null;
            }
        };

        call.on('error', (error) => {
            callError = error;
            cleanup();
        });

        // 4. Subiri hadi mtumiaji akate
        const reason = await new Promise((resolve) => {
            call.once('ended', resolve);
        });

        cleanup();

        if (callError) throw callError;

        await sock.sendMessage(chatId, { text: `📴 Live Call imekatwa na mtumiaji.` }, { quoted: message });

    } catch (error) {
        console.error('[LIVECALL] Error:', error?.message || error);
        if (ffmpegProcess) try { ffmpegProcess.kill('SIGKILL'); } catch(e){}
        
        await sock.sendMessage(chatId, {
            text: `❌ Imeshindikana kupiga Live Call: ${error?.message || 'hitilafu isiyojulikana'}.`,
        }, { quoted: message });
    } finally {
        activeSockets.delete(sock);
    }
}

liveCallCommand.description = 'Piga Live Call ya Channel (Inaendelea mpaka mtumiaji akate)';
liveCallCommand.category = 'OWNER';
liveCallCommand.aliases = ['livecall', 'lcall'];

module.exports = liveCallCommand;