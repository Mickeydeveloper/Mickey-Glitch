const settings = require('../settings');
const axios = require('axios');

// ═══════════════════════════════════════════════════════════
// AIRich (optional)
// ═══════════════════════════════════════════════════════════
let AIRich, richSupported;
try {
    const baileys = require('toxic-baileys');
    AIRich = baileys.AIRich;
    richSupported = baileys.richSupported;
} catch (err) {
    try {
        const baileys = require('zahan-baileys');
        AIRich = baileys.MB?.AIRich;
        richSupported = () => true;
    } catch (err2) {
        console.log('[CONNECTION] AIRich not found. Using A2UI fallback.');
    }
}

const CONFIG = {
    BANNER: 'https://github.com/Mickeymozy/Mickey-Vip/blob/main/Privacy/connection.jpg?raw=true',
    FOOTER: '𝐌𝐈𝐂𝐊𝐄𝐘 𝐆𝐋𝐈𝐓𝐂𝐇',
    NEWSLETTER_JID: '120363398106360290@newsletter',
    NEWSLETTER_NAME: '🅼🅸🅲🅺🅴🆈',
    SERVER_MESSAGE_ID: 143
};

// ═══════════════════════════════════════════════════════════
// HELPERS
// ═══════════════════════════════════════════════════════════
async function fetchThumbnail() {
    if (!CONFIG.BANNER) return null;
    try {
        const response = await axios.get(CONFIG.BANNER, {
            responseType: 'arraybuffer',
            timeout: 15000,
            maxContentLength: 5 * 1024 * 1024
        });
        let buffer = Buffer.from(response.data);
        try {
            const sharp = require('sharp');
            buffer = await sharp(buffer)
                .resize(400, 400, { fit: 'cover' })
                .jpeg({ quality: 85 })
                .toBuffer();
        } catch {}
        return buffer;
    } catch (error) {
        console.log('[CONNECTION] Thumbnail unavailable:', error.message);
        return null;
    }
}

