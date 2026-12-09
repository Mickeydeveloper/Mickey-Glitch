const axios = require('axios');
const yts = require('yt-search');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { proto } = require('@whiskeysockets/baileys');

// ═══════════════════════════════════════════════════════════
// YOUTUBE AUDIO APIs (from play.js)
// ═══════════════════════════════════════════════════════════
const AUDIO_APIS = [
    { name: 'apiziaul-ytmp3', url: 'https://apiziaul.vercel.app/api/downloader/ytmp3', paramKey: 'url' },
    { name: 'apiziaul-playmp3', url: 'https://apiziaul.vercel.app/api/downloader/ytplaymp3', paramKey: 'query' },
    { name: 'nexray-savetube', url: 'https://api.nexray.eu.cc/downloader/savetube', paramKey: 'url', quality: 'mp3' },
    { name: 'nexray-ytmp3', url: 'https://api.nexray.eu.cc/downloader/ytmp3', paramKey: 'url' },
    { name: 'nexray-v1', url: 'https://api.nexray.eu.cc/downloader/v1/ytmp3', paramKey: 'url' }
];

const AUDIO_TIMEOUT_MS = 45000;
const DOWNLOAD_TIMEOUT_MS = 120000;

const AXIOS_DEFAULTS = {
    timeout: AUDIO_TIMEOUT_MS,
    headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
        accept: '*/*'
    }
};

const audioCache = new Map();
const CACHE_DURATION = 10 * 60 * 1000;

// ═══════════════════════════════════════════════════════════
// BOT VERIFICATION METADATA (from sample)
// ═══════════════════════════════════════════════════════════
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

// ═══════════════════════════════════════════════════════════
// HELPER: YouTube URL detection & ID extraction
// ═══════════════════════════════════════════════════════════
function isYouTubeUrl(value = '') {
    if (!value) return false;
    return /(?:youtu\.be\/|youtube\.com\/watch\?v=|youtube\.com\/shorts\/|youtube\.com\/embed\/)/i.test(value);
}

function extractYoutubeVideoId(ytUrl) {
    if (!ytUrl) return '';
    if (ytUrl.includes('youtu.be/')) {
        const after = ytUrl.split('youtu.be/')[1];
        return after.split('?')[0].split('&')[0].trim();
    }
    if (ytUrl.includes('youtube.com')) {
        try {
            const url = new URL(ytUrl);
            if (url.searchParams.get('v')) return url.searchParams.get('v');
            const pathParts = url.pathname.split('/').filter(Boolean);
            if (pathParts[0] === 'shorts' && pathParts[1]) return pathParts[1];
        } catch {
            const match = ytUrl.match(/[?&]v=([^&]+)/i) || ytUrl.match(/\/shorts\/([^/?]+)/i);
            if (match && match[1]) return match[1];
        }
    }
    return '';
}

