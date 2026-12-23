const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { spawn } = require('child_process');
const axios = require('axios');

const WIDTH = 576;
const HEIGHT = 1024;
const FPS = 30;
const TOTAL_FRAMES = 630;

const MASTHEADS = [
    'GREATER AREA TODAY', 'THE LIBERTY CITY LEDGER', 'DAILY DRIVEL',
    'THE HONKING GAZETTE', 'THE REGIONAL MURMUR', 'THE BLUFFINGTON POST',
    'THE EVENING RUBBISH', 'THE NATIONAL CONFUSER', 'THE DAILY GRIVEL'
];

const BYLINES = [
    'Filed From Outside The Building', 'Crime & Nonsense Desk',
    'Unconfirmed Sources Unit', 'The Deputy Investigations Editor',
    'Wire Services, Unplugged', 'Staff Reporter (Third Week)'
];

const FILLER = [
    'Nobody read it.', 'The dog was fine.', 'It was beige.',
    'The meeting was rescheduled four times and then cancelled.',
    'The permit, it turns out, was never filed.',
    'The investigation is ongoing, apparently.',
    'The mayor denied everything and then left the building.',
    'Sources say it was always like this.',
    'The report is nineteen pages and solves nothing.',
    'The public was thanked for its patience and asked for more.'
];

const DEFAULT_MUSIC_URL = 'https://www.image2url.com/r2/default/audio/1797771513793-f21fa80b-ef1d-4128-ae44-6dc44b8c896d.mp3';

function mulberry32(seed) {
    let value = seed >>> 0;
    return () => {
        value |= 0;
        value = (value + 0x6D2B79F5) | 0;
        let temp = Math.imul(value ^ (value >>> 15), 1 | value);
        temp = (temp + Math.imul(temp ^ (temp >>> 7), 61 | temp)) ^ temp;
        return ((temp ^ (temp >>> 14)) >>> 0) / 4294967296;
    };
}

function hashText(text) {
    return crypto.createHash('sha256').update(String(text)).digest().readUInt32BE(0);
}

function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
}

function wrapText(ctx, text, maxWidth) {
    const words = String(text).trim().split(/\s+/);
    const lines = [];
    let current = '';

    for (const word of words) {
        const test = current ? `${current} ${word}` : word;
        if (ctx.measureText(test).width <= maxWidth) {
            current = test;
        } else {
            if (current) lines.push(current);
            if (ctx.measureText(word).width <= maxWidth) {
                current = word;
            } else {
                let fragment = '';
                for (const char of word) {
                    if (ctx.measureText(fragment + char).width > maxWidth && fragment) {
                        lines.push(fragment);
                        fragment = char;
                    } else {
                        fragment += char;
                    }
                }
                current = fragment;
            }
        }
    }

    if (current) lines.push(current);
    return lines.slice(0, 6);
}

