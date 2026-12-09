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

const CONFIG = {
    MAX_VIDEO_DURATION: 6.5,
    MAX_STICKER_SIZE: 1000 * 1024,
    MAX_OUTPUT_BUFFER: 32 * 1024 * 1024,
    FFMPEG_TIMEOUT: 60000,
    VIDEO_FPS: 15,
    AUDIO_BITRATE: '64k',
    AUDIO_SAMPLE_RATE: 48000
};

// ═══════════════════════════════════════════════════════════
// GLOBAL ENCODE PATCH LOCK (kuzuia race conditions)
// ═══════════════════════════════════════════════════════════
let encodePatchActive = false;

// ─────────────────────────────────────────────────────────────
// PREMIUM STICKER FUNCTIONS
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
            await sock.sendMessage(chatId, { text: '✋ Reply to a regular WEBP sticker first.' }, { quoted: message });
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
        const media = await prepareWAMessageMedia({ sticker: finalStickerBuffer }, { upload: sock.waUploadToServer });
        const msgContent = {
            messageContextInfo: {
                limitSharingV2: {
                    sharingLimited: true, trigger: 'CHAT_SETTING',
                    limitSharingSettingTimestamp: Date.now().toString(), initiatedByMe: true
                }
            },
            stickerMessage: {
                ...media.stickerMessage,
                isAnimated: stickerMessage.isAnimated || false,
                isAvatar: true, isAiSticker: true, isLottie: false
            }
        };
        const msg = await generateWAMessageFromContent(chatId, msgContent, { quoted: message, userJid: sock.user.id });
        await sock.relayMessage(chatId, msg.message, { messageId: msg.key.id });
        console.log('[sticker-premium] ✅ Sticker metadata injected and sent');
        return true;
    } catch (error) {
        console.error('[sticker-premium]', error?.message || error);
        await sock.sendMessage(chatId, { text: '❌ Failed to inject sticker metadata. Check console.' }, { quoted: message }).catch(() => {});
        return false;
    }
}

