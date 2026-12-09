/**
 * WhatsApp Chat Theme Command
 * All-in-one theme changer for groups
 * 
 * Usage:
 *   .theme                        → Show menu
 *   .theme list                   → List available themes
 *   .theme aurora                 → Animated wallpaper
 *   .theme gradient               → Animated wallpaper
 *   .theme iridescent             → Animated wallpaper
 *   .theme lavalamp               → Animated wallpaper
 *   .theme stock <id>             → Stock wallpaper (WhatsApp ID)
 *   .theme solid <hex>            → Solid color (e.g. .theme solid FF69B4)
 *   .theme img <url>              → Custom image from URL
 *   .theme dim <0-1>              → Set dim level for current theme
 *   .theme reset                  → Reset to default
 */

const crypto = require('crypto');
const { proto } = require('@whiskeysockets/baileys');

// ────────────────────────────────────────────────
// CONSTANTS
// ────────────────────────────────────────────────
const PROTOCOL_TYPE_CHAT_THEME = 34;

const ANIMATED_WALLPAPERS = ['gradient', 'iridescent', 'aurora', 'lavalamp'];

// Popular WhatsApp stock wallpapers (subset - full list on pastebin)
const POPULAR_STOCK = {
    'moon': 'wallpaper_joshua_tree_moon_001',
    'forest': 'wallpaper_forest_001',
    'ocean': 'wallpaper_ocean_001',
    'mountains': 'wallpaper_mountains_001',
    'sunset': 'wallpaper_sunset_001',
    'stars': 'wallpaper_stars_001',
    'abstract': 'wallpaper_abstract_001',
    'flowers': 'wallpaper_flowers_001',
};

const PREFIX = '.';

// ────────────────────────────────────────────────
// HELPERS
// ────────────────────────────────────────────────
const delay = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Convert hex color (RRGGBB or AARRGGBB) to ARGB integer (0xAARRGGBB)
 */
function hexToArgb(hex, defaultAlpha = 0xFF) {
    let h = String(hex).replace(/^#/, '').trim();
    if (h.length === 6) h = defaultAlpha.toString(16).padStart(2, '0') + h;
    if (h.length !== 8) throw new Error('Hex lazima iwe 6 au 8 characters (RRGGBB au AARRGGBB)');
    const val = parseInt(h, 16);
    if (Number.isNaN(val)) throw new Error('Hex color si sahihi');
    return val >>> 0;
}

/**
 * Get sender ID based on group addressing mode
 */
function getSenderId(sock, meta) {
    const me = sock.authState?.creds?.me || sock.user || {};
    const modo = meta?.addressingMode || 'lid';
    return modo === 'lid' && me.lid ? me.lid : me.id;
}

/**
 * Encrypt & send a theme protocol message
 */
async function sendThemeProtocol(sock, groupJid, themeObj, meta) {
    const me = sock.authState?.creds?.me || sock.user || {};
    const modo = meta?.addressingMode || 'lid';
    const senderId = getSenderId(sock, meta);

    // Encode protobuf
    const raw = Buffer.from(proto.Message.encode(themeObj).finish());

    // Pad (WhatsApp requirement)
    const padLen = (crypto.randomBytes(1)[0] & 0x0f) + 1;
    const padded = Buffer.concat([raw, Buffer.alloc(padLen, padLen)]);

    // Encrypt via Signal Protocol
    const { ciphertext } = await sock.signalRepository.encryptGroupMessage({
        group: groupJid,
        data: padded,
        meId: senderId,
    });

    const id = '3EB0' + crypto.randomBytes(9).toString('hex').toUpperCase();

    await sock.sendNode({
        tag: 'message',
        attrs: {
            id,
            to: groupJid,
            type: 'media',
            addressing_mode: modo,
        },
        content: [
            {
                tag: 'enc',
                attrs: {
                    v: '2',
                    type: 'skmsg',
                    mediatype: 'chat_theme',
                },
                content: ciphertext,
            },
        ],
    });

    return id;
}

/**
 * Build theme object
 */
function buildThemeObject(options = {}) {
    const {
        clearTheme = false,
        colorSchemeId,
        defaultWallpaper,
        stockImage,
        customImage,
        animatedWallpaper,
        solidColor,
    } = options;

    return {
        protocolMessage: {
            type: PROTOCOL_TYPE_CHAT_THEME,
            chatThemeSetting: {
                settingTimestampMs: Date.now(),
                clearTheme,
                colorSchemeId: colorSchemeId ?? undefined,
                defaultWallpaper: defaultWallpaper ?? undefined,
                stockImage: stockImage ?? undefined,
                customImage: customImage ?? undefined,
                animatedWallpaper: animatedWallpaper ?? undefined,
                solidColor: solidColor ?? undefined,
            },
        },
    };
}

/**
 * Upload custom image to WhatsApp chat-wallpaper endpoint
 */
async function uploadCustomWallpaper(sock, imageBuffer) {
    const mediaKey = crypto.randomBytes(32);
    const expanded = Buffer.from(
        crypto.hkdfSync(
            'sha256',
            mediaKey,
            Buffer.alloc(32),
            Buffer.from('WhatsApp Chat Wallpaper Keys'),
            112
        )
    );

    const iv = expanded.subarray(0, 16);
    const cipherKey = expanded.subarray(16, 48);
    const macKey = expanded.subarray(48, 80);

    const cipher = crypto.createCipheriv('aes-256-cbc', cipherKey, iv);
    const enc = Buffer.concat([cipher.update(imageBuffer), cipher.final()]);
    const mac = crypto
        .createHmac('sha256', macKey)
        .update(Buffer.concat([iv, enc]))
        .digest()
        .subarray(0, 10);

    const encFile = Buffer.concat([enc, mac]);
    const fileSha256 = crypto.createHash('sha256').update(imageBuffer).digest();
    const fileEncSha256 = crypto.createHash('sha256').update(encFile).digest();

    const mediaConn = await sock.refreshMediaConn(true);
    const hostData = mediaConn.hosts[0];
    const host = hostData.hostname || hostData;
    const token = fileEncSha256.toString('base64url');
    const uploadUrl = `https://${host}/mms/chat-wallpaper-image/${encodeURIComponent(token)}?auth=${encodeURIComponent(mediaConn.auth)}&token=${encodeURIComponent(token)}`;

    const uploadRes = await fetch(uploadUrl, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/octet-stream',
            Origin: 'https://web.whatsapp.com',
        },
        body: encFile,
    });

    if (!uploadRes.ok) {
        throw new Error(`Upload failed: HTTP ${uploadRes.status}`);
    }

    const uploadJson = await uploadRes.json();
    const directPath = uploadJson.direct_path || uploadJson.directPath;
    if (!directPath) throw new Error('Upload returned no direct_path');

    return {
        directPath,
        mediaKey,
        fileEncSha256,
        fileSha256,
    };
}

