const { downloadMediaMessage, downloadContentFromMessage, generateWAMessageFromContent, prepareWAMessageMedia, proto } = require('@whiskeysockets/baileys');
const { exec, spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const os = require('os');
const settings = require('../settings');
const webp = require('node-webpmux');
const crypto = require('crypto');
const ffmpegStatic = require('ffmpeg-static');

const ffmpegExecutable = ffmpegStatic || 'ffmpeg';
const ffmpegShell = `"${ffmpegExecutable.replace(/"/g, '\\"')}"`;

// ─────────────────────────────────────────────────────────────
// CONFIG
// ─────────────────────────────────────────────────────────────
const CONFIG = {
    MAX_VIDEO_DURATION: 6.5,        // WhatsApp sticker max = 6.5s
    MAX_STICKER_SIZE: 1000 * 1024,  // 1MB (WhatsApp limit)
    MAX_OUTPUT_BUFFER: 32 * 1024 * 1024,
    FFMPEG_TIMEOUT: 60000,          // 60s per operation
    VIDEO_FPS: 15,                  // Smooth but small
    VIDEO_FPS_FALLBACK: 10,
    VIDEO_FPS_SMALL: 8,
    AUDIO_BITRATE: '64k',
    AUDIO_SAMPLE_RATE: 48000
};

// ─────────────────────────────────────────────────────────────
// PREMIUM STICKER FUNCTIONS (EXIF/Metadata Injection)
// ─────────────────────────────────────────────────────────────

function buildStickerExif(metadata) {
    const json = Buffer.from(JSON.stringify(metadata), 'utf-8');
    const exif = Buffer.concat([
        Buffer.from([
            0x49, 0x49, 0x2a, 0x00, 0x08, 0x00, 0x00, 0x00, 0x01, 0x00, 0x41, 0x57,
            0x07, 0x00
        ]),
        Buffer.alloc(4),
        Buffer.from([0x16, 0x00, 0x00, 0x00]),
        json
    ]);
    exif.writeUInt32LE(json.length, 14);
    return exif;
}

function makeChunk(type, data) {
    const typeBuffer = Buffer.from(type);
    const sizeBuffer = Buffer.alloc(4);
    sizeBuffer.writeUInt32LE(data.length, 0);
    const padding = data.length % 2 === 1 ? Buffer.from([0x00]) : Buffer.alloc(0);
    return Buffer.concat([typeBuffer, sizeBuffer, data, padding]);
}

function setWebpExif(webpBuffer, metadata) {
    if (webpBuffer.slice(0, 4).toString() !== 'RIFF' || webpBuffer.slice(8, 12).toString() !== 'WEBP') {
        throw new Error('Invalid WEBP file.');
    }
    const chunks = [];
    let offset = 12;
    while (offset + 8 <= webpBuffer.length) {
        const type = webpBuffer.slice(offset, offset + 4).toString();
        const size = webpBuffer.readUInt32LE(offset + 4);
        const chunkStart = offset;
        const chunkEnd = offset + 8 + size + (size % 2);
        if (chunkEnd > webpBuffer.length) break;
        if (type !== 'EXIF') chunks.push(webpBuffer.slice(chunkStart, chunkEnd));
        offset = chunkEnd;
    }
    const exifPayload = buildStickerExif(metadata);
    const exifChunk = makeChunk('EXIF', exifPayload);
    const body = Buffer.concat([...chunks, exifChunk]);
    const header = Buffer.alloc(12);
    header.write('RIFF', 0);
    header.writeUInt32LE(body.length + 4, 4);
    header.write('WEBP', 8);
    return Buffer.concat([header, body]);
}

async function downloadStickerBuffer(stickerMessage) {
    try {
        const stream = await downloadContentFromMessage(stickerMessage, 'sticker');
        const chunks = [];
        for await (const chunk of stream) chunks.push(chunk);
        return Buffer.concat(chunks);
    } catch (error) {
        console.error('[downloadStickerBuffer]', error?.message || error);
        throw error;
    }
}

async function stickerPremiumCommand(sock, chatId, message) {
    try {
        const contextInfo = message.message?.extendedTextMessage?.contextInfo || message.quoted?.contextInfo || {};
        const quotedMessage = contextInfo.quotedMessage || message.quoted?.message || message.quoted;
        const stickerMessage = quotedMessage?.stickerMessage || quotedMessage?.message?.stickerMessage;

        if (!stickerMessage) {
            await sock.sendMessage(chatId, { 
                text: '✋ Reply to a regular WEBP sticker first.'
            }, { quoted: message });
            return;
        }
        if (stickerMessage.mimetype !== 'image/webp') {
            await sock.sendMessage(chatId, {
                text: '❌ Not a regular WEBP sticker. Animated/Lottie stickers need different handling.'
            }, { quoted: message });
            return;
        }
        const stickerBuffer = await downloadStickerBuffer(stickerMessage);
        const metadata = {
            'sticker-pack-id': crypto.randomUUID(),
            'sticker-pack-name': settings.packname || '⚡ Mickey Glitch',
            'sticker-pack-publisher': settings.author || 'Copilot',
            'accessibility-text': 'Premium Sticker',
            'android-app-store-link': 'https://whatsapp.com',
            'ios-app-store-link': 'https://whatsapp.com/ios',
            'emojis': ['🦸', '😴', '😌'],
            'is-from-sticker-maker': 0,
            'is-avatar-sticker': 1,
            'avatar-sticker-template-id': 'whatsapp',
            'is-ai-sticker': 1,
            'is-avatar-country-sticker': 1,
            'is-avatar-instant-sticker': 1,
            'sticker-maker-source-type': 4,
            'is-avatar-social-sticker': 1,
            'avatar-sticker-style': 'whatsapp',
            'avatar-sticker-revision-id': '2026',
            'is-from-user-created-pack': 1,
            'origin-pack-id': 'whatsapp',
            'is-text-sticker': 1,
            'premium': 1
        };
        const finalStickerBuffer = setWebpExif(stickerBuffer, metadata);
        const media = await prepareWAMessageMedia(
            { sticker: finalStickerBuffer },
            { upload: sock.waUploadToServer }
        );
        const msgContent = {
            messageContextInfo: {
                limitSharingV2: {
                    sharingLimited: true,
                    trigger: 'CHAT_SETTING',
                    limitSharingSettingTimestamp: Date.now().toString(),
                    initiatedByMe: true
                }
            },
            stickerMessage: {
                ...media.stickerMessage,
                isAnimated: stickerMessage.isAnimated || false,
                isAvatar: true,
                isAiSticker: true,
                isLottie: false
            }
        };
        const msg = await generateWAMessageFromContent(chatId, msgContent, {
            quoted: message,
            userJid: sock.user.id
        });
        await sock.relayMessage(chatId, msg.message, { messageId: msg.key.id });
        console.log('[sticker-premium] ✅ Sticker metadata injected and sent');
        return true;
    } catch (error) {
        console.error('[sticker-premium]', error?.message || error);
        await sock.sendMessage(chatId, {
            text: '❌ Failed to inject sticker metadata. Check console.'
        }, { quoted: message }).catch(() => {});
        return false;
    }
}

// ─────────────────────────────────────────────────────────────
// AUDIO STICKER HELPERS (iEnz-based)
// ─────────────────────────────────────────────────────────────

const audioStickerVarint = (value) => {
    const bytes = [];
    while (value > 127) {
        bytes.push((value % 128) | 128);
        value = Math.floor(value / 128);
    }
    bytes.push(value);
    return Buffer.from(bytes);
};

const audioStickerLengthDelimited = (field, body) => Buffer.concat([
    audioStickerVarint(field * 8 + 2),
    audioStickerVarint(body.length),
    body,
]);

function parseAudioStickerWebp(buffer) {
    if (
        buffer.length < 30 ||
        buffer.toString('ascii', 0, 4) !== 'RIFF' ||
        buffer.toString('ascii', 8, 12) !== 'WEBP'
    ) throw new Error('Audio sticker image is not a valid WebP');
    const chunk = buffer.toString('ascii', 12, 16);
    if (chunk === 'VP8 ') {
        return {
            width: buffer.readUInt16LE(26) & 0x3fff,
            height: buffer.readUInt16LE(28) & 0x3fff,
            isAnimated: false,
        };
    }
    if (chunk === 'VP8L') {
        return {
            width: 1 + (buffer[21] | ((buffer[22] & 0x3f) << 8)),
            height: 1 + ((buffer[22] >> 6) | (buffer[23] << 2) | ((buffer[24] & 0x0f) << 10)),
            isAnimated: false,
        };
    }
    if (chunk === 'VP8X') {
        return {
            width: 1 + buffer.readUIntLE(24, 3),
            height: 1 + buffer.readUIntLE(27, 3),
            isAnimated: (buffer[20] & 2) !== 0,
        };
    }
    throw new Error(`Unsupported WebP chunk: ${chunk}`);
}

function runFFmpegBuffer(args, input) {
    return new Promise((resolve, reject) => {
        const process = spawn(ffmpegExecutable, args, { stdio: ['pipe', 'pipe', 'pipe'] });
        const output = [];
        let outputSize = 0;
        let errorOutput = '';
        const timeoutId = setTimeout(() => {
            process.kill('SIGKILL');
            reject(new Error(`FFmpeg timeout after ${CONFIG.FFMPEG_TIMEOUT}ms`));
        }, CONFIG.FFMPEG_TIMEOUT);

        process.stdout.on('data', (chunk) => {
            outputSize += chunk.length;
            if (outputSize > CONFIG.MAX_OUTPUT_BUFFER) {
                clearTimeout(timeoutId);
                process.kill('SIGKILL');
                reject(new Error('FFmpeg output exceeded ' + (CONFIG.MAX_OUTPUT_BUFFER / 1024 / 1024) + ' MB'));
                return;
            }
            output.push(chunk);
        });
        process.stderr.on('data', (chunk) => {
            errorOutput = `${errorOutput}${chunk.toString()}`.slice(-4000);
        });
        process.once('error', (err) => { clearTimeout(timeoutId); reject(err); });
        process.once('close', (code) => {
            clearTimeout(timeoutId);
            if (code !== 0) return reject(new Error(errorOutput.slice(-1000) || `FFmpeg exited with code ${code}`));
            resolve(Buffer.concat(output));
        });
        process.stdin.on('error', () => {});
        process.stdin.end(input);
    });
}

// ⚡ SPEED: Direct spawn with array args (faster than shell)
function runFFmpegFile(args) {
    return new Promise((resolve, reject) => {
        const process = spawn(ffmpegExecutable, args, { stdio: ['ignore', 'pipe', 'pipe'] });
        let stderr = '';
        const timeoutId = setTimeout(() => {
            process.kill('SIGKILL');
            reject(new Error(`FFmpeg timeout after ${CONFIG.FFMPEG_TIMEOUT}ms`));
        }, CONFIG.FFMPEG_TIMEOUT);

        process.stderr.on('data', (chunk) => { stderr = (stderr + chunk.toString()).slice(-4000); });
        process.once('error', (err) => { clearTimeout(timeoutId); reject(err); });
        process.once('close', (code) => {
            clearTimeout(timeoutId);
            if (code !== 0) return reject(new Error(stderr.slice(-1000) || `FFmpeg exited with code ${code}`));
            resolve();
        });
    });
}

async function createAudioStickerImage(audioBuffer) {
    const configuredImage = settings.audioStickerImage || path.join(process.cwd(), 'media', 'menu.jpg');
    let imageBuffer;
    if (typeof configuredImage === 'string' && fs.existsSync(configuredImage)) {
        imageBuffer = await fs.promises.readFile(configuredImage);
    } else {
        imageBuffer = await runFFmpegBuffer([
            '-v', 'error', '-threads', '0',
            '-i', 'pipe:0',
            '-filter_complex', 'showwavespic=s=512x512:colors=0x40d6b0:scale=sqrt',
            '-frames:v', '1',
            '-vcodec', 'png',
            '-f', 'image2pipe',
            'pipe:1',
        ], audioBuffer);
    }
    return runFFmpegBuffer([
        '-v', 'error', '-threads', '0',
        '-i', 'pipe:0',
        '-frames:v', '1',
        '-vf', 'scale=512:512:force_original_aspect_ratio=decrease,pad=512:512:(ow-iw)/2:(oh-ih)/2:color=#101820',
        '-c:v', 'libwebp',
        '-preset', 'picture',
        '-quality', '82',
        '-f', 'webp',
        'pipe:1',
    ], imageBuffer);
}

async function createAudioStickerVideoFrame(videoBuffer) {
    return runFFmpegBuffer([
        '-v', 'error', '-threads', '0',
        '-i', 'pipe:0',
        '-frames:v', '1',
        '-vf', 'scale=512:512:force_original_aspect_ratio=decrease,pad=512:512:(ow-iw)/2:(oh-ih)/2',
        '-an',
        '-c:v', 'libwebp',
        '-preset', 'picture',
        '-quality', '82',
        '-f', 'webp',
        'pipe:1',
    ], videoBuffer);
}

async function uploadAudioStickerMedia(sock, plain, kind) {
    const keyInfo = {
        audio: 'WhatsApp Audio Keys',
        sticker: 'WhatsApp Image Keys',
    }[kind];
    if (!keyInfo) throw new Error(`Unsupported audio-sticker media kind: ${kind}`);

    const mediaKey = crypto.randomBytes(32);
    const derivedKey = Buffer.from(crypto.hkdfSync('sha256', mediaKey, Buffer.alloc(32), keyInfo, 112));
    const iv = derivedKey.subarray(0, 16);
    const cipher = crypto.createCipheriv('aes-256-cbc', derivedKey.subarray(16, 48), iv);
    const encrypted = Buffer.concat([cipher.update(plain), cipher.final()]);
    const mac = crypto.createHmac('sha256', derivedKey.subarray(48, 80))
        .update(iv).update(encrypted).digest().subarray(0, 10);
    const encryptedFile = Buffer.concat([encrypted, mac]);
    const fileEncSha256 = crypto.createHash('sha256').update(encryptedFile).digest();
    const tempPath = path.join(os.tmpdir(), `audio-sticker-${kind}-${crypto.randomBytes(8).toString('hex')}.enc`);
    await fs.promises.writeFile(tempPath, encryptedFile);
    try {
        if (typeof sock.waUploadToServer !== 'function') {
            throw new Error('This Baileys socket does not expose waUploadToServer');
        }
        const uploaded = await sock.waUploadToServer(tempPath, {
            fileEncSha256B64: fileEncSha256.toString('base64'),
            mediaType: kind,
        });
        if (!uploaded?.directPath) throw new Error(`${kind} upload returned no directPath`);
        return {
            url: uploaded.mediaUrl || `https://mmg.whatsapp.net${uploaded.directPath}`,
            directPath: uploaded.directPath,
            mediaKey,
            fileEncSha256,
            fileSha256: crypto.createHash('sha256').update(plain).digest(),
            fileLength: plain.length,
            mediaKeyTimestamp: Math.floor(Date.now() / 1000),
        };
    } finally {
        await fs.promises.unlink(tempPath).catch(() => {});
    }
}

async function sendAudioSticker(sock, chatId, stickerBuffer, audioBuffer) {
    if (!proto?.Message?.encode || !proto?.Message?.AudioMessage || !proto?.Message?.StickerMessage) {
        throw new Error('The installed Baileys build does not expose the required message protobuf types');
    }
    const webpInfo = parseAudioStickerWebp(stickerBuffer);
    const [audioUpload, stickerUpload] = await Promise.all([
        uploadAudioStickerMedia(sock, audioBuffer, 'audio'),
        uploadAudioStickerMedia(sock, stickerBuffer, 'sticker'),
    ]);
    const mediaDomainInfo = (mediaKey) => audioStickerLengthDelimited(74, Buffer.concat([
        Buffer.from([0x08, 0x01]),
        audioStickerLengthDelimited(2, mediaKey),
    ]));
    const audioMessage = Buffer.concat([
        Buffer.from(proto.Message.AudioMessage.encode(proto.Message.AudioMessage.create({
            url: audioUpload.url,
            mimetype: 'audio/ogg; codecs=opus',
            fileSha256: audioUpload.fileSha256,
            fileEncSha256: audioUpload.fileEncSha256,
            fileLength: audioUpload.fileLength,
            mediaKey: audioUpload.mediaKey,
            directPath: audioUpload.directPath,
            mediaKeyTimestamp: audioUpload.mediaKeyTimestamp,
        })).finish()),
        audioStickerLengthDelimited(17, mediaDomainInfo(audioUpload.mediaKey)),
    ]);
    const stickerMessage = Buffer.concat([
        Buffer.from(proto.Message.StickerMessage.encode(proto.Message.StickerMessage.create({
            url: stickerUpload.url,
            fileSha256: stickerUpload.fileSha256,
            fileEncSha256: stickerUpload.fileEncSha256,
            mediaKey: stickerUpload.mediaKey,
            mimetype: 'image/webp',
            height: webpInfo.height,
            width: webpInfo.width,
            directPath: stickerUpload.directPath,
            fileLength: stickerUpload.fileLength,
            mediaKeyTimestamp: stickerUpload.mediaKeyTimestamp,
            isAnimated: webpInfo.isAnimated,
            stickerSentTs: Date.now(),
        })).finish()),
        audioStickerLengthDelimited(17, Buffer.concat([
            mediaDomainInfo(stickerUpload.mediaKey),
            audioStickerLengthDelimited(82, audioStickerVarint(13001)),
        ])),
    ]);
    const rawFieldBody = audioStickerLengthDelimited(1, audioStickerLengthDelimited(26, Buffer.concat([
        stickerMessage,
        audioStickerLengthDelimited(26, audioMessage),
    ])));
    const rawFields = Symbol('audioStickerRawFields');
    const payload = proto.Message.create({
        messageContextInfo: { messageSecret: crypto.randomBytes(32) },
    });
    payload[rawFields] = [[134, rawFieldBody]];
    const originalEncode = proto.Message.encode;
    proto.Message.encode = function encodeWithAudioStickerFields(message, writer) {
        const encoded = originalEncode.call(this, message, writer);
        if (message?.[rawFields]) {
            for (const [field, body] of message[rawFields]) {
                encoded.uint32(field * 8 + 2).bytes(body);
            }
        }
        return encoded;
    };
    try {
        return await sock.relayMessage(chatId, payload, {});
    } finally {
        proto.Message.encode = originalEncode;
    }
}

// ─────────────────────────────────────────────────────────────
// 🔥 NEW: Video → Animated Sticker + Audio Sticker (parallel)
// ─────────────────────────────────────────────────────────────

/**
 * Build animated WebP from video (with duration limit)
 * @param {string} videoPath - Path to source video
 * @param {string} outPath - Output webp path
 * @param {object} opts - { fps, quality, maxDuration, maxWidth }
 */
async function buildAnimatedWebp(videoPath, outPath, opts = {}) {
    const {
        fps = CONFIG.VIDEO_FPS,
        quality = 75,
        maxDuration = CONFIG.MAX_VIDEO_DURATION,
        maxWidth = 512,
    } = opts;

    const args = [
        '-y',
        '-threads', '0',
        '-i', videoPath,
        '-t', String(maxDuration),
        '-vf', `scale=${maxWidth}:${maxWidth}:force_original_aspect_ratio=decrease,fps=${fps},pad=${maxWidth}:${maxWidth}:(ow-iw)/2:(oh-ih)/2:color=#00000000`,
        '-c:v', 'libwebp',
        '-preset', 'default',
        '-loop', '0',
        '-vsync', '0',
        '-pix_fmt', 'yuva420p',
        '-quality', String(quality),
        '-compression_level', '6',
        '-an',
        outPath,
    ];

    await runFFmpegFile(args);
    return outPath;
}

/**
 * Extract Opus audio from video (for audio sticker)
 */
async function extractVideoAudio(videoPath, outPath, opts = {}) {
    const { maxDuration = CONFIG.MAX_VIDEO_DURATION } = opts;
    const args = [
        '-y',
        '-threads', '0',
        '-i', videoPath,
        '-t', String(maxDuration),
        '-map', '0:a:0',
        '-vn',
        '-map_metadata', '-1',
        '-c:a', 'libopus',
        '-b:a', CONFIG.AUDIO_BITRATE,
        '-ar', String(CONFIG.AUDIO_SAMPLE_RATE),
        '-ac', '1',
        '-f', 'ogg',
        outPath,
    ];
    await runFFmpegFile(args);
    return outPath;
}

/**
 * Get video duration in seconds (fast probe)
 */
async function getVideoDuration(videoPath) {
    return new Promise((resolve) => {
        const args = [
            '-v', 'error',
            '-show_entries', 'format=duration',
            '-of', 'default=noprint_wrappers=1:nokey=1',
            videoPath,
        ];
        const proc = spawn('ffprobe', args, { stdio: ['ignore', 'pipe', 'pipe'] });
        let out = '';
        proc.stdout.on('data', (d) => { out += d.toString(); });
        proc.once('error', () => resolve(null));
        proc.once('close', (code) => {
            if (code !== 0) return resolve(null);
            const val = parseFloat(out.trim());
            resolve(Number.isFinite(val) ? val : null);
        });
    });
}

// ─────────────────────────────────────────────────────────────
// MAIN STICKER COMMAND
// ─────────────────────────────────────────────────────────────

async function stickerCommand(sock, chatId, message) {
    const messageToQuote = message;
    const startTime = Date.now();

    // Detect if replying to quoted message
    let targetMessage = message;
    if (message.message?.extendedTextMessage?.contextInfo?.quotedMessage) {
        const quotedInfo = message.message.extendedTextMessage.contextInfo;
        targetMessage = {
            key: {
                remoteJid: chatId,
                id: quotedInfo.stanzaId,
                participant: quotedInfo.participant
            },
            message: quotedInfo.quotedMessage
        };
    }

    const mediaMessage = targetMessage.message?.imageMessage
        || targetMessage.message?.videoMessage
        || targetMessage.message?.documentMessage
        || targetMessage.message?.audioMessage;
    const isAudioInput = !!targetMessage.message?.audioMessage;
    const isVideoInput = !!targetMessage.message?.videoMessage;

    if (!mediaMessage) {
        await sock.sendMessage(chatId, { 
            text: '📌 Reply to an image/video/audio with .sticker\n\n' +
                  '• Reply to audio → audio sticker\n' +
                  '• Reply to image → regular sticker\n' +
                  '• Reply to video → animated sticker + audio sticker'
        },{ quoted: messageToQuote });
        return;
    }

    let tempInput;
    let tempOutput;
    let tempAudioOutput;
    let tempAudioStickerImage;
    let extractedAudio = null;
    let audioStickerImage = null;
    let videoDuration = null;

    try {
        // ⚡ SPEED: Download with timeout awareness
        const downloadStart = Date.now();
        const mediaBuffer = await downloadMediaMessage(targetMessage, 'buffer', {}, { 
            logger: undefined, 
            reuploadRequest: sock.updateMediaMessage 
        });
        console.log(`[sticker] ⬇️ Download: ${Date.now() - downloadStart}ms (${(mediaBuffer.length / 1024).toFixed(1)} KB)`);

        if (!mediaBuffer) {
            await sock.sendMessage(chatId, { 
                text: '❌ Failed to download media. Please try again.'
            });
            return;
        }

        const tmpDir = path.join(process.cwd(), 'tmp');
        if (!fs.existsSync(tmpDir)) fs.mkdirSync(tmpDir, { recursive: true });

        const tempId = `${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
        tempInput = path.join(tmpDir, `temp_${tempId}`);
        tempOutput = path.join(tmpDir, `sticker_${tempId}.webp`);
        tempAudioOutput = path.join(tmpDir, `sticker_audio_${tempId}.ogg`);
        tempAudioStickerImage = path.join(tmpDir, `audio_frame_${tempId}.webp`);

        fs.writeFileSync(tempInput, mediaBuffer);

        const isAnimated = !isAudioInput && (mediaMessage.mimetype?.includes('gif') || 
                          mediaMessage.mimetype?.includes('video') || 
                          mediaMessage.seconds > 0);

        let webpBuffer;
        const processStart = Date.now();

        // ─────────────────────────────────────────────
        // 🔥 VIDEO: Parallel animated sticker + audio sticker
        // ─────────────────────────────────────────────
        if (isVideoInput) {
            console.log(`[sticker] 🎬 Video detected (${mediaMessage.seconds || '?'}s)`);
            videoDuration = mediaMessage.seconds || await getVideoDuration(tempInput);
            console.log(`[sticker] ⏱️ Duration: ${videoDuration ? videoDuration.toFixed(2) : 'unknown'}s`);

            // Run animated WebP + audio extraction IN PARALLEL
            const parallelStart = Date.now();
            const [animatedResult, audioResult] = await Promise.allSettled([
                // 1. Animated WebP
                buildAnimatedWebp(tempInput, tempOutput, {
                    fps: CONFIG.VIDEO_FPS,
                    quality: 75,
                    maxDuration: Math.min(CONFIG.MAX_VIDEO_DURATION, videoDuration || CONFIG.MAX_VIDEO_DURATION),
                }),
                // 2. Extract Opus audio
                extractVideoAudio(tempInput, tempAudioOutput, {
                    maxDuration: Math.min(CONFIG.MAX_VIDEO_DURATION, videoDuration || CONFIG.MAX_VIDEO_DURATION),
                }),
            ]);

            console.log(`[sticker] ⚡ Parallel processing: ${Date.now() - parallelStart}ms`);

            // ── Handle animated WebP result ──
            if (animatedResult.status === 'fulfilled' && fs.existsSync(tempOutput)) {
                webpBuffer = fs.readFileSync(tempOutput);
                console.log(`[sticker] ✅ Animated WebP: ${(webpBuffer.length / 1024).toFixed(1)} KB`);
            } else {
                console.warn('[sticker] ⚠️ Animated failed, trying fallback');
                // Fallback: lower fps + quality
                try {
                    await buildAnimatedWebp(tempInput, tempOutput, {
                        fps: CONFIG.VIDEO_FPS_FALLBACK,
                        quality: 45,
                        maxDuration: Math.min(3, videoDuration || 3),
                    });
                    webpBuffer = fs.readFileSync(tempOutput);
                } catch (e) {
                    console.error('[sticker] ❌ Animated fallback failed:', e.message);
                }
            }

            // ── Handle audio extraction result ──
            if (audioResult.status === 'fulfilled' && fs.existsSync(tempAudioOutput)) {
                const audioStats = fs.statSync(tempAudioOutput);
                if (audioStats.size > 0) {
                    extractedAudio = fs.readFileSync(tempAudioOutput);
                    console.log(`[sticker] ✅ Audio: ${(audioStats.size / 1024).toFixed(1)} KB`);

                    // Extract first frame for audio sticker cover
                    try {
                        const firstFrameBuffer = await runFFmpegBuffer([
                            '-v', 'error', '-threads', '0',
                            '-i', 'pipe:0',
                            '-ss', '0.5',
                            '-frames:v', '1',
                            '-vf', 'scale=512:512:force_original_aspect_ratio=decrease,pad=512:512:(ow-iw)/2:(oh-ih)/2',
                            '-an',
                            '-c:v', 'libwebp',
                            '-preset', 'picture',
                            '-quality', '82',
                            '-f', 'webp',
                            'pipe:1',
                        ], mediaBuffer);
                        audioStickerImage = firstFrameBuffer;
                        fs.writeFileSync(tempAudioStickerImage, firstFrameBuffer);
                        console.log(`[sticker] ✅ Audio cover frame: ${(firstFrameBuffer.length / 1024).toFixed(1)} KB`);
                    } catch (e) {
                        console.warn('[sticker] ⚠️ Frame extract failed, using waveform:', e.message);
                        try {
                            audioStickerImage = await createAudioStickerImage(extractedAudio);
                        } catch {}
                    }
                }
            } else {
                console.log('[sticker] ℹ️ No audio track in video (silent sticker)');
            }

            console.log(`[sticker] 🎬 Video processing: ${Date.now() - processStart}ms`);

        // ─────────────────────────────────────────────
        // AUDIO INPUT → BUILD AUDIO STICKER
        // ─────────────────────────────────────────────
        } else if (isAudioInput) {
            extractedAudio = await runFFmpegBuffer([
                '-v', 'error', '-threads', '0',
                '-i', 'pipe:0',
                '-vn',
                '-map_metadata', '-1',
                '-c:a', 'libopus',
                '-b:a', CONFIG.AUDIO_BITRATE,
                '-ar', String(CONFIG.AUDIO_SAMPLE_RATE),
                '-ac', '1',
                '-f', 'ogg',
                'pipe:1',
            ], mediaBuffer);
            webpBuffer = await createAudioStickerImage(extractedAudio);
            audioStickerImage = webpBuffer;
            fs.writeFileSync(tempOutput, webpBuffer);

        // ─────────────────────────────────────────────
        // IMAGE INPUT → REGULAR STICKER
        // ─────────────────────────────────────────────
        } else {
            const ffmpegCommand = isAnimated
                ? `${ffmpegShell} -y -threads 0 -i "${tempInput}" -vf "scale=512:512:force_original_aspect_ratio=decrease,fps=${CONFIG.VIDEO_FPS},pad=512:512:(ow-iw)/2:(oh-ih)/2:color=#00000000" -c:v libwebp -preset default -loop 0 -vsync 0 -pix_fmt yuva420p -quality 75 -compression_level 6 "${tempOutput}"`
                : `${ffmpegShell} -y -threads 0 -i "${tempInput}" -vf "scale=512:512:force_original_aspect_ratio=decrease,format=rgba,pad=512:512:(ow-iw)/2:(oh-ih)/2:color=#00000000" -c:v libwebp -preset default -loop 0 -vsync 0 -pix_fmt yuva420p -quality 75 -compression_level 6 "${tempOutput}"`;

            await new Promise((resolve, reject) => {
                exec(ffmpegCommand, { timeout: CONFIG.FFMPEG_TIMEOUT, maxBuffer: 1024 * 1024 }, (error) => {
                    if (error) reject(error);
                    else resolve();
                });
            });
            webpBuffer = fs.readFileSync(tempOutput);
        }

        // ─────────────────────────────────────────────
        // Fallback re-encode if too large
        // ─────────────────────────────────────────────
        if (isAnimated && webpBuffer.length > CONFIG.MAX_STICKER_SIZE) {
            console.log(`[sticker] 🗜️ Too large (${(webpBuffer.length / 1024).toFixed(1)} KB), compressing...`);
            const tempOutput2 = path.join(tmpDir, `sticker_fallback_${Date.now()}.webp`);
            try {
                await buildAnimatedWebp(tempInput, tempOutput2, {
                    fps: CONFIG.VIDEO_FPS_SMALL,
                    quality: 30,
                    maxDuration: 3,
                    maxWidth: 320,
                });
                if (fs.existsSync(tempOutput2)) {
                    webpBuffer = fs.readFileSync(tempOutput2);
                    try { fs.unlinkSync(tempOutput2); } catch {}
                    console.log(`[sticker] ✅ Compressed: ${(webpBuffer.length / 1024).toFixed(1)} KB`);
                }
            } catch (e) {
                console.warn('[sticker] ⚠️ Compression failed:', e.message);
            }
        }

        // ─────────────────────────────────────────────
        // Add metadata via webpmux
        // ─────────────────────────────────────────────
        const img = new webp.Image();
        await img.load(webpBuffer);
        const json = {
            'sticker-pack-id': crypto.randomBytes(32).toString('hex'),
            'sticker-pack-name': settings.packname || 'ʟᴏꜰᴛ☠',
            'emojis': ['☀️']
        };
        const exifAttr = Buffer.from([0x49, 0x49, 0x2A, 0x00, 0x08, 0x00, 0x00, 0x00, 0x01, 0x00, 0x41, 0x57, 0x07, 0x00, 0x00, 0x00, 0x00, 0x00, 0x16, 0x00, 0x00, 0x00]);
        const jsonBuffer = Buffer.from(JSON.stringify(json), 'utf8');
        const exif = Buffer.concat([exifAttr, jsonBuffer]);
        exif.writeUIntLE(jsonBuffer.length, 14, 4);
        img.exif = exif;
        let finalBuffer = await img.save(null);

        // Final safety
        if (isAnimated && finalBuffer.length > 900 * 1024) {
            console.log(`[sticker] 🗜️ Final too large (${(finalBuffer.length / 1024).toFixed(1)} KB), tiny re-encode...`);
            const tempOutput3 = path.join(tmpDir, `sticker_small_${Date.now()}.webp`);
            try {
                await buildAnimatedWebp(tempInput, tempOutput3, {
                    fps: 6, quality: 25, maxDuration: 2, maxWidth: 256,
                });
                if (fs.existsSync(tempOutput3)) {
                    const smallWebp = fs.readFileSync(tempOutput3);
                    const img2 = new webp.Image();
                    await img2.load(smallWebp);
                    const json2 = {
                        'sticker-pack-id': crypto.randomBytes(32).toString('hex'),
                        'sticker-pack-name': settings.packname || 'ʟᴏꜰᴛ☠',
                        'emojis': ['🌟']
                    };
                    const exifAttr2 = Buffer.from([0x49, 0x49, 0x2A, 0x00, 0x08, 0x00, 0x00, 0x00, 0x01, 0x00, 0x41, 0x57, 0x07, 0x00, 0x00, 0x00, 0x00, 0x00, 0x16, 0x00, 0x00, 0x00]);
                    const jsonBuffer2 = Buffer.from(JSON.stringify(json2), 'utf8');
                    const exif2 = Buffer.concat([exifAttr2, jsonBuffer2]);
                    exif2.writeUIntLE(jsonBuffer2.length, 14, 4);
                    img2.exif = exif2;
                    finalBuffer = await img2.save(null);
                    try { fs.unlinkSync(tempOutput3); } catch {}
                    console.log(`[sticker] ✅ Tiny re-encode: ${(finalBuffer.length / 1024).toFixed(1)} KB`);
                }
            } catch {}
        }

        const isValidWebp = Buffer.isBuffer(finalBuffer)
            && finalBuffer.length > 12
            && finalBuffer.slice(0, 4).toString('ascii') === 'RIFF'
            && finalBuffer.slice(8, 12).toString('ascii') === 'WEBP';

        if (!isValidWebp) {
            throw new Error('Generated sticker is not a valid WebP buffer');
        }

        // ─────────────────────────────────────────────
        // SEND
        // ─────────────────────────────────────────────
        const sendStart = Date.now();

        // 🔥 VIDEO: Send combined audio sticker + visible animated sticker
        if (isVideoInput && extractedAudio && audioStickerImage) {
            console.log(`[sticker] 📤 Sending combined audio sticker...`);
            try {
                const result = await sendAudioSticker(
                    sock,
                    chatId,
                    audioStickerImage,
                    extractedAudio
                );
                const sentId = typeof result === 'string'
                    ? result
                    : result?.key?.id || result?.messageId || null;
                if (sentId) {
                    console.log(`[sticker] ✅ Audio sticker sent (id: ${sentId})`);
                }

                // Also send visible animated WebP so user can see the sticker
                await sock.sendMessage(chatId, {
                    sticker: finalBuffer
                }, { quoted: messageToQuote });
                console.log(`[sticker] ✅ Visible animated sticker also sent`);

            } catch (audioErr) {
                console.error('[sticker] ❌ Audio sticker failed:', audioErr.message);
                // Fallback to normal animated sticker
                await sock.sendMessage(chatId, {
                    sticker: finalBuffer
                }, { quoted: messageToQuote });
            }
        } else if (extractedAudio && audioStickerImage) {
            // Audio input
            const result = await sendAudioSticker(
                sock,
                chatId,
                audioStickerImage,
                extractedAudio
            );
            const sentId = typeof result === 'string'
                ? result
                : result?.key?.id || result?.messageId || null;
            if (!sentId) throw new Error('Audio sticker relay returned no message ID');
            console.log(`[sticker] ✅ Audio sticker sent (id: ${sentId})`);
        } else {
            // Image / animated image without audio
            await sock.sendMessage(chatId, {
                sticker: finalBuffer
            }, { quoted: messageToQuote });
            console.log(`[sticker] ✅ Regular sticker sent`);
        }

        console.log(`[sticker] 📊 Total time: ${Date.now() - startTime}ms (send: ${Date.now() - sendStart}ms)`);

        // Cleanup
        try {
            for (const tempFile of [tempInput, tempOutput, tempAudioOutput, tempAudioStickerImage]) {
                if (tempFile && fs.existsSync(tempFile)) fs.unlinkSync(tempFile);
            }
        } catch (err) {
            console.error('Cleanup error:', err.message);
        }

    } catch (error) {
        console.error('Error in sticker command:', error);
        for (const tempFile of [tempInput, tempOutput, tempAudioOutput, tempAudioStickerImage]) {
            try {
                if (tempFile && fs.existsSync(tempFile)) fs.unlinkSync(tempFile);
            } catch (cleanupError) {}
        }
        await sock.sendMessage(chatId, { 
            text: `❌ Failed to create sticker!\n${error.message?.substring(0, 100) || ''}`
        });
    }
}

// ─────────────────────────────────────────────────────────────
// EXPORTS
// ─────────────────────────────────────────────────────────────

module.exports = stickerCommand;
module.exports.name = 'sticker';
module.exports.aliases = ['s', 'stick'];
module.exports.category = 'converter';
module.exports.desc = 'Convert image/video/audio to sticker (video → animated + audio)';
module.exports.description = module.exports.desc;
module.exports.execute = stickerCommand;

module.exports.stickerPremium = stickerPremiumCommand;
module.exports.stickerPremiumCommand = stickerPremiumCommand;
