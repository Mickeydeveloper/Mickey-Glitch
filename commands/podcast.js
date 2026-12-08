const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { proto } = require('@whiskeysockets/baileys');

// ────────────────────────────────────────────────
// BOT METADATA (verification - static from sample)
// ────────────────────────────────────────────────
const BOT_VERIFICATION_METADATA = {
    verificationMetadata: {
        proofs: [
            {
                version: 1,
                useCase: 1,
                signature: "TklYRUwuTWVzc2FnZUJ1aWxkZXJWNC44LVZlcmlmaWNhdGlvblNpZ25hdHVyZS5NZXRhZGF0YSBh84VCMGDb0A==",
                certificateChain: [
                    "TklYRUwuTWVzc2FnZUJ1aWxkZXJWNC44LUNlcnRpZmljYXRlQ2hhaW4uTWV0YWRhdGH+0+qEOqOUS7aa4HTqlLyLgQoxFpwsaoNISNme8hLoLid/dEojKFfjgjYAt93z9EgjzZTJmggWNgkuN13XzchC56P1KYj07CtC2khUuzW/4f2EyJbb4mXFL/SS12RcSKtrPE0qb16jYjghI7JbuFBUjKYcL7e9MLQUoLae64I/LHAQMS0l9rYkxmvN31IWhKzBh6Yex6UVUnfvYHBhA+XR/9slL0GZD8tiypjoNg/8ymjQ1uk54I/uywINRH9b3emhLCcGsg+QIjB0Llt+j/tCZPRux7GHN889Z6G3cp4hGjlvZ35zPJz8/gfzXbMUBIJJQYRuv5zVvMsu/9UeRt6KLh/HI6j7jA0Kv/b1vWOvSVrYQ2y1OlucG8A1QxQhqYDGEp6kQBWHrrtDD7qVcVufX1lxHTa6TCQumm8KYfoktBDgdzhD/kNASYLSBv95RiBMNwhDEo097JfiNpc0ljW/v9eM8gDDSqPNLG3NiZpeXpWrTJ4f2iep2CZUgZOQkav3quc5o2Ipt3dGTeW4nE1ICTQTt9NlOkGMjcGNa1D12WKDTPp9L7hkbTR2Gy89g3auyis9hufsCPDFGJXCCZaw3WQIKYuiLomi2/mXW3OaG8icc1GnDvFpHmw4flaj1CEicQca2+S+dtpFrY/Ot/7RQBhFSf+4jvbZ7HQPcB2ks9Ydly9+yIK8oU6yBImZb4KHWP3YtwP+SryOD76MEYgfRcq3LJQsQsFh1zMZpdRIIAITnAS8XyKot2P29YCEydhceA3WJbIqoIVir5044MTCT0VUUjjohhYQSQojEne12jTuWYwT5uecrKb1Ki18TnZLUM089OiCnxds",
                    "TklYRUwuTWVzc2FnZUJ1aWxkZXJWNC44LUNlcnRpZmljYXRlQ2hhaW4uTWV0YWRhdGHJxuw1RAWXh9krAb1md16gmHLgjP4ndVvQzc60Xe224NKDKssoHaochU6cP05scCbRYgctqAA67APzgBpxonqyco95rXIxGOvfsJkjP9auEj+9FYIAZ+qYwqRUdlBj6rxC43B8s3xL6vKGEHStPCc1HfyT464ufd92b3xAXTC4BVzQonOnXprjQBb+ZZunW84HeXg2I5RQvlJkGpi652E/9akRCrGyFAOyT0ZfHqji+49JkGZjTPaP5a/3n1aISBJTDjHqfH6lB2Aszrfvm9FxvwFj5TsP7WG7g20RdVO7OGJxSpsgn8tULHJ8opBOdEmt1jn0K3GASVs/TzMX3F6UdKmuDSGb90O/WQgQQTy7NXxiitQaDrwKO5s2EZzY79Xe0gYP8uF4O4FxWSbnFmAM4YxZnKeFMOF+GUvquvSNXZh++8q1f4UKGz50NAYmAhRsSY223n4K7B+fsn5HvYq/c68jdDFxeW7FJYgSKGCVZlSZC7VVwiOyH0Vc8wVgOq/mcHOy9BSFwW3AJloGchNldfNCEqp5NBuguC3ch9SkF0VdQJt+HniICYuz29dqMfTVf14A2ucTmipHhndkXRyIQ4l9nrKKMZkhZnG3greuJhuPUrAny4WIWfBpqVGGBN5lVzCeM/NWXgNBu+D1adnn5bvMWcF4+w2zUpmy3oFEH6YVXxCkO1M+ht8Clo8Acp0WhJEnqbPTR5LUarYP4sf5id7CywEZW70DPUmDF9yfs8as61/+KPkrFWqhuzbBARu7h5d4A4lLlT/nFj+KISNIbHSrVzmhSeIkYH6yOgpJggoGbgdMNGFSAEr1ZocJ4LHZjU3fIyCXVyItRECMAOpUVsm6jsWo0l+XbSTMvIz4tR6LknAJrbxunExD25AXPv5an147TZx3jFvEMt+LbGlXMR2R5/ooZO1HuMvs9+0TtdKeCz9XCxfOAJIyQxlL4/HTZ4hQGFTNazoKaBO7fNiD3VS3JmJJY2fE/vmal9tUvuf9fK4PALS77nB1+5VpDsNqNrdRvsImR7GJ5+n+XZq5ZHeW6S1Mbiq1/4Cd2N6YUHbDwxQr+NEdyIqnQDPmx1fUWzM1BdqvvinDllrieSf3gbw2Egwe7VIEuA=="
                ]
            }
        ]
    }
};