function wait(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

// ═══════════════════════════════════════════════════════════
// YOUTUBE SEARCH + DOWNLOAD (from play.js)
// ═══════════════════════════════════════════════════════════
async function searchYoutubeSong(query) {
    const search = await yts(query);
    const videos = search?.videos || [];
    if (!videos.length) throw new Error('No YouTube result found');
    const first = videos[0];
    return {
        url: first.url,
        title: first.title,
        thumbnail: first.thumbnail,
        author: first.author?.name || 'Unknown',
        duration: first.timestamp || 'Unknown',
        views: first.views || 0
    };
}

async function downloadAudioBuffer(downloadUrl, retries = 3) {
    for (let attempt = 1; attempt <= retries; attempt++) {
        try {
            const response = await axios.get(downloadUrl, {
                timeout: DOWNLOAD_TIMEOUT_MS,
                responseType: 'arraybuffer',
                maxRedirects: 15,
                headers: {
                    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
                    Accept: 'audio/mpeg,audio/mp4,audio/flac,*/*;q=0.8',
                    Referer: 'https://www.youtube.com/',
                    'Accept-Encoding': 'gzip, deflate, br'
                },
                validateStatus: (status) => status >= 200 && status < 500
            });
            if (response.data && response.data.length > 1000) {
                const buffer = Buffer.from(response.data);
                const contentType = String(response.headers?.['content-type'] || '').toLowerCase();
                const preview = buffer.subarray(0, 100).toString('utf8').trim().toLowerCase();
                const isHtml = contentType.includes('text/html') || preview.startsWith('<!doctype') || preview.startsWith('<html');
                if (!isHtml) return buffer;
            }
            if (attempt < retries) await wait(1000 * attempt);
        } catch (err) {
            if (attempt === retries) throw err;
            await wait(1000 * attempt);
        }
    }
    throw new Error('Failed to download audio');
}

async function fetchFromMultipleAPIs(videoId, youtubeUrl) {
    const promises = AUDIO_APIS.map(async (apiConfig) => {
        for (let attempt = 1; attempt <= 2; attempt++) {
            try {
                const params = new URLSearchParams();
                params.append(apiConfig.paramKey, youtubeUrl);
                if (apiConfig.quality) params.append('quality', apiConfig.quality);
                const apiUrl = `${apiConfig.url}?${params.toString()}`;
                const response = await axios.get(apiUrl, { ...AXIOS_DEFAULTS, timeout: AUDIO_TIMEOUT_MS });
                if (response.data) {
                    return { apiName: apiConfig.name, api: apiConfig.url, response: response.data, success: true, config: apiConfig };
                }
            } catch (err) {
                if (attempt < 2) await wait(1000);
            }
        }
        return { apiName: apiConfig.name, api: apiConfig.url, success: false };
    });
    const results = await Promise.allSettled(promises);
    return results
        .filter((result) => result.status === 'fulfilled' && result.value.success)
        .map((result) => result.value);
}

function parseAudioResponse(apiResult) {
    const data = apiResult?.response;
    const resultData = data?.result || data?.data || data;
    if (!resultData || typeof resultData !== 'object') return null;

    let downloadUrl, title = 'Unknown Title', thumbnail = '', quality = '128kbps', duration = 'Unknown';

    if (apiResult.apiName.startsWith('apiziaul')) {
        downloadUrl = resultData.downloadUrl || resultData.url;
        title = resultData.title || title;
        thumbnail = resultData.thumbnail || '';
        quality = resultData.quality || quality;
        duration = resultData.duration || duration;
    } else if (apiResult.apiName === 'nexray-savetube') {
        downloadUrl = resultData.url || resultData.downloadUrl;
        title = resultData.title || title;
        thumbnail = resultData.thumbnail || '';
        quality = resultData.quality ? `${resultData.quality}kbps` : quality;
        duration = resultData.duration || duration;
    } else {
        downloadUrl = resultData.downloadUrl || resultData.url || resultData.download_link;
        title = resultData.title || resultData.name || title;
        thumbnail = resultData.thumbnail || resultData.thumb || '';
        quality = resultData.quality || resultData.bitrate || quality;
        duration = typeof resultData.duration === 'number'
            ? `${Math.floor(resultData.duration / 60)}:${String(resultData.duration % 60).padStart(2, '0')}`
            : resultData.duration || duration;
    }

    return typeof downloadUrl === 'string' && /^https?:\/\//i.test(downloadUrl)
        ? { downloadUrl, title, thumbnail, quality, duration }
        : null;
}

async function getYoutubeAudio(ytUrl) {
    const videoId = extractYoutubeVideoId(ytUrl);
    if (!videoId) throw new Error('Invalid YouTube URL');

    const cached = audioCache.get(videoId);
    if (cached && Date.now() - cached.timestamp < CACHE_DURATION) {
        return cached.data;
    }

    const results = await fetchFromMultipleAPIs(videoId, ytUrl);
    if (!results.length) throw new Error('All API sources failed');

    let selectedResult, parsedAudio, buffer;
    for (const apiResult of results) {
        const candidate = parseAudioResponse(apiResult);
        if (!candidate) continue;
        try {
            const candidateBuffer = await downloadAudioBuffer(candidate.downloadUrl);
            selectedResult = apiResult;
            parsedAudio = candidate;
            buffer = candidateBuffer;
            break;
        } catch (error) {
            console.warn(`⚠️ ${apiResult.apiName} failed:`, error.message);
        }
    }

    if (!buffer) throw new Error('All API sources returned unusable audio');

    const { title, thumbnail, quality, duration } = parsedAudio;
    const audioData = {
        buffer,
        title: String(title).replace(/\s+/g, ' ').trim(),
        thumbnail: thumbnail || 'https://i.imgur.com/4XfCwQ0.png',
        quality,
        duration,
        source: selectedResult.apiName,
        videoUrl: ytUrl,
        videoId,
        fileSize: buffer.length,
        fileSizeMB: (buffer.length / 1024 / 1024).toFixed(2)
    };

    audioCache.set(videoId, { data: audioData, timestamp: Date.now() });
    return audioData;
}

// ═══════════════════════════════════════════════════════════
// UPLOAD & ENCRYPT (from podcast.js)
// ═══════════════════════════════════════════════════════════
async function uploadAndEncrypt(sock, buffer, mediaType, mimetype) {
    const keyInfo = mediaType === 'audio'
        ? 'WhatsApp Audio Keys'
        : mediaType === 'image'
        ? 'WhatsApp Image Keys'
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

    const tmpPath = path.join(os.tmpdir(), `podcast-${mediaType}-${crypto.randomBytes(6).toString('hex')}.enc`);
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

// ═══════════════════════════════════════════════════════════
// BUILD JARVIS ENVELOPE
// ═══════════════════════════════════════════════════════════
function buildJarvisEnvelope(mediaItems, displayText) {
    const file_metadata = {};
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
    return JSON.stringify({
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
    });
}

function buildUnifiedResponse(mediaItems, sectionsText, displayText) {
    const sections = sectionsText.map(text => ({
        view_model: {
            __typename: 'GenAISingleLayoutViewModel',
            primitive: { __typename: 'GenAIMarkdownTextUXPrimitive', text }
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

// ═══════════════════════════════════════════════════════════
// MAIN: SEND RICH PODCAST CARD
// ═══════════════════════════════════════════════════════════
async function sendPodcastRich(sock, chatId, options) {
    const { audios = [], images = [], subtitle = 'Podcast pilihan' } = options;
    if (!audios.length && !images.length) throw new Error('No media');

    const mediaItems = [];
    const uploadJobs = [];

    // Audio uploads
    for (let i = 0; i < audios.length; i++) {
        const a = audios[i];
        const sandboxUrl = `sandbox://workspace/your_files/jarvis/${a.filename}`;
        uploadJobs.push(
            uploadAndEncrypt(sock, a.buffer, 'audio', a.mimetype || 'audio/mpeg').then(up => {
                mediaItems.push({ sandboxUrl, filename: a.filename, mediaType: 'audio', uploaded: up, title: a.title });
            })
        );
    }

    // Image uploads
    for (let i = 0; i < images.length; i++) {
        const im = images[i];
        const sandboxUrl = `sandbox://workspace/podcasts/podcast-track-${Date.now()}/cover/${im.filename}`;
        uploadJobs.push(
            uploadAndEncrypt(sock, im.buffer, 'image', im.mimetype || 'image/jpeg').then(up => {
                mediaItems.push({ sandboxUrl, filename: im.filename, mediaType: 'image', uploaded: up, title: im.title });
            })
        );
    }

    await Promise.all(uploadJobs);

    // Display text
    const audioLines = audios.map(a => `![${a.title || a.filename}](sandbox://workspace/your_files/jarvis/${a.filename})`).join('\n\n');
    const imageLines = images.map(im => `![${im.title || im.filename}](sandbox://workspace/podcasts/podcast-track-${Date.now()}/cover/${im.filename})`).join('\n\n');
    const displayText = `${subtitle}\n\n${audioLines}${imageLines ? '\n\n' + imageLines : ''}`;

    // Sections
    const sectionsText = [];
    for (const a of audios) sectionsText.push(`Audio: ${a.title || a.filename}`);
    sectionsText.push(subtitle);
    for (const im of images) sectionsText.push(`Photo: ${im.title || im.filename}`);
    sectionsText.push('Media in this message can be viewed in WhatsApp on a device that supports it.');

    const unifiedResponseData = buildUnifiedResponse(mediaItems, sectionsText, displayText);

    // Media details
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

    // Message payload
    const messagePayload = {
        messageContextInfo: {
            messageSecret: crypto.randomBytes(32).toString('base64'),
            botMetadata: {
                verificationMetadata: BOT_VERIFICATION_METADATA.verificationMetadata,
                unifiedResponseMutation: { mediaDetailsMetadataList }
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
                        forwardedAiBotMessageInfo: { botJid: '1807055946647697@bot' },
                        forwardOrigin: 5,
                        botMessageSharingInfo: { forwardScore: 2 }
                    }
                }
            }
        }
    };

    return sock.relayMessage(chatId, messagePayload, {});
}

// ═══════════════════════════════════════════════════════════
// 🔥 MAIN COMMAND: .podcast <song name>
// ═══════════════════════════════════════════════════════════
async function podcastCommand(sock, chatId, message, args) {
    const startTime = Date.now();
    try {
        const query = String(args || '').trim();

        // No query → show help
        if (!query) {
            return sock.sendMessage(chatId, {
                text: `🎧 *PODCAST / AUDIO RICH CARD*\n\n` +
                      `Tumia:\n` +
                      `• *.podcast <jina la wimbo>*\n` +
                      `• *.podcast <youtube_url>*\n\n` +
                      `Mifano:\n` +
                      `• .podcast Marioo Mvua\n` +
                      `• .podcast Jay Melody Upweke\n` +
                      `• .podcast https://youtu.be/xxx\n\n` +
                      `_Itatuma kadi ya podcast yenye audio player_`
            }, { quoted: message });
        }

        // React: searching
        await sock.sendMessage(chatId, { react: { text: '🔍', key: message.key } });

        // ────────────────────────────────────────
        // STEP 1: Search YouTube (kama sio URL)
        // ────────────────────────────────────────
        let selectedUrl = query;
        let songMeta = null;

        if (!isYouTubeUrl(query)) {
            songMeta = await searchYoutubeSong(query);
            selectedUrl = songMeta.url;
        } else {
            // Extract meta from URL
            const videoId = extractYoutubeVideoId(query);
            songMeta = {
                url: query,
                title: query,
                thumbnail: `https://img.youtube.com/vi/${videoId}/maxresdefault.jpg`,
                author: 'YouTube',
                duration: 'Audio'
            };
        }

        const title = String(songMeta?.title || query).replace(/\s+/g, ' ').trim();
        const safeTitle = title.length > 60 ? `${title.slice(0, 57)}...` : title;

        // React: downloading
        await sock.sendMessage(chatId, { react: { text: '⬇️', key: message.key } });

        // ────────────────────────────────────────
        // STEP 2: Download audio
        // ────────────────────────────────────────
        const audioData = await getYoutubeAudio(selectedUrl);
        const finalTitle = String(audioData.title || title).replace(/\s+/g, ' ').trim();

        console.log(`[podcast] ✅ Audio downloaded: ${audioData.fileSizeMB} MB from ${audioData.source}`);

        // React: uploading
        await sock.sendMessage(chatId, { react: { text: '📤', key: message.key } });

        // ────────────────────────────────────────
        // STEP 3: Download thumbnail kwa cover
        // ────────────────────────────────────────
        const images = [];
        try {
            const thumbUrl = audioData.thumbnail || songMeta?.thumbnail;
            if (thumbUrl) {
                const thumbRes = await axios.get(thumbUrl, {
                    responseType: 'arraybuffer',
                    timeout: 15000,
                    headers: { 'User-Agent': 'Mozilla/5.0' }
                });
                images.push({
                    buffer: Buffer.from(thumbRes.data),
                    filename: `cover-${audioData.videoId}.jpg`,
                    title: 'Custom Cover',
                    mimetype: 'image/jpeg'
                });
            }
        } catch (e) {
            console.warn('[podcast] Thumbnail failed:', e.message);
        }

        // ────────────────────────────────────────
        // STEP 4: Send rich podcast card
        // ────────────────────────────────────────
        const audios = [{
            buffer: audioData.buffer,
            filename: `${finalTitle.replace(/[^\w\s-]/g, '').replace(/\s+/g, '-')}.mp3`,
            title: finalTitle,
            mimetype: 'audio/mpeg'
        }];

        await sendPodcastRich(sock, chatId, {
            audios,
            images,
            subtitle: `${finalTitle}\n\n👤 ${songMeta?.author || 'YouTube'}\n⏱️ ${audioData.duration || songMeta?.duration || 'Audio'}\n🎧 ${audioData.quality || 'MP3'}`
        });

        // React: success
        await sock.sendMessage(chatId, { react: { text: '✅', key: message.key } });

        const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);
        console.log(`[podcast] ✅ Sent in ${elapsed}s`);

        // Optional: text confirmation
        await sock.sendMessage(chatId, {
            text: `✅ *${finalTitle}*\n\n📦 ${audioData.fileSizeMB} MB\n🎧 ${audioData.quality}\n⏱️ ${audioData.duration}\n🌐 ${audioData.source}`
        }, { quoted: message });

    } catch (err) {
        console.error('[podcast] Error:', err);
        await sock.sendMessage(chatId, { react: { text: '❌', key: message.key } });

        let errorMsg = '❌ Imefeli kupata wimbo.\n\n';
        if (err.message.includes('All API sources failed')) {
            errorMsg += 'Vyanzo vyote vya download vimefeli. Jaribu tena baada ya dakika kadhaa.';
        } else if (err.message.includes('No YouTube result')) {
            errorMsg += 'Hakuna matokeo ya YouTube kwa jina hilo. Jaribu jina lingine.';
        } else if (err.message.includes('Invalid YouTube URL')) {
            errorMsg += 'YouTube URL si sahihi.';
        } else if (err.message.includes('waUploadToServer')) {
            errorMsg += 'Baileys build haina support ya upload. Tumia baileys toleo la kisasa.';
        } else {
            errorMsg += `Hitilafu: ${err.message?.substring(0, 100)}`;
        }

        await sock.sendMessage(chatId, { text: errorMsg }, { quoted: message });
    }
}

// ═══════════════════════════════════════════════════════════
// CACHE CLEANUP
// ═══════════════════════════════════════════════════════════
setInterval(() => {
    const now = Date.now();
    for (const [key, value] of audioCache.entries()) {
        if (now - value.timestamp > CACHE_DURATION) {
            audioCache.delete(key);
        }
    }
}, 60000);

// ═══════════════════════════════════════════════════════════
// EXPORTS
// ═══════════════════════════════════════════════════════════
module.exports = podcastCommand;
module.exports.name = 'podcast';
module.exports.aliases = ['pod', 'audiocard'];
module.exports.category = 'media';
module.exports.desc = 'Search & send podcast audio card (YouTube)';
module.exports.description = module.exports.desc;
module.exports.execute = podcastCommand;
module.exports.sendPodcastRich = sendPodcastRich;
module.exports.getYoutubeAudio = getYoutubeAudio;
module.exports.searchYoutubeSong = searchYoutubeSong;