// ─────────────────────────────────────────────────────────────
// AUDIO STICKER HELPERS (iEnz-compatible)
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
            reject(new Error(`FFmpeg timeout`));
        }, CONFIG.FFMPEG_TIMEOUT);
        process.stdout.on('data', (chunk) => {
            outputSize += chunk.length;
            if (outputSize > CONFIG.MAX_OUTPUT_BUFFER) {
                clearTimeout(timeoutId);
                process.kill('SIGKILL');
                reject(new Error('FFmpeg output exceeded max buffer'));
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

function runFFmpegFile(args) {
    return new Promise((resolve, reject) => {
        const process = spawn(ffmpegExecutable, args, { stdio: ['ignore', 'pipe', 'pipe'] });
        let stderr = '';
        const timeoutId = setTimeout(() => {
            process.kill('SIGKILL');
            reject(new Error(`FFmpeg timeout`));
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

/**
 * ✅ FIX: Toa frame moja tu (static) kutoka video kwa ajili ya audio sticker
 * Hii inahakikisha `isAnimated` ni `false` (audio sticker haihitaji animation)
 */
async function createStaticWebpFrame(videoBuffer) {
    return runFFmpegBuffer([
        '-v', 'error', '-threads', '0',
        '-i', 'pipe:0',
        '-ss', '0.5',
        '-frames:v', '1',
        '-vf', 'scale=512:512:force_original_aspect_ratio=decrease,pad=512:512:(ow-iw)/2:(oh-ih)/2:color=#101820',
        '-an',
        '-c:v', 'libwebp',
        '-preset', 'picture',
        '-quality', '82',
        '-f', 'webp',
        'pipe:1',
    ], videoBuffer);
}

// ─────────────────────────────────────────────────────────────
// UPLOAD (iEnz-compatible)
// ─────────────────────────────────────────────────────────────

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

// ═══════════════════════════════════════════════════════════
// 🔥 CORE: SEND AUDIO STICKER (iEnz-compatible, fixed)
// ═══════════════════════════════════════════════════════════

async function sendAudioSticker(sock, chatId, stickerBuffer, audioBuffer) {
    if (!proto?.Message?.encode || !proto?.Message?.AudioMessage || !proto?.Message?.StickerMessage) {
        throw new Error('The installed Baileys build does not expose the required message protobuf types');
    }

    // ⚠️ Zuia patches nyingine wakati tunafanya hii
    if (encodePatchActive) {
        // Subiri patch iliyopo ikamilike
        await new Promise(r => setTimeout(r, 100));
    }
    encodePatchActive = true;

    try {
        const webpInfo = parseAudioStickerWebp(stickerBuffer);
        console.log(`[audio-sticker] WebP: ${webpInfo.width}x${webpInfo.height}, animated=${webpInfo.isAnimated}`);
        console.log(`[audio-sticker] Audio: ${(audioBuffer.length / 1024).toFixed(1)} KB`);

        const [audioUpload, stickerUpload] = await Promise.all([
            uploadAudioStickerMedia(sock, audioBuffer, 'audio'),
            uploadAudioStickerMedia(sock, stickerBuffer, 'sticker'),
        ]);

        console.log(`[audio-sticker] Uploaded: audio=${audioUpload.directPath?.slice(0, 40)}..., sticker=${stickerUpload.directPath?.slice(0, 40)}...`);

        const mediaDomainInfo = (mediaKey) => audioStickerLengthDelimited(74, Buffer.concat([
            Buffer.from([0x08, 0x01]),
            audioStickerLengthDelimited(2, mediaKey),
        ]));

        // ── Audio message (iEnz exact) ──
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

        // ── Sticker message (iEnz exact) ──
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
                stickerSentTs: Date.now(),  // iEnz pia anatumia Date.now()
            })).finish()),
            audioStickerLengthDelimited(17, Buffer.concat([
                mediaDomainInfo(stickerUpload.mediaKey),
                audioStickerLengthDelimited(82, audioStickerVarint(13001)),
            ])),
        ]);

        // ── Future-proof body ──
        const rawFieldBody = audioStickerLengthDelimited(1, audioStickerLengthDelimited(26, Buffer.concat([
            stickerMessage,
            audioStickerLengthDelimited(26, audioMessage),
        ])));

        const rawFields = Symbol('audioStickerRawFields');
        const payload = proto.Message.create({
            messageContextInfo: { messageSecret: crypto.randomBytes(32) },
        });
        payload[rawFields] = [[134, rawFieldBody]];

        // ═══════════════════════════════════════════════════════
        // 🔥 PATCH encode - exactly kama iEnz
        // ═══════════════════════════════════════════════════════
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
            const result = await sock.relayMessage(chatId, payload, {});
            console.log(`[audio-sticker] ✅ Relay success:`, typeof result === 'string' ? result : result?.key?.id);
            return result;
        } finally {
            proto.Message.encode = originalEncode;
        }
    } finally {
        encodePatchActive = false;
    }
}

// ─────────────────────────────────────────────────────────────
// VIDEO PROCESSING (parallel: animated + audio)
// ─────────────────────────────────────────────────────────────

async function buildAnimatedWebp(videoPath, outPath, opts = {}) {
    const {
        fps = CONFIG.VIDEO_FPS,
        quality = 75,
        maxDuration = CONFIG.MAX_VIDEO_DURATION,
        maxWidth = 512,
    } = opts;
    const args = [
        '-y', '-threads', '0',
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

async function extractVideoAudio(videoPath, outPath, opts = {}) {
    const { maxDuration = CONFIG.MAX_VIDEO_DURATION } = opts;
    const args = [
        '-y', '-threads', '0',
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

// ─────────────────────────────────────────────────────────────
// MAIN STICKER COMMAND
// ─────────────────────────────────────────────────────────────

async function stickerCommand(sock, chatId, message) {
    const messageToQuote = message;
    const startTime = Date.now();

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

    let tempInput, tempOutput, tempAudioOutput, tempStaticFrame;
    let extractedAudio = null;
    let staticStickerImage = null;
    let videoDuration = null;

    try {
        const mediaBuffer = await downloadMediaMessage(targetMessage, 'buffer', {}, { 
            logger: undefined, 
            reuploadRequest: sock.updateMediaMessage 
        });

        if (!mediaBuffer) {
            await sock.sendMessage(chatId, { text: '❌ Failed to download media.' });
            return;
        }

        const tmpDir = path.join(process.cwd(), 'tmp');
        if (!fs.existsSync(tmpDir)) fs.mkdirSync(tmpDir, { recursive: true });

        const tempId = `${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
        tempInput = path.join(tmpDir, `temp_${tempId}`);
        tempOutput = path.join(tmpDir, `sticker_${tempId}.webp`);
        tempAudioOutput = path.join(tmpDir, `sticker_audio_${tempId}.ogg`);
        tempStaticFrame = path.join(tmpDir, `static_frame_${tempId}.webp`);

        fs.writeFileSync(tempInput, mediaBuffer);

        const isAnimated = !isAudioInput && (mediaMessage.mimetype?.includes('gif') || 
                          mediaMessage.mimetype?.includes('video') || 
                          mediaMessage.seconds > 0);

        let webpBuffer;

        // ═══════════════════════════════════════════════════════
        // 🎬 VIDEO: Parallel processing
        // ═══════════════════════════════════════════════════════
        if (isVideoInput) {
            videoDuration = mediaMessage.seconds || CONFIG.MAX_VIDEO_DURATION;
            console.log(`[sticker] 🎬 Video (${videoDuration}s)`);

            const [animatedResult, audioResult, staticResult] = await Promise.allSettled([
                buildAnimatedWebp(tempInput, tempOutput, {
                    maxDuration: Math.min(CONFIG.MAX_VIDEO_DURATION, videoDuration),
                }),
                extractVideoAudio(tempInput, tempAudioOutput, {
                    maxDuration: Math.min(CONFIG.MAX_VIDEO_DURATION, videoDuration),
                }),
                createStaticWebpFrame(mediaBuffer),
            ]);

            // Animated WebP
            if (animatedResult.status === 'fulfilled' && fs.existsSync(tempOutput)) {
                webpBuffer = fs.readFileSync(tempOutput);
                console.log(`[sticker] ✅ Animated: ${(webpBuffer.length / 1024).toFixed(1)} KB`);
            } else {
                try {
                    await buildAnimatedWebp(tempInput, tempOutput, { fps: 10, quality: 45, maxDuration: 3 });
                    webpBuffer = fs.readFileSync(tempOutput);
                } catch (e) {
                    console.error('[sticker] ❌ Animated fallback failed:', e.message);
                }
            }

            // Audio
            if (audioResult.status === 'fulfilled' && fs.existsSync(tempAudioOutput)) {
                const stats = fs.statSync(tempAudioOutput);
                if (stats.size > 0) {
                    extractedAudio = fs.readFileSync(tempAudioOutput);
                    console.log(`[sticker] ✅ Audio: ${(stats.size / 1024).toFixed(1)} KB`);
                }
            }

            // Static frame (for audio sticker cover)
            if (staticResult.status === 'fulfilled' && Buffer.isBuffer(staticResult.value)) {
                staticStickerImage = staticResult.value;
                fs.writeFileSync(tempStaticFrame, staticStickerImage);
                console.log(`[sticker] ✅ Static frame: ${(staticStickerImage.length / 1024).toFixed(1)} KB`);
            }

        // ═══════════════════════════════════════════════════════
        // 🎵 AUDIO INPUT
        // ═══════════════════════════════════════════════════════
        } else if (isAudioInput) {
            extractedAudio = await runFFmpegBuffer([
                '-v', 'error', '-threads', '0',
                '-i', 'pipe:0',
                '-vn', '-map_metadata', '-1',
                '-c:a', 'libopus',
                '-b:a', CONFIG.AUDIO_BITRATE,
                '-ar', String(CONFIG.AUDIO_SAMPLE_RATE),
                '-ac', '1',
                '-f', 'ogg',
                'pipe:1',
            ], mediaBuffer);
            webpBuffer = await createAudioStickerImage(extractedAudio);
            staticStickerImage = webpBuffer;
            fs.writeFileSync(tempOutput, webpBuffer);

        // ═══════════════════════════════════════════════════════
        // 🖼️ IMAGE INPUT
        // ═══════════════════════════════════════════════════════
        } else {
            const ffmpegCommand = isAnimated
                ? `${ffmpegShell} -y -threads 0 -i "${tempInput}" -vf "scale=512:512:force_original_aspect_ratio=decrease,fps=${CONFIG.VIDEO_FPS},pad=512:512:(ow-iw)/2:(oh-ih)/2:color=#00000000" -c:v libwebp -preset default -loop 0 -vsync 0 -pix_fmt yuva420p -quality 75 -compression_level 6 "${tempOutput}"`
                : `${ffmpegShell} -y -threads 0 -i "${tempInput}" -vf "scale=512:512:force_original_aspect_ratio=decrease,format=rgba,pad=512:512:(ow-iw)/2:(oh-ih)/2:color=#00000000" -c:v libwebp -preset default -loop 0 -vsync 0 -pix_fmt yuva420p -quality 75 -compression_level 6 "${tempOutput}"`;
            await new Promise((resolve, reject) => {
                exec(ffmpegCommand, { timeout: CONFIG.FFMPEG_TIMEOUT, maxBuffer: 1024 * 1024 }, (error) => error ? reject(error) : resolve());
            });
            webpBuffer = fs.readFileSync(tempOutput);
        }

        // Compression fallback
        if (isAnimated && webpBuffer && webpBuffer.length > CONFIG.MAX_STICKER_SIZE) {
            try {
                await buildAnimatedWebp(tempInput, tempOutput, { fps: 8, quality: 30, maxDuration: 3, maxWidth: 320 });
                webpBuffer = fs.readFileSync(tempOutput);
            } catch {}
        }

        // Add EXIF metadata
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
            try {
                await buildAnimatedWebp(tempInput, tempOutput, { fps: 6, quality: 25, maxDuration: 2, maxWidth: 256 });
                const smallWebp = fs.readFileSync(tempOutput);
                const img2 = new webp.Image();
                await img2.load(smallWebp);
                const exifAttr2 = Buffer.from([0x49, 0x49, 0x2A, 0x00, 0x08, 0x00, 0x00, 0x00, 0x01, 0x00, 0x41, 0x57, 0x07, 0x00, 0x00, 0x00, 0x00, 0x00, 0x16, 0x00, 0x00, 0x00]);
                const jsonBuffer2 = Buffer.from(JSON.stringify(json), 'utf8');
                const exif2 = Buffer.concat([exifAttr2, jsonBuffer2]);
                exif2.writeUIntLE(jsonBuffer2.length, 14, 4);
                img2.exif = exif2;
                finalBuffer = await img2.save(null);
            } catch {}
        }

        // Validate
        const isValidWebp = Buffer.isBuffer(finalBuffer)
            && finalBuffer.length > 12
            && finalBuffer.slice(0, 4).toString('ascii') === 'RIFF'
            && finalBuffer.slice(8, 12).toString('ascii') === 'WEBP';
        if (!isValidWebp) throw new Error('Invalid WebP output');

        // ═══════════════════════════════════════════════════════
        // 📤 SEND
        // ═══════════════════════════════════════════════════════

        // 🎵 Audio present → send audio sticker FIRST (kama iEnz)
        if (extractedAudio && staticStickerImage) {
            console.log(`[sticker] 📤 Sending AUDIO STICKER...`);
            try {
                const result = await sendAudioSticker(
                    sock,
                    chatId,
                    staticStickerImage,
                    extractedAudio
                );
                const sentId = typeof result === 'string'
                    ? result
                    : result?.key?.id || result?.messageId || null;
                console.log(`[sticker] ✅ Audio sticker sent (id: ${sentId || 'unknown'})`);
            } catch (audioErr) {
                console.error('[sticker] ❌ Audio sticker FAILED:', audioErr.message);
                console.error('[sticker] Stack:', audioErr.stack?.slice(0, 500));
            }

            // Kama ni video, tuma pia animated sticker (optional)
            if (isVideoInput && finalBuffer) {
                try {
                    await sock.sendMessage(chatId, {
                        sticker: finalBuffer
                    }, { quoted: messageToQuote });
                    console.log(`[sticker] ✅ Animated sticker also sent`);
                } catch (e) {
                    console.warn('[sticker] Animated fallback failed:', e.message);
                }
            }
        } else {
            // Hakuna audio → tuma sticker ya kawaida tu
            await sock.sendMessage(chatId, {
                sticker: finalBuffer
            }, { quoted: messageToQuote });
            console.log(`[sticker] ✅ Regular sticker sent`);
        }

        console.log(`[sticker] 📊 Total: ${Date.now() - startTime}ms`);

        // Cleanup
        try {
            for (const f of [tempInput, tempOutput, tempAudioOutput, tempStaticFrame]) {
                if (f && fs.existsSync(f)) fs.unlinkSync(f);
            }
        } catch {}

    } catch (error) {
        console.error('Error in sticker command:', error);
        for (const f of [tempInput, tempOutput, tempAudioOutput, tempStaticFrame]) {
            try { if (f && fs.existsSync(f)) fs.unlinkSync(f); } catch {}
        }
        await sock.sendMessage(chatId, { text: `❌ Failed: ${error.message?.substring(0, 100) || ''}` });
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
