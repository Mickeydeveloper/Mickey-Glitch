
const settings = require('../settings');
const axios = require('axios');

async function getBaileys() {
    return import('@mickeyteam/baileys');
}

const CONFIG = {
    BANNER: 'https://github.com/Mickeymozy/Mickey-Vip/blob/main/Privacy/connection.jpg?raw=true',
    FOOTER: '𝐌𝐈𝐂𝐊𝐄𝐘 𝐆𝐋𝐈𝐓𝐂𝐇 𝐓𝐄𝐂𝐇𝐍𝐎𝐋𝐎𝐆𝐘',
    NEWSLETTER_JID: '120363398106360290@newsletter',
    NEWSLETTER_NAME: '🅼🅸🅲🅺🅴🆈',
    SERVER_MESSAGE_ID: 143
};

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

function getConnectionText(botName, currentTime, uptime) {
    return `
╭━━━〔 🚀 *${botName.toUpperCase()}* 〕━━━╮
┃
┃  🟢 *SYSTEM STATUS: ONLINE*
┃  ⚡ *Connection:* Successfully Connected
┃  🤖 *Platform:* WhatsApp
┃  🔋 *Engine:* Baileys Socket
┃  🕒 *Time:* ${currentTime}
┃  ⏱️ *Uptime:* ${uptime}
┃
┃  ✨ *SYSTEM INFORMATION*
┃  ├─ Status: Fully Operational
┃  ├─ Security: Active
┃  ├─ Commands: Ready
┃  └─ Auto-Reconnect: Enabled
┃
╰━━━━━━━━━━━━━━━━━━━━━━╯

> Your bot is now connected and ready to serve.

🔥 *${CONFIG.FOOTER}*
`.trim();
}

function formatUptime(ms) {
    const seconds = Math.floor(ms / 1000);
    const days = Math.floor(seconds / 86400);
    const hours = Math.floor((seconds % 86400) / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    const remaining = seconds % 60;

    return `${days}d ${hours}h ${minutes}m ${remaining}s`;
}

async function sendConnectionButtonV2(sock, chatId, textBody) {
    const baileys = await getBaileys();

    const generateWAMessageFromContent =
        baileys.generateWAMessageFromContent;

    if (typeof generateWAMessageFromContent !== 'function') {
        throw new Error('MessageBuilder is unavailable.');
    }

    const thumbnailBuffer = await fetchThumbnail();

    const contextInfo = {
        forwardingScore: 999,
        isForwarded: true,
        forwardedNewsletterMessageInfo: {
            newsletterJid: CONFIG.NEWSLETTER_JID,
            newsletterName: CONFIG.NEWSLETTER_NAME,
            serverMessageId: CONFIG.SERVER_MESSAGE_ID
        }
    };

    const buttons = [
        {
            buttonId: 'connection_status',
            buttonText: { displayText: '⚡ SYSTEM ONLINE' },
            type: 1
        }
    ];

    const messageContent = {
        buttonsMessage: {
            contentText: textBody,
            footerText: CONFIG.FOOTER,
            headerType: thumbnailBuffer ? 4 : 1,
            contextInfo,
            buttons,
            ...(thumbnailBuffer ? {
                imageMessage: {
                    jpegThumbnail: thumbnailBuffer
                }
            } : {})
        }
    };

    const message = generateWAMessageFromContent(
        chatId,
        messageContent,
        {
            userJid: sock.user?.id || chatId
        }
    );

    await sock.relayMessage(chatId, message.message, {
        messageId: message.key.id,
        additionalNodes: [
            {
                tag: 'biz',
                attrs: {},
                content: [
                    {
                        tag: 'interactive',
                        attrs: {
                            type: 'native_flow',
                            v: '1'
                        },
                        content: [
                            {
                                tag: 'native_flow',
                                attrs: {
                                    v: '9',
                                    name: 'mixed'
                                }
                            }
                        ]
                    }
                ]
            }
        ]
    });

    return message;
}

async function handleConnection(mickeySock, UI) {
    global.botStartTime = Date.now();

    const botJid = mickeySock.user?.id?.split(':')[0]
        .split('@')[0];

    if (!botJid) {
        UI.warning('Bot JID unavailable. Connection notification skipped.');
        await autoJoinTargets(mickeySock, UI);
        return;
    }

    const recipient = `${botJid}@s.whatsapp.net`;

    const botName =
        settings.botName ||
        settings.botname ||
        'Mickey Glitch Bot';

    const currentTime = new Date().toLocaleString(
        'en-GB',
        {
            timeZone: 'Africa/Dar_es_Salaam',
            dateStyle: 'full',
            timeStyle: 'medium'
        }
    );

    const uptime = formatUptime(
        Date.now() - global.botStartTime
    );

    const caption = getConnectionText(
        botName,
        currentTime,
        uptime
    );

    try {
        await sendConnectionButtonV2(
            mickeySock,
            recipient,
            caption
        );

        UI.success(`Premium connection notification sent to bot number: ${recipient}`);

    } catch (error) {
        console.error('[MESSAGE BUILDER ERROR]', error);

        try {
            await mickeySock.sendMessage(recipient, {
                text: caption,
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

            UI.success('Connection notification sent using fallback.');

        } catch (fallbackError) {
            console.error('[CONNECTION FALLBACK]', fallbackError);
            UI.warning('Connection notification failed.');
        }
    }

    await autoJoinTargets(mickeySock, UI);
}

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
    sendConnectionButtonV2
};