function formatUptime(ms) {
    const seconds = Math.floor(ms / 1000);
    const days = Math.floor(seconds / 86400);
    const hours = Math.floor((seconds % 86400) / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    if (days > 0) return `${days}d ${hours}h`;
    if (hours > 0) return `${hours}h ${minutes}m`;
    return `${minutes}m ${seconds % 60}s`;
}

/**
 * ⚡ Maneno MAFUPI SANA - line moja tu kwa kila kitu
 */
function getConnectionShortText(botName, currentTime, uptime) {
    return [
        `🟢 *${botName}*`,
        ``,
        `✅ Online`,
        `⚡ Ready`,
        `⏱ ${uptime}`,
        ``,
        `_${CONFIG.FOOTER}_`
    ].join('\n').trim();
}

/**
 * ⚡ Maneno MAFUPI SANA kwa A2UI sections
 */
function getShortSections(botName, currentTime, uptime) {
    return {
        status: `✅ *Online*\n⚡ *Ready*\n⏱ ${uptime}`,
        details: `📱 WhatsApp\n🔧 Baileys\n🕒 ${currentTime.split(',').pop()?.trim() || currentTime}`
    };
}

// ═══════════════════════════════════════════════════════════
// 🎨 RICH CARD (AIRich) - Picha Juu, Maneno Mafupi
// ═══════════════════════════════════════════════════════════
async function sendRichConnectionCard(sock, chatId, textBody) {
    const botName = settings.botName || settings.botname || 'Mickey Glitch';
    const now = new Date().toLocaleString('en-GB', {
        timeZone: 'Africa/Dar_es_Salaam',
        dateStyle: 'full',
        timeStyle: 'medium'
    });
    const uptime = formatUptime(Date.now() - (global.botStartTime || Date.now()));

    if (!AIRich || (richSupported && !richSupported())) {
        throw new Error('AIRich not supported');
    }

    // 🔥 IMAGE KWANZA, kisha title, kisha text mafupi
    const rich = new AIRich(sock)
        // 1️⃣ PICHA JUU KABISA
        .addImage(CONFIG.BANNER, { variant: 'header', fit: 'cover' })
        // 2️⃣ TITLE (jina la bot tu)
        .setTitle(`🟢 ${botName}`)
        // 3️⃣ SHORT INFO (badala ya table)
        .addText(`✅ *Online* • ⚡ *Ready*`)
        .addText(`⏱ *${uptime}*`)
        // 4️⃣ SUGGESTIONS
        .addSuggest(['📋 Menu', '📡 Ping', '👑 Owner'])
        // 5️⃣ FOOTER (mwisho)
        .setFooter(CONFIG.FOOTER);

    return rich.send(chatId, {
        contextInfo: {
            forwardingScore: 999,
            isForwarded: true,
            forwardedNewsletterMessageInfo: {
                newsletterJid: CONFIG.NEWSLETTER_JID,
                newsletterName: CONFIG.NEWSLETTER_NAME,
                serverMessageId: CONFIG.SERVER_MESSAGE_ID
            }
        }
    });
}

// ═══════════════════════════════════════════════════════════
// 🎨 A2UI FALLBACK - Picha Juu, Maneno Mafupi
// ═══════════════════════════════════════════════════════════
async function sendFallbackConnection(sock, chatId, textBody) {
    try {
        const { A2UI, sendA2UIWidget } = require('./a2ui');
        if (A2UI && sendA2UIWidget) {
            const botName = settings.botName || settings.botname || 'Mickey Glitch';
            const uptime = formatUptime(Date.now() - (global.botStartTime || Date.now()));
            const currentTime = new Date().toLocaleString('en-GB', {
                timeZone: 'Africa/Dar_es_Salaam',
                hour: '2-digit',
                minute: '2-digit',
                hour12: false
            });

            const a2ui = new A2UI();

            // 🔥 MUHIMU: root inaanza na PICHA, kisha title, kisha text mafupi
            a2ui.root([
                // 1️⃣ PICHA JUU KABISA
                a2ui.image(CONFIG.BANNER, { 
                    variant: 'header', 
                    fit: 'cover'
                }),

                // 2️⃣ TITLE (maneno mawili tu)
                a2ui.text(`🟢 ${botName}`, { variant: 'h1' }),

                // 3️⃣ STATUS MFUPI (mstari mmoja)
                a2ui.text('✅ Online • ⚡ Ready', { variant: 'body' }),

                // 4️⃣ UPTIME (mstari mmoja)
                a2ui.text(`⏱ ${uptime} • 🕒 ${currentTime}`, { variant: 'caption' })
            ]);

            return sendA2UIWidget(sock, chatId, {
                a2ui,
                bodyText: getConnectionShortText(botName, currentTime, uptime),
                footer: CONFIG.FOOTER,
                buttons: [
                    { name: 'quick_reply', params: { display_text: '📋 Menu', id: '.menu' } },
                    { name: 'quick_reply', params: { display_text: '📡 Ping', id: '.ping' } },
                    { name: 'quick_reply', params: { display_text: '👑 Owner', id: '.owner' } }
                ],
                contextInfo: {
                    forwardingScore: 999,
                    isForwarded: true,
                    forwardedNewsletterMessageInfo: {
                        newsletterJid: CONFIG.NEWSLETTER_JID,
                        newsletterName: CONFIG.NEWSLETTER_NAME,
                        serverMessageId: CONFIG.SERVER_MESSAGE_ID
                    }
                },
                expiration: 7776000
            });
        }
    } catch (e) {
        // A2UI haipo
    }

    // Mwisho: text safi (mafupi)
    const botName = settings.botName || settings.botname || 'Mickey Glitch';
    const uptime = formatUptime(Date.now() - (global.botStartTime || Date.now()));
    return sock.sendMessage(chatId, {
        text: `🟢 *${botName}*\n\n✅ Online • ⚡ Ready\n⏱ ${uptime}\n\n_${CONFIG.FOOTER}_`
    });
}

// ═══════════════════════════════════════════════════════════
// MAIN HANDLER
// ═══════════════════════════════════════════════════════════
async function handleConnection(mickeySock, UI) {
    if (!global.botStartTime) global.botStartTime = Date.now();

    const now = Date.now();
    if (global.connectionNoticeSentAt && now - global.connectionNoticeSentAt < 60000) {
        await autoJoinTargets(mickeySock, UI);
        return;
    }

    const botJid = mickeySock.user?.id?.split(':')[0]?.split('@')[0];
    if (!botJid) {
        UI.warning('Bot JID unavailable. Connection notification skipped.');
        await autoJoinTargets(mickeySock, UI);
        return;
    }

    const recipient = `${botJid}@s.whatsapp.net`;
    const botName = settings.botName || settings.botname || 'Mickey Glitch Bot';
    const currentTime = new Date().toLocaleString('en-GB', {
        timeZone: 'Africa/Dar_es_Salaam',
        dateStyle: 'full',
        timeStyle: 'medium'
    });
    const uptime = formatUptime(Date.now() - global.botStartTime);

    // ⚡ Text mafupi
    const caption = getConnectionShortText(botName, currentTime, uptime);

    // Jaribu AIRich kwanza
    try {
        await sendRichConnectionCard(mickeySock, recipient, caption);
        global.connectionNoticeSentAt = Date.now();
        UI.success(`Rich connection card sent to: ${recipient}`);
    } catch (richError) {
        UI.warning(`Rich card failed: ${richError.message}. Using fallback...`);
        try {
            await sendFallbackConnection(mickeySock, recipient, caption);
            global.connectionNoticeSentAt = Date.now();
            UI.success(`Fallback connection notice sent to: ${recipient}`);
        } catch (fallbackError) {
            console.error('[CONNECTION FALLBACK]', fallbackError);
            UI.warning('Connection notification failed.');
        }
    }

    await autoJoinTargets(mickeySock, UI);
}

// ═══════════════════════════════════════════════════════════
// AUTO JOIN
// ═══════════════════════════════════════════════════════════
async function autoJoinTargets(mickeySock, UI) {
    const groups = settings.autoJoin?.groups || [];
    const channels = settings.autoJoin?.channels || [];

    for (const target of [...groups, ...channels]) {
        try {
            if (typeof target !== 'string' || !target.trim()) continue;

            if (target.includes('https://chat.whatsapp.com/')) {
                const code = target.split('/').filter(Boolean).pop();
                if (code && typeof mickeySock.groupAcceptInvite === 'function') {
                    await mickeySock.groupAcceptInvite(code);
                    UI.success(`Joined group: ${code}`);
                }
            } else if (target.endsWith('@g.us')) {
                if (typeof mickeySock.groupJoin === 'function') {
                    await mickeySock.groupJoin(target);
                    UI.success(`Joined group: ${target}`);
                }
            } else if (target.endsWith('@newsletter')) {
                if (typeof mickeySock.newsletterFollow === 'function') {
                    await mickeySock.newsletterFollow(target);
                    UI.success(`Followed newsletter: ${target}`);
                }
            }
        } catch (error) {
            UI.warning(`AutoJoin failed: ${target} - ${error.message}`);
        }
    }
}

module.exports = {
    handleConnection,
    autoJoinTargets,
    sendRichConnectionCard,
    sendFallbackConnection
};