// ────────────────────────────────────────────────
// MEDIA UPLOAD HELPER (encrypt + upload via Baileys)
// ────────────────────────────────────────────────
async function uploadAndEncrypt(sock, buffer, mediaType, mimetype) {
    const keyInfo = mediaType === 'audio'
        ? 'WhatsApp Audio Keys'
        : mediaType === 'image'
        ? 'WhatsApp Image Keys'
        : mediaType === 'video'
        ? 'WhatsApp Video Keys'
        : 'WhatsApp Document Keys';

    const mediaKey = crypto.randomBytes(32);
    const derived = Buffer.from(crypto.hkdfSync('sha256', mediaKey, Buffer.alloc(32), keyInfo, 112));
    const iv = derived.subarray(0, 16);
    const cipher = crypto.createCipheriv('aes-256-cbc', derived.subarray(16, 48), iv);
    const enc = Buffer.concat([cipher.update(buffer), cipher.final()]);
    const mac = crypto.createHmac('sha256', derived.subarray(48, 80)).update(iv).update(enc).digest().subarray(0, 10);
    const encrypted = Buffer.concat([enc, mac]);
    const fileEncSha256 = crypto.createHash('sha256').update(encrypted).digest();
    const fileSha256 = crypto.createHash('sha256').update(buffer).digest();

    const tmpPath = path.join(require('os').tmpdir(), `podcast-${mediaType}-${crypto.randomBytes(6).toString('hex')}.enc`);
    await fs.promises.writeFile(tmpPath, encrypted);

    try {
        const up = await sock.waUploadToServer(tmpPath, {
            fileEncSha256B64: fileEncSha256.toString('base64'),
            mediaType
        });
        if (!up?.directPath) throw new Error(`${mediaType} upload failed`);
        return {
            directPath: up.directPath,
            fileEncSha256B64: fileEncSha256.toString('base64'),
            fileSha256B64: fileSha256.toString('base64'),
            fileLength: buffer.length,
            mediaKeyB64: mediaKey.toString('base64'),
            mediaKeyTimestampMs: Date.now(),
            mimetype
        };
    } finally {
        fs.promises.unlink(tmpPath).catch(() => {});
    }
}

// ────────────────────────────────────────────────
// BUILD JARVIS ENVELOPE
// ────────────────────────────────────────────────
function buildJarvisEnvelope(mediaItems, displayText) {
    const file_metadata = {};
    const urls = {};

    for (const item of mediaItems) {
        const key = item.sandboxUrl;
        file_metadata[key] = {
            content_hash: item.uploaded.fileSha256B64,
            encrypted_media: {
                direct_path: item.uploaded.directPath,
                file_enc_sha256_b64: item.uploaded.fileEncSha256B64,
                file_length: item.uploaded.fileLength,
                file_sha256_b64: item.uploaded.fileSha256B64,
                media_key_b64: item.uploaded.mediaKeyB64,
                media_key_timestamp_ms: item.uploaded.mediaKeyTimestampMs,
                media_transport: 'mmg',
                media_type: item.mediaType,
                mime_type: item.uploaded.mimetype
            },
            filename: item.filename,
            mime_type: item.uploaded.mimetype,
            size_bytes: item.uploaded.fileLength,
            url: `jarvis-media://${crypto.createHash('sha256').update(key).digest('hex')}`
        };
    }

    const envelope = {
        envelope_version: 1,
        file_metadata,
        stream_event_row: {
            display_text: displayText,
            display_text_ready: true,
            display_text_updated_at_ms: Date.now(),
            event_name: 'message.assistant',
            is_thread: true,
            message_id: `assistant-msg-${crypto.randomUUID()}`,
            occurred_at_ms: Date.now(),
            parent_agent_id: crypto.randomUUID(),
            payload: {},
            reply_to_message_id: crypto.randomUUID(),
            resources: [],
            role: 'assistant',
            seq: 1,
            session_id: crypto.randomUUID(),
            transcript_surface: 'main_chat',
            visibility: 'public'
        }
    };

    return JSON.stringify(envelope);
}