function sanitizeHook(raw) {
    const text = String(raw || '')
        .replace(/[\u0000-\u001f\u007f]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();

    if (!text) throw new Error('Hook text is empty');
    return text.length > 220 ? `${text.slice(0, 219).replace(/\s+\S*$/, '').trim()}...` : text;
}

function getExtractedText(message) {
    const messageText = message?.message?.conversation
        || message?.message?.extendedTextMessage?.text
        || message?.message?.imageMessage?.caption
        || message?.message?.videoMessage?.caption
        || '';

    const quoted = message?.message?.extendedTextMessage?.contextInfo?.quotedMessage;
    const quotedText = quoted?.conversation
        || quoted?.extendedTextMessage?.text
        || quoted?.imageMessage?.caption
        || quoted?.videoMessage?.caption
        || '';

    return (quotedText || messageText.replace(/^[.!/][^\s]+\s*/, '').trim()).trim();
}

async function downloadMusic(destination) {
    try {
        const response = await axios.get(DEFAULT_MUSIC_URL, {
            responseType: 'arraybuffer',
            timeout: 30000,
            maxContentLength: 80 * 1024 * 1024
        });
        if (response.data?.length) {
            fs.writeFileSync(destination, Buffer.from(response.data));
            return true;
        }
    } catch (error) {
        console.warn('[newspaper] Music download skipped:', error?.message || error);
    }
    return false;
}

function makePaperTexture(canvas, ctx, rng) {
    const image = ctx.createImageData(WIDTH, HEIGHT);
    for (let y = 0; y < HEIGHT; y++) {
        for (let x = 0; x < WIDTH; x++) {
            const index = (y * WIDTH + x) * 4;
            const centerDark = 8 * Math.pow(Math.abs(y - HEIGHT / 2) / (HEIGHT / 2), 2.5);
            const grain = (rng() + rng() + rng() - 1.5) * 2;
            const value = 238 + grain - centerDark;
            image.data[index] = clamp(value + 1, 0, 255);
            image.data[index + 1] = clamp(value + 1, 0, 255);
            image.data[index + 2] = clamp(value - 5, 0, 255);
            image.data[index + 3] = 255;
        }
    }
    ctx.putImageData(image, 0, 0);
}

function drawWrapped(ctx, lines, x, y, lineHeight) {
    for (let index = 0; index < lines.length; index++) {
        ctx.fillText(lines[index], x, y + index * lineHeight);
    }
}

function renderFrame(canvas, ctx, hookText, frame) {
    const rng = mulberry32(hashText(hookText) ^ frame);
    makePaperTexture(canvas, ctx, rng);

    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';

    const progress = frame / (TOTAL_FRAMES - 1);
    const intro = clamp(progress / 0.12, 0, 1);
    const holdZoom = progress > 0.92 ? 1.025 + (progress - 0.92) * 0.45 : 1;
    const driftX = (rng() - 0.5) * 1.2 * intro;
    const driftY = (rng() - 0.5) * 1.2 * intro;

    ctx.save();
    ctx.translate(WIDTH / 2 + driftX, HEIGHT / 2 + driftY);
    ctx.scale(holdZoom, holdZoom);
    ctx.translate(-WIDTH / 2, -HEIGHT / 2);

    ctx.fillStyle = '#4a4843';
    ctx.font = '700 14px serif';
    ctx.textAlign = 'center';
    ctx.fillText(MASTHEADS[Math.floor(rng() * MASTHEADS.length)], WIDTH / 2, 66);

    ctx.strokeStyle = '#706d66';
    ctx.globalAlpha = 0.8;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(79, 92);
    ctx.lineTo(497, 92);
    ctx.stroke();

    ctx.globalAlpha = 1;
    ctx.fillStyle = '#3e3b36';
    ctx.font = '400 15.5px serif';
    ctx.textAlign = 'left';

    let bodyY = 118;
    for (let line = 0; line < 11; line++) {
        const filler = FILLER[(Math.floor(rng() * FILLER.length) + line) % FILLER.length];
        ctx.fillText(wrapText(ctx, filler, 390)[0] || filler, 79, bodyY);
        bodyY += 22.4;
    }

    ctx.font = '700 34px serif';
    ctx.textAlign = 'left';
    const hookLines = wrapText(ctx, hookText, 410);
    const blockHeight = hookLines.length * 39;
    const top = clamp(512 - blockHeight / 2, 300, 660);

    ctx.fillStyle = '#211f1c';
    ctx.font = '700 32px serif';

    const headline = progress < 0.35
        ? 'Mayor Denies Everything Then Leaves Building'
        : progress < 0.68
            ? 'Investigation Ongoing Apparently'
            : 'Local Resident Says It Was Always Like This';

    ctx.textAlign = 'center';
    ctx.fillStyle = '#211f1c';
    ctx.font = '700 33px serif';
    drawWrapped(ctx, wrapText(ctx, headline, 430).slice(0, 3), WIDTH / 2 - 215, top - 82, 42);

    ctx.textAlign = 'left';
    ctx.fillStyle = '#f2ef67';
    for (let index = 0; index < hookLines.length; index++) {
        const metrics = ctx.measureText(hookLines[index]);
        const width = metrics.width + 16;
        const left = (WIDTH - width) / 2;
        const boxTop = top + index * 39;
        ctx.fillRect(left, boxTop - 28, width, 35);
        ctx.fillStyle = '#1f1c18';
        ctx.fillText(hookLines[index], left + 8, boxTop);
        ctx.fillStyle = '#f2ef67';
    }

    ctx.fillStyle = '#625f58';
    ctx.font = 'italic 12px serif';
    ctx.textAlign = 'left';
    ctx.fillText(`— ${BYLINES[Math.floor(rng() * BYLINES.length)]}`, 79, top + blockHeight + 50);

    ctx.fillStyle = '#3e3b36';
    ctx.font = '400 15.5px serif';
    let lowerY = top + blockHeight + 82;
    for (let line = 0; line < 18 && lowerY < HEIGHT - 20; line++) {
        const text = FILLER[(Math.floor(rng() * FILLER.length) + line) % FILLER.length];
        ctx.fillText(wrapText(ctx, text, 390)[0] || text, 79, lowerY);
        lowerY += 22.4;
    }

    ctx.restore();
}

function runFFmpeg(args) {
    return new Promise((resolve, reject) => {
        let ffmpegPath;
        try {
            ffmpegPath = require('ffmpeg-static');
        } catch (error) {
            return reject(error);
        }

        const processHandle = spawn(ffmpegPath, args, { stdio: ['pipe', 'ignore', 'pipe'] });
        let stderr = '';
        processHandle.stderr.on('data', chunk => { stderr = (stderr + chunk.toString()).slice(-8000); });
        processHandle.on('error', reject);
        processHandle.on('close', code => {
            if (code === 0) resolve(processHandle);
            else reject(new Error(stderr || `FFmpeg exited with code ${code}`));
        });
    });
}

function runFrameFFmpeg(args, writeFrames) {
    return new Promise((resolve, reject) => {
        let ffmpegPath;
        try {
            ffmpegPath = require('ffmpeg-static');
        } catch (error) {
            return reject(error);
        }

        const processHandle = spawn(ffmpegPath, args, { stdio: ['pipe', 'ignore', 'pipe'] });
        let stderr = '';
        processHandle.stderr.on('data', chunk => { stderr = (stderr + chunk.toString()).slice(-8000); });
        processHandle.on('error', reject);

        processHandle.on('close', code => {
            if (code === 0) resolve();
            else reject(new Error(stderr || `FFmpeg exited with code ${code}`));
        });

        (async () => {
            try {
                await writeFrames(processHandle.stdin);
                processHandle.stdin.end();
            } catch (error) {
                processHandle.kill('SIGKILL');
                reject(error);
            }
        })();
    });
}

async function createNewspaperVideo(hookText) {
    let canvasModule;
    try {
        canvasModule = require('@napi-rs/canvas');
    } catch (error) {
        throw new Error('Cannot load @napi-rs/canvas. Run: npm install @napi-rs/canvas');
    }

    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'newspaper-'));
    const silentVideo = path.join(tempDir, 'newspaper-silent.mp4');
    const musicFile = path.join(tempDir, 'music.mp3');
    const outputFile = path.join(tempDir, 'newspaper.mp4');

    const ffmpegArgs = [
        '-hide_banner', '-loglevel', 'error',
        '-y', '-f', 'image2pipe', '-framerate', String(FPS), '-i', 'pipe:0',
        '-an', '-c:v', 'libx264', '-pix_fmt', 'yuv420p',
        '-preset', 'veryfast', '-crf', '18',
        '-movflags', '+faststart', silentVideo
    ];

    const canvas = canvasModule.createCanvas(WIDTH, HEIGHT);
    const ctx = canvas.getContext('2d');

    await runFrameFFmpeg(ffmpegArgs, async stdin => {
        for (let frame = 0; frame < TOTAL_FRAMES; frame++) {
            renderFrame(canvas, ctx, hookText, frame);
            const image = await canvas.encode('png');

            if (!stdin.write(image)) {
                await new Promise(resolve => stdin.once('drain', resolve));
            }
        }
    });

    const hasMusic = await downloadMusic(musicFile);
    if (hasMusic) {
        await runFFmpeg([
            '-hide_banner', '-loglevel', 'error', '-y',
            '-i', silentVideo,
            '-stream_loop', '-1', '-i', musicFile,
            '-map', '0:v:0', '-map', '1:a:0',
            '-c:v', 'copy', '-c:a', 'aac', '-b:a', '128k',
            '-t', String(TOTAL_FRAMES / FPS), '-shortest',
            '-movflags', '+faststart', outputFile
        ]);
    } else {
        fs.copyFileSync(silentVideo, outputFile);
    }

    return { outputFile, tempDir };
}

async function newspaperCommand(sock, chatId, message, args = []) {
    let hookText = Array.isArray(args) ? args.join(' ').trim() : String(args || '').trim();

    if (!hookText) {
        hookText = message?.message?.extendedTextMessage?.contextInfo?.quotedMessage?.conversation
            || message?.message?.extendedTextMessage?.contextInfo?.quotedMessage?.extendedTextMessage?.text
            || '';
    }

    if (!hookText) {
        await sock.sendMessage(chatId, {
            text: '📰 *NEWSPAPER VIDEO*\n\nTumia: _.newspaper <maneno yako>_\nAu reply text na tuma _.newspaper_.'
        }, { quoted: message });
        return false;
    }

    try {
        await sock.sendMessage(chatId, { react: { text: '📰', key: message.key } });
    } catch (_) {}

    await sock.sendMessage(chatId, {
        text: '📰 Ninatengeneza newspaper video... frames 630, subiri sekunde chache.'
    }, { quoted: message });

    let result = null;
    try {
        result = await createNewspaperVideo(sanitizeHook(hookText));
        await sock.sendMessage(chatId, {
            video: fs.readFileSync(result.outputFile),
            mimetype: 'video/mp4',
            caption: `📰 *NEWSPAPER:*
${sanitizeHook(hookText)}`
        }, { quoted: message });
        return true;
    } catch (error) {
        console.error('[newspaper] Render failed:', error?.stack || error);
        await sock.sendMessage(chatId, {
            text: `❌ Newspaper imeshindwa: ${error?.message || error}`
        }, { quoted: message });
        return false;
    } finally {
        if (result?.tempDir) {
            fs.rmSync(result.tempDir, { recursive: true, force: true });
        }
    }
}

newspaperCommand.commandName = 'newspaper';
newspaperCommand.name = 'newspaper';
newspaperCommand.aliases = ['canvasnews', 'news'];
newspaperCommand.description = 'Tengeneza newspaper typography video.';
newspaperCommand.category = 'MEDIA';

module.exports = newspaperCommand;