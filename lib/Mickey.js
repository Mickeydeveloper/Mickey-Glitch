const settings = require('../settings');
const axios = require('axios');

// Jaribu kupakia AIRich kutoka toxic-baileys (au maktaba nyingine inayooa)
let AIRich, richSupported;
try {
    const baileys = require('toxic-baileys');
    AIRich = baileys.AIRich;
    richSupported = baileys.richSupported;
} catch (err) {
    // Kama toxic-baileys haipo, jaribu zahan-baileys
    try {
        const baileys = require('zahan-baileys');
        AIRich = baileys.MB?.AIRich;
        richSupported = () => true; // zahan inaunga mkono
    } catch (err2) {
        console.log('[CONNECTION] AIRich library not found. Rich cards disabled.');
    }
}

const CONFIG = {
    BANNER: 'https://github.com/Mickeymozy/Mickey-Vip/blob/main/Privacy/connection.jpg?raw=true',
    FOOTER: '𝐌𝐈𝐂𝐊𝐄𝐘 𝐆𝐋𝐈𝐓𝐂𝐇 𝐓𝐄𝐂𝐇𝐍𝐎𝐋𝐎𝐆𝐘',
    NEWSLETTER_JID: '120363398106360290@newsletter',
    NEWSLETTER_NAME: '🅼🅸🅲🅺🅴🆈',
    SERVER_MESSAGE_ID: 143
};

// ────────────────────────────────────────────────
// HELPERS
// ────────────────────────────────────────────────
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
    const remaining = seconds % 60;
    return `${days}d ${hours}h ${minutes}m ${remaining}s`;
}

function getConnectionText(botName, currentTime, uptime) {
    return `
_🟢 ${botName.toUpperCase()} - ONLINE_

_✅ WhatsApp imeunganishwa_
_⚡ Mifumo iko tayari_
_🕒 ${currentTime}_
_⏱️ Uptime: ${uptime}_

_${CONFIG.FOOTER}_
`.trim();
}

// ────────────────────────────────────────────────
// RICH CARD (AIRich)
// ────────────────────────────────────────────────
async function sendRichConnectionCard(sock, chatId, textBody) {
    const botName = settings.botName || settings.botname || 'Mickey Glitch';
    const now = new Date().toLocaleString('en-GB', {
        timeZone: 'Africa/Dar_es_Salaam',
        dateStyle: 'full',
        timeStyle: 'medium'
    });
    const uptime = formatUptime(Date.now() - (global.botStartTime || Date.now()));

    // Kagua kama maktaba inaunga mkono AIRich
    if (!AIRich || (richSupported && !richSupported())) {
        throw new Error('AIRich not supported');
    }

    const rich = new AIRich(sock)
        .setTitle(`🟢 ${botName} - ONLINE`)
        .setFooter(CONFIG.FOOTER)
        .addImage(CONFIG.BANNER, { variant: 'header', fit: 'cover' })
        .addText('*WhatsApp Connection*')
        .addTable([
            ['Kipengele', 'Thamani'],
            ['Hali', '✅ Imeunganishwa'],
            ['Jukwaa', 'WhatsApp'],
            ['Injini', 'Baileys Socket'],
            ['Muda', now],
            ['Uptime', uptime]
        ])
        .addText('*System Status*')
        .addCode('text', textBody)
        .addSuggest(['⦂ Menu', '📡 Ping', '👑 Owner']);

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

// ────────────────────────────────────────────────
// FALLBACK (A2UI / Text)
// ────────────────────────────────────────────────
async function sendFallbackConnection(sock, chatId, textBody) {
    try {
        // Jaribu A2UI ikiwa ipo
        const { A2UI, sendA2UIWidget } = require('./a2ui');
        if (A2UI && sendA2UIWidget) {
            const botName = settings.botName || settings.botname || 'Mickey Glitch';
            const a2ui = new A2UI();
            a2ui.root([
                a2ui.text(`${botName} - Online`, { variant: 'h1' }),
                a2ui.image(CONFIG.BANNER, { variant: 'header', fit: 'cover' }),
                a2ui.column([
                    a2ui.text('WhatsApp Connection', { variant: 'h2' }),
                    a2ui.text('Status: Connected\nPlatform: WhatsApp\nEngine: Baileys Socket')
                ]),
                a2ui.column([
                    a2ui.text('System Status', { variant: 'h2' }),
                    a2ui.text(textBody)
                ])
            ]);
            return sendA2UIWidget(sock, chatId, {
                a2ui,
                bodyText: textBody,
                footer: CONFIG.FOOTER,
                buttons: [
                    { name: 'quick_reply', params: { display_text: '⦂ Menu', id: '.menu' } },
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
        // A2UI haipo, endelea na text
    }

    // Mwisho: Tuma maandishi safi
    return sock.sendMessage(chatId, { text: textBody });
}

// ────────────────────────────────────────────────
// MAIN HANDLER
// ────────────────────────────────────────────────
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
    const caption = getConnectionText(botName, currentTime, uptime);

    // Jaribu AIRich kwanza
    try {
        await sendRichConnectionCard(mickeySock, recipient, caption);
        global.connectionNoticeSentAt = Date.now();
        UI.success(`Rich connection card sent to: ${recipient}`);
    } catch (richError) {
        // AIRich imefeli, tumia fallback (A2UI au text)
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

// ────────────────────────────────────────────────
// AUTO JOIN
// ────────────────────────────────────────────────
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