// ────────────────────────────────────────────────
// BUILD UNIFIED RESPONSE DATA
// ────────────────────────────────────────────────
function buildUnifiedResponse(mediaItems, sectionsText, displayText) {
    const sections = sectionsText.map(text => ({
        view_model: {
            __typename: 'GenAISingleLayoutViewModel',
            primitive: {
                __typename: 'GenAIMarkdownTextUXPrimitive',
                text
            }
        }
    }));

    const jarvisEnvelope = buildJarvisEnvelope(mediaItems, displayText);

    return {
        response_id: crypto.randomBytes(9).toString('base64').replace(/[+/=]/g, '').slice(0, 16),
        sections,
        passthrough_payload: {
            __typename: 'iEnzCommandTestAuthJobFetch',
            envelope_schema_version: '1',
            jarvis_envelope: jarvisEnvelope
        }
    };
}

// ────────────────────────────────────────────────
// MAIN: SEND PODCAST + AUDIO RICH CARD
// ────────────────────────────────────────────────
async function sendPodcastRich(sock, chatId, options) {
    const {
        audios = [],       // [{ buffer, filename, mimetype }]
        images = [],       // [{ buffer, filename, mimetype }]
        title = 'Podcast',
        subtitle = 'Podcast pilihan',
        imageCaption = 'Cover',
        imageCaption2 = 'Custom Image'
    } = options;

    if (!audios.length && !images.length) {
        throw new Error('At least one audio or image is required');
    }

    // 1. Upload all media in parallel
    const uploadJobs = [];
    const mediaItems = [];

    for (let i = 0; i < audios.length; i++) {
        const a = audios[i];
        const sandboxUrl = `sandbox://workspace/your_files/jarvis/${a.filename}`;
        uploadJobs.push(
            uploadAndEncrypt(sock, a.buffer, 'audio', a.mimetype || 'audio/mpeg').then(up => {
                mediaItems.push({
                    sandboxUrl,
                    filename: a.filename,
                    mediaType: 'audio',
                    uploaded: up
                });
            })
        );
    }

    for (let i = 0; i < images.length; i++) {
        const im = images[i];
        const sandboxUrl = `sandbox://workspace/podcasts/podcast-track-${Date.now()}/cover/${im.filename}`;
        uploadJobs.push(
            uploadAndEncrypt(sock, im.buffer, 'image', im.mimetype || 'image/jpeg').then(up => {
                mediaItems.push({
                    sandboxUrl,
                    filename: im.filename,
                    mediaType: 'image',
                    uploaded: up
                });
            })
        );
    }

    await Promise.all(uploadJobs);

    // 2. Build display text (markdown with sandbox URLs)
    const audioLines = audios.map(a => `![${a.title || a.filename}](sandbox://workspace/your_files/jarvis/${a.filename})`).join('\n\n');
    const imageLines = images.map(im => `![${im.title || im.filename}](sandbox://workspace/podcasts/podcast-track-${Date.now()}/cover/${im.filename})`).join('\n\n');
    const displayText = `${subtitle}\n\n${audioLines}${imageLines ? '\n\n' + imageLines : ''}`;

    // 3. Build sections text
    const sectionsText = [];
    for (const a of audios) {
        sectionsText.push(`Audio: ${a.title || a.filename}`);
    }
    sectionsText.push(subtitle);
    for (const im of images) {
        sectionsText.push(`Photo: ${im.title || im.filename}`);
    }
    sectionsText.push('Media in this message can be viewed in WhatsApp on a device that supports it.');

    // 4. Build unified response
    const unifiedResponseData = buildUnifiedResponse(mediaItems, sectionsText, displayText);

    // 5. Build mediaDetailsMetadataList for contextInfo
    const mediaDetailsMetadataList = mediaItems.map(item => ({
        id: crypto.createHash('sha256').update(item.sandboxUrl).digest('hex'),
        highResMedia: {
            fileSha256: item.uploaded.fileSha256B64,
            mediaKey: item.uploaded.mediaKeyB64,
            fileEncSha256: item.uploaded.fileEncSha256B64,
            directPath: item.uploaded.directPath,
            mediaKeyTimestamp: Math.floor(item.uploaded.mediaKeyTimestampMs / 1000),
            mimetype: item.uploaded.mimetype
        },
        previewMedia: {
            fileSha256: item.uploaded.fileSha256B64,
            mediaKey: item.uploaded.mediaKeyB64,
            fileEncSha256: item.uploaded.fileEncSha256B64,
            directPath: item.uploaded.directPath,
            mediaKeyTimestamp: Math.floor(item.uploaded.mediaKeyTimestampMs / 1000),
            mimetype: item.uploaded.mimetype
        }
    }));

    // 6. Relay message
    const messagePayload = {
        messageContextInfo: {
            messageSecret: crypto.randomBytes(32).toString('base64'),
            botMetadata: {
                verificationMetadata: BOT_VERIFICATION_METADATA.verificationMetadata,
                unifiedResponseMutation: {
                    mediaDetailsMetadataList
                }
            },
            limitSharingV2: {
                sharingLimited: false,
                trigger: 1,
                limitSharingSettingTimestamp: Date.now(),
                initiatedByMe: true
            }
        },
        botForwardedMessage: {
            message: {
                richResponseMessage: {
                    messageType: 1,
                    unifiedResponse: {
                        data: Buffer.from(JSON.stringify(unifiedResponseData)).toString('base64')
                    },
                    contextInfo: {
                        forwardingScore: 2,
                        isForwarded: true,
                        forwardedAiBotMessageInfo: {
                            botJid: '1807055946647697@bot'
                        },
                        forwardOrigin: 5,
                        botMessageSharingInfo: {
                            forwardScore: 2
                        }
                    }
                }
            }
        }
    };

    return sock.relayMessage(chatId, messagePayload, {});
}