// ────────────────────────────────────────────────
// MENU
// ────────────────────────────────────────────────
function getMenuText() {
    return `🎨 *WHATSAPP CHAT THEME*

*Animated Wallpaper:*
${PREFIX}theme aurora
${PREFIX}theme gradient
${PREFIX}theme iridescent
${PREFIX}theme lavalamp

*Stock Wallpaper:*
${PREFIX}theme stock moon
${PREFIX}theme stock forest
${PREFIX}theme stock ocean
${PREFIX}theme stock mountains
${PREFIX}theme stock sunset
${PREFIX}theme stock stars
${PREFIX}theme stock abstract
${PREFIX}theme stock flowers

*Solid Color:*
${PREFIX}theme solid FF69B4
${PREFIX}theme solid 8B008B

*Custom Image:*
${PREFIX}theme img <url>

*Dim Level (0-1):*
${PREFIX}theme dim 0.5

*Reset:*
${PREFIX}theme reset

*List zote:*
${PREFIX}theme list`;
}

function getListText() {
    return `📋 *AVAILABLE THEMES*

🎬 *Animated (4):*
${ANIMATED_WALLPAPERS.map((t) => `• ${t}`).join('\n')}

🖼️ *Stock (${Object.keys(POPULAR_STOCK).length}):*
${Object.entries(POPULAR_STOCK).map(([k, v]) => `• ${k} → ${v}`).join('\n')}

🎨 *Solid Colors:*
• ${PREFIX}theme solid <HEX>  (mfano: FF69B4)
• Inaweza kuwa 6 au 8 chars
• Format: RRGGBB au AARRGGBB

🖼️ *Custom Image:*
• ${PREFIX}theme img <url>
• Format: JPEG/PNG
• Max 16MB

🔄 *Reset:*
• ${PREFIX}theme reset`;
}

// ────────────────────────────────────────────────
// MAIN COMMAND
// ────────────────────────────────────────────────
async function themeCommand(sock, chatId, message, args) {
    // Validate group
    if (!chatId.endsWith('@g.us')) {
        return sock.sendMessage(chatId, {
            text: '❌ Command hii inafanya kazi kwenye *group* pekee.',
        }, { quoted: message });
    }

    const parts = String(args || '').trim().split(/\s+/).filter(Boolean);
    const sub = parts[0]?.toLowerCase();
    const rest = parts.slice(1).join(' ');

    try {
        // Get group metadata
        const meta = await sock.groupMetadata(chatId);

        // ────────────────────────────────────────
        // No subcommand → show menu
        // ────────────────────────────────────────
        if (!sub) {
            return sock.sendMessage(chatId, { text: getMenuText() }, { quoted: message });
        }

        // ────────────────────────────────────────
        // LIST
        // ────────────────────────────────────────
        if (sub === 'list') {
            return sock.sendMessage(chatId, { text: getListText() }, { quoted: message });
        }

        // ────────────────────────────────────────
        // RESET
        // ────────────────────────────────────────
        if (sub === 'reset' || sub === 'clear' || sub === 'default') {
            const themeObj = buildThemeObject({ clearTheme: true });
            const id = await sendThemeProtocol(sock, chatId, themeObj, meta);
            return sock.sendMessage(chatId, {
                text: `✅ Theme imerudishwa default\nID: \`${id}\``,
            }, { quoted: message });
        }

        // ────────────────────────────────────────
        // ANIMATED WALLPAPER
        // ────────────────────────────────────────
        if (ANIMATED_WALLPAPERS.includes(sub)) {
            const dimLevel = 0;
            const themeObj = buildThemeObject({
                animatedWallpaper: {
                    animatedWallpaperId: sub,
                    dimLevel,
                },
            });
            const id = await sendThemeProtocol(sock, chatId, themeObj, meta);
            return sock.sendMessage(chatId, {
                text: `✅ Animated theme *${sub}* imewekwa!\nID: \`${id}\``,
            }, { quoted: message });
        }

        // ────────────────────────────────────────
        // STOCK WALLPAPER
        // ────────────────────────────────────────
        if (sub === 'stock') {
            const key = rest.trim().toLowerCase();
            if (!key) {
                return sock.sendMessage(chatId, {
                    text: `📋 *Stock Wallpapers zilizopo:*\n\n${Object.keys(POPULAR_STOCK).map((k) => `• ${k}`).join('\n')}\n\nTumia: ${PREFIX}theme stock <name>`,
                }, { quoted: message });
            }

            const stockId = POPULAR_STOCK[key] || (key.startsWith('wallpaper_') ? key : null);
            if (!stockId) {
                return sock.sendMessage(chatId, {
                    text: `❌ Stock theme \`${key}\` haipo.\n\nTumia ${PREFIX}theme stock kupata list.`,
                }, { quoted: message });
            }

            const themeObj = buildThemeObject({
                stockImage: {
                    stockImageId: stockId,
                    dimLevel: 0.3,
                },
            });
            const id = await sendThemeProtocol(sock, chatId, themeObj, meta);
            return sock.sendMessage(chatId, {
                text: `✅ Stock wallpaper *${key}* imewekwa!\nID: \`${id}\``,
            }, { quoted: message });
        }

        // ────────────────────────────────────────
        // SOLID COLOR
        // ────────────────────────────────────────
        if (sub === 'solid' || sub === 'color') {
            const hex = rest.trim();
            if (!hex) {
                return sock.sendMessage(chatId, {
                    text: `🎨 *Solid Color*\n\nTumia: ${PREFIX}theme solid <HEX>\n\nMifano:\n• ${PREFIX}theme solid FF69B4\n• ${PREFIX}theme solid 8B008B\n• ${PREFIX}theme solid 1E90FF`,
                }, { quoted: message });
            }

            const argb = hexToArgb(hex);
            // Kama mtumiaji hakuweka alpha, tumia 0xFF (opaque) kwa light, 0xFF kwa dark
            const themeObj = buildThemeObject({
                solidColor: {
                    backgroundLightArgb: argb,
                    backgroundDarkArgb: argb,
                    isDoodleEnabled: true,
                    doodleLightArgb: 0xFFFFFFFF,
                    doodleDarkArgb: 0xFF222222,
                },
            });
            const id = await sendThemeProtocol(sock, chatId, themeObj, meta);
            return sock.sendMessage(chatId, {
                text: `✅ Solid color *#${hex.replace(/^#/, '')}* imewekwa!\nID: \`${id}\``,
            }, { quoted: message });
        }

        // ────────────────────────────────────────
        // CUSTOM IMAGE
        // ────────────────────────────────────────
        if (sub === 'img' || sub === 'image' || sub === 'wallpaper') {
            let url = rest.trim();

            // Check if user replied to an image
            const quoted = message.message?.extendedTextMessage?.contextInfo?.quotedMessage;
            const hasQuotedImage = quoted?.imageMessage;

            if (!url && !hasQuotedImage) {
                return sock.sendMessage(chatId, {
                    text: `🖼️ *Custom Wallpaper*\n\nTumia:\n• ${PREFIX}theme img <url>\n• Au reply picha na ${PREFIX}theme img`,
                }, { quoted: message });
            }

            await sock.sendMessage(chatId, { text: '⏳ Inapakia wallpaper...' }, { quoted: message });

            let imageBuffer;

            // Download from quoted image
            if (hasQuotedImage) {
                const { downloadMediaMessage } = require('@whiskeysockets/baileys');
                const quotedMsg = {
                    key: {
                        remoteJid: chatId,
                        id: message.message.extendedTextMessage.contextInfo.stanzaId,
                        participant: message.message.extendedTextMessage.contextInfo.participant,
                    },
                    message: quoted,
                };
                imageBuffer = await downloadMediaMessage(quotedMsg, 'buffer', {}, {
                    logger: undefined,
                    reuploadRequest: sock.updateMediaMessage,
                });
            } else {
                // Download from URL
                const res = await fetch(url, {
                    headers: { 'User-Agent': 'Mozilla/5.0' },
                    signal: AbortSignal.timeout(30000),
                });
                if (!res.ok) throw new Error(`HTTP ${res.status}`);
                imageBuffer = Buffer.from(await res.arrayBuffer());
            }

            if (!imageBuffer || imageBuffer.length === 0) {
                throw new Error('Picha ni empty');
            }

            const uploaded = await uploadCustomWallpaper(sock, imageBuffer);
            const themeObj = buildThemeObject({
                customImage: {
                    directPath: uploaded.directPath,
                    mediaKey: uploaded.mediaKey,
                    fileEncSha256: uploaded.fileEncSha256,
                    fileSha256: uploaded.fileSha256,
                    dimLevel: 0.2,
                },
            });
            const id = await sendThemeProtocol(sock, chatId, themeObj, meta);

            return sock.sendMessage(chatId, {
                text: `✅ Custom wallpaper imewekwa!\nID: \`${id}\``,
            }, { quoted: message });
        }

        // ────────────────────────────────────────
        // DIM LEVEL (change brightness)
        // ────────────────────────────────────────
        if (sub === 'dim') {
            const val = parseFloat(rest);
            if (Number.isNaN(val) || val < 0 || val > 1) {
                return sock.sendMessage(chatId, {
                    text: `⚙️ *Dim Level*\n\nTumia: ${PREFIX}theme dim <0-1>\n\nMifano:\n• ${PREFIX}theme dim 0\n• ${PREFIX}theme dim 0.5\n• ${PREFIX}theme dim 1`,
                }, { quoted: message });
            }

            // Dim inatumika tu na stock au custom image
            // Tumia stock ya default kama hakuna
            const themeObj = buildThemeObject({
                stockImage: {
                    stockImageId: POPULAR_STOCK['moon'],
                    dimLevel: val,
                },
            });
            const id = await sendThemeProtocol(sock, chatId, themeObj, meta);
            return sock.sendMessage(chatId, {
                text: `✅ Dim level imewekwa *${val}*\nID: \`${id}\``,
            }, { quoted: message });
        }

        // ────────────────────────────────────────
        // Unknown subcommand
        // ────────────────────────────────────────
        return sock.sendMessage(chatId, {
            text: `❌ *${sub}* haijulikani.\n\nTumia ${PREFIX}theme kupata menu.`,
        }, { quoted: message });

    } catch (err) {
        console.error('[theme] Error:', err);
        return sock.sendMessage(chatId, {
            text: `❌ Hitilafu: ${err.message?.substring(0, 150) || 'Unknown error'}\n\n` +
                  `Hakikisha:\n` +
                  `• Bot ni admin kwenye group\n` +
                  `• URL ni sahihi\n` +
                  `• Hex color ni sahihi`,
        }, { quoted: message });
    }
}

// ────────────────────────────────────────────────
// EXPORTS
// ────────────────────────────────────────────────
module.exports = themeCommand;
module.exports.name = 'theme';
module.exports.aliases = ['wallpaper', 'chattheme'];
module.exports.category = 'group';
module.exports.desc = 'Badilisha WhatsApp chat theme (animated, stock, solid, custom)';
module.exports.description = module.exports.desc;
module.exports.execute = themeCommand;
