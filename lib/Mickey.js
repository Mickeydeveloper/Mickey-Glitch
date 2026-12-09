const settings = require('../settings');
const axios = require('axios');
const { AIRich } = require('../lib/messageBuilder'); // Kutumia mfumo wako wa AIRich

const CONFIG = {
    // Nimetumia picha hii kutoka kwenye mfano wako
    BANNER: 'https://raw.githubusercontent.com/Mickeymozy/Mickey-Vip/main/Privacy/connection.jpg',
    FOOTER: '𝐌𝐈𝐂𝐊𝐄𝐘 𝐆𝐋𝐈𝐓𝐂𝐇',
    NEWSLETTER_JID: '120363398106360290@newsletter',
    NEWSLETTER_NAME: '🅼🅸🅲🅺🅴🆈',
    SERVER_MESSAGE_ID: 143
};

// ────────────────────────────────────────────────
// HELPERS
// ────────────────────────────────────────────────
function formatUptime(ms) {
    const seconds = Math.floor(ms / 1000);
    const days = Math.floor(seconds / 86400);
    const hours = Math.floor((seconds % 86400) / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    if (days > 0) return `${days}d ${hours}h`;
    if (hours > 0) return `${hours}h ${minutes}m`;
    return `${minutes}m ${seconds % 60}s`;
}

// ────────────────────────────────────────────────
// RICH CARD FUNCTION (Inatumia AIRich kama owner.js)
// ────────────────────────────────────────────────
async function sendConnectionRichCard(sock, chatId, msg) {
    const botName = settings.botName || settings.botname || 'Mickey Glitch';
    const uptime = formatUptime(Date.now() - (global.botStartTime || Date.now()));

    // Tengeneza kadi kwa kutumia mfumo wa AIRich
    const connectionRich = new AIRich(sock)
        .setTitle('🟢 𝙲𝚘𝚗𝚗𝚎𝚌𝚝𝚒𝚘𝚗 𝚂𝚞𝚌𝚌𝚎𝚜𝚜')
        .setSubtitle(`${botName} is now active`)
        .addFOAText(`# WhatsApp Bot Online`)
        // Hapa ndipo picha inapowekwa (tumia addPost kama ilivyo kwenye mfano)
        .addPost([
            {
                profile: CONFIG.BANNER, // Picha kubwa
                username: 'System',
                title: 'Connection Complete',
                subtitle: `Uptime: ${uptime}`,
                caption: 'The bot has successfully connected to the WhatsApp server and is ready to receive commands.',
                verified: true,
                thumbnail: CONFIG.BANNER,
                source: 'SYSTEM',
                footer: CONFIG.FOOTER,
                deeplink: 'https://wa.me',
                icon: CONFIG.BANNER
            }
        ])
        // Maelezo mafupi
        .addText(`Status: ✅ Online\nEngine: ⚡ Baileys\nUptime: ⏱ ${uptime}`)
        // Vitufe vya chini
        .addFooterAction([
            { text: '📋 Menu', type: 'QUICK_REPLY', id: '.menu' },
            { text: '📡 Ping', type: 'QUICK_REPLY', id: '.ping' }
        ]);

    // Tuma kadi
    await connectionRich.send(chatId, { 
        quoted: msg,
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
// MAIN HANDLER
// ────────────────────────────────────────────────
async function handleConnection(mickeySock, UI) {
    if (!global.botStartTime) global.botStartTime = Date.now();

    // Zuia kutuma mara kwa mara (dakika 1)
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
    const uptime = formatUptime(Date.now() - global.botStartTime);
    
    // Text fallback (kama rich itafeli)
    const shortText = `🟢 *${botName}*\n\nConnection complete!\n✅ Online • ⚡ Ready\n⏱ ${uptime}\n\n_${CONFIG.FOOTER}_`;

    try {
        // Tuma kadi ya AIRich
        await sendConnectionRichCard(mickeySock, recipient, null);
        
        global.connectionNoticeSentAt = Date.now();
        UI.success(`Connection card sent to: ${recipient}`);
    } catch (error) {
        console.error('[CONNECTION ERROR]', error.message);
        UI.warning('Rich card failed. Sending text fallback...');
        
        // Fallback ya mwisho
        try {
            await mickeySock.sendMessage(recipient, { text: shortText });
            global.connectionNoticeSentAt = Date.now();
            UI.success(`Text fallback sent to: ${recipient}`);
        } catch (err) {
            UI.error('Failed to send any connection notice.');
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
    sendConnectionRichCard
};