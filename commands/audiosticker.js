// Audio sticker (experimental). Mbinu ya protobuf field 134: ©iEnz
const { downloadMediaMessage, normalizeMessageContent, proto } = require('@whiskeysockets/baileys');
const { execFile } = require('child_process');
const crypto = require('crypto');
const fs = require('fs/promises');
const os = require('os');
const path = require('path');

const ffmpeg = (args) => new Promise((resolve, reject) => {
    execFile('ffmpeg', ['-v', 'error', '-y', ...args], { timeout: 120000 }, (err, _out, stderr) =>
        err ? reject(new Error(stderr || err.message)) : resolve());
});

// ── Protobuf helpers ──
const varint = (n) => {
    const out = [];
    while (n > 127) { out.push((n % 128) | 128); n = Math.floor(n / 128); }
    out.push(n);
    return Buffer.from(out);
};
const ld = (field, body) => Buffer.concat([varint(field * 8 + 2), varint(body.length), body]);
const domain = (key) => ld(74, Buffer.concat([Buffer.from([0x08, 0x01]), ld(2, key)]));

// Patch inawekwa MARA MOJA tu, ili watu wawili wakitumia command pamoja isivurugike
const RAW = Symbol.for('audioSticker.raw');
if (!proto.Message.encode.audioStickerPatched) {
    const original = proto.Message.encode;
    const patched = function (msg, writer) {
        const out = original.call(this, msg, writer);
        if (msg?.[RAW]) out.uint32(134 * 8 + 2).bytes(msg[RAW]);
        return out;
    };
    patched.audioStickerPatched = true;
    proto.Message.encode = patched;
}

async function upload(sock, plain, kind) {
    const mediaKey = crypto.randomBytes(32);
    const info = kind === 'audio' ? 'WhatsApp Audio Keys' : 'WhatsApp Image Keys';
    const k = Buffer.from(crypto.hkdfSync('sha256', mediaKey, Buffer.alloc(32), info, 112));
    const iv = k.subarray(0, 16);
    const cipher = crypto.createCipheriv('aes-256-cbc', k.subarray(16, 48), iv);
    const enc = Buffer.concat([cipher.update(plain), cipher.final()]);
    const mac = crypto.createHmac('sha256', k.subarray(48, 80)).update(iv).update(enc).digest().subarray(0, 10);
    const file = Buffer.concat([enc, mac]);
    const fileEncSha256 = crypto.createHash('sha256').update(file).digest();
    const tmp = path.join(os.tmpdir(), `as-${crypto.randomBytes(8).toString('hex')}.enc`);

    await fs.writeFile(tmp, file);
    try {
        const res = await sock.waUploadToServer(tmp, {
            fileEncSha256B64: fileEncSha256.toString('base64'),
            mediaType: kind,
        });
        if (!res?.directPath) throw new Error(`Upload ya ${kind} imefeli`);
        return {
            url: res.mediaUrl || `https://mmg.whatsapp.net${res.directPath}`,
            directPath: res.directPath,
            mediaKey,
            fileEncSha256,
            fileSha256: crypto.createHash('sha256').update(plain).digest(),
            fileLength: plain.length,
            mediaKeyTimestamp: Math.floor(Date.now() / 1000),
        };
    } finally {
        await fs.unlink(tmp).catch(() => {});
    }
}

async function send(sock, chatId, webp, opus) {
    const [a, s] = await Promise.all([upload(sock, opus, 'audio'), upload(sock, webp, 'sticker')]);

    const audio = Buffer.concat([
        Buffer.from(proto.Message.AudioMessage.encode(proto.Message.AudioMessage.create({
            ...a, mimetype: 'audio/ogg; codecs=opus',
        })).finish()),
        ld(17, domain(a.mediaKey)),
    ]);
    const sticker = Buffer.concat([
        Buffer.from(proto.Message.StickerMessage.encode(proto.Message.StickerMessage.create({
            ...s, mimetype: 'image/webp', width: 512, height: 512,
            isAnimated: webp.toString('ascii', 12, 16) === 'VP8X' && (webp[20] & 2) !== 0,
            stickerSentTs: Date.now(),
        })).finish()),
        ld(17, Buffer.concat([domain(s.mediaKey), ld(82, varint(13001))])),
    ]);

    const payload = proto.Message.create({
        messageContextInfo: { messageSecret: crypto.randomBytes(32) },
    });
    payload[RAW] = ld(1, ld(26, Buffer.concat([sticker, ld(26, audio)])));
    return sock.relayMessage(chatId, payload, {});
}

// Video: sticker inayocheza. Audio: menu.jpg au waveform
async function makeSticker(input, output, isVideo) {
    const size = 'scale=512:512:force_original_aspect_ratio=decrease,format=rgba,pad=512:512:(ow-iw)/2:(oh-ih)/2:color=#00000000';
    if (!isVideo) {
        const menu = path.join(process.cwd(), 'media', 'menu.jpg');
        const hasMenu = await fs.access(menu).then(() => true, () => false);
        return ffmpeg(hasMenu
            ? ['-i', menu, '-frames:v', '1', '-vf', size, '-c:v', 'libwebp', output]
            : ['-i', input, '-filter_complex', 'showwavespic=s=512x512:colors=0x40d6b0', '-frames:v', '1', '-c:v', 'libwebp', output]);
    }
    // Punguza ubora hadi sticker iwe chini ya 1 MB
    for (const [sec, fps, quality] of [[6, 12, 50], [5, 8, 35], [3, 8, 20]]) {
        await ffmpeg(['-i', input, '-t', String(sec), '-an', '-vf', `fps=${fps},${size}`,
            '-c:v', 'libwebp', '-loop', '0', '-quality', String(quality), output]);
        if ((await fs.stat(output)).size < 1000 * 1024) return;
    }
}

async function audioStickerCommand(sock, chatId, message) {
    console.log('[audiosticker] command imefika');
    const reply = (text) => sock.sendMessage(chatId, { text }, { quoted: message });
    let dir;
    try {
        const own = normalizeMessageContent(message.message);
        const ctx = own?.extendedTextMessage?.contextInfo;
        if (!ctx?.quotedMessage) return await reply('Reply video au audio kisha andika .audiosticker');

        const target = {
            key: { remoteJid: chatId, id: ctx.stanzaId, participant: ctx.participant },
            message: ctx.quotedMessage,
        };
        const content = normalizeMessageContent(ctx.quotedMessage);
        const isVideo = !!content?.videoMessage;
        if (!isVideo && !content?.audioMessage) return await reply('Hiyo sio video wala audio.');

        await sock.sendMessage(chatId, { react: { text: '⏳', key: message.key } });

        dir = await fs.mkdtemp(path.join(os.tmpdir(), 'audiosticker-'));
        const input = path.join(dir, 'input');
        const image = path.join(dir, 'sticker.webp');
        const audio = path.join(dir, 'audio.ogg');

        const buffer = await downloadMediaMessage({ ...target, message: content }, 'buffer', {},
            { reuploadRequest: sock.updateMediaMessage });
        await fs.writeFile(input, buffer);

        try {
            await ffmpeg(['-i', input, '-map', '0:a:0', '-vn', '-map_metadata', '-1',
                '-c:a', 'libopus', '-b:a', '64k', '-ar', '48000', '-ac', '1', audio]);
        } catch (e) {
            console.error('[audiosticker audio]', e.message);
            return await reply('❌ Sikuweza kutoa sauti: ' + e.message.slice(-200));
        }

        await makeSticker(input, image, isVideo);

        // Ujumbe MMOJA: sticker yenye sauti (alama ya spika)
        const id = await send(sock, chatId, await fs.readFile(image), await fs.readFile(audio));
        console.log('[audiosticker] imetumwa:', id);
        await sock.sendMessage(chatId, { react: { text: '✅', key: message.key } });
    } catch (error) {
        console.error('[audiosticker]', error);
        await reply('❌ Error: ' + String(error.message).slice(-200)).catch(() => {});
    } finally {
        if (dir) await fs.rm(dir, { recursive: true, force: true }).catch(() => {});
    }
}

module.exports = audioStickerCommand;
module.exports.name = 'audiosticker';
module.exports.aliases = ['as'];
module.exports.category = 'converter';
module.exports.desc = 'Reply video/audio upate sticker na sauti';
module.exports.description = module.exports.desc;
module.exports.execute = audioStickerCommand;