// ────────────────────────────────────────────────
// COMMAND: .podcast
// ────────────────────────────────────────────────
async function podcastCommand(sock, chatId, message, args) {
    try {
        // Parse args: .podcast <audio1_url> [audio2_url] ...
        const urls = String(args || '').trim().split(/\s+/).filter(Boolean);

        if (urls.length === 0) {
            return sock.sendMessage(chatId, {
                text: `🎧 *PODCAST / AUDIO RICH CARD*\n\n` +
                      `Tumia:\n` +
                      `• *.podcast <url1> [url2] ...*\n` +
                      `• Reply to audio na *.podcast* (bila url)\n\n` +
                      `Mfano:\n` +
                      `.podcast https://example.com/song.mp3\n\n` +
                      `_Itatuma kadi ya podcast yenye audio player_`
            }, { quoted: message });
        }

        await sock.sendMessage(chatId, { text: '⏳ Inapakia audio...' }, { quoted: message });

        // Download audios
        const audios = [];
        for (let i = 0; i < urls.length; i++) {
            const url = urls[i];
            try {
                const res = await fetch(url);
                if (!res.ok) throw new Error(`HTTP ${res.status}`);
                const buffer = Buffer.from(await res.arrayBuffer());
                const ext = (url.split('.').pop() || 'mp3').split('?')[0];
                const filename = `audio-${i + 1}.${ext}`;
                audios.push({
                    buffer,
                    filename,
                    title: filename,
                    mimetype: ext === 'ogg' ? 'audio/ogg' : 'audio/mpeg'
                });
            } catch (e) {
                console.error(`[podcast] Failed to fetch ${url}:`, e.message);
            }
        }

        if (audios.length === 0) {
            return sock.sendMessage(chatId, {
                text: '❌ Hakuna audio iliyofanikiwa kupakuliwa.'
            }, { quoted: message });
        }

        // Optional: cover image from bot settings
        const images = [];
        const coverPath = path.join(process.cwd(), 'media', 'menu.jpg');
        if (fs.existsSync(coverPath)) {
            images.push({
                buffer: fs.readFileSync(coverPath),
                filename: 'menu.jpg',
                title: 'Custom Cover',
                mimetype: 'image/jpeg'
            });
        }

        await sendPodcastRich(sock, chatId, {
            audios,
            images,
            title: 'Podcast',
            subtitle: 'Podcast pilihan kutoka bot',
            imageCaption: 'Custom Cover',
            imageCaption2: 'Custom Image'
        });

        return sock.sendMessage(chatId, {
            text: `✅ Podcast imetumwa! (${audios.length} audio${images.length ? ' + cover' : ''})`
        }, { quoted: message });

    } catch (err) {
        console.error('[podcast] Error:', err);
        return sock.sendMessage(chatId, {
            text: `❌ Hitilafu: ${err.message}`
        }, { quoted: message });
    }
}

// ────────────────────────────────────────────────
// EXPORTS
// ────────────────────────────────────────────────
module.exports = podcastCommand;
module.exports.name = 'podcast';
module.exports.aliases = ['pod', 'audiocard'];
module.exports.category = 'media';
module.exports.desc = 'Send podcast/audio rich card with player';
module.exports.description = module.exports.desc;
module.exports.execute = podcastCommand;
module.exports.sendPodcastRich = sendPodcastRich;