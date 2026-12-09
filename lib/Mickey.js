const settings = require('../settings');
const axios = require('axios');
const { prepareWAMessageMedia } = require('@whiskeysockets/baileys');

const CONFIG = {
    BANNER: 'https://github.com/Mickeymozy/Mickey-Vip/blob/main/Privacy/connection.jpg?raw=true',
    FOOTER: '𝐌𝐈𝐂𝐊𝐄𝐘 𝐆𝐋𝐈𝐓𝐂𝐇',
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
                .resize(800, 400, { fit: 'cover' }) // Ukubwa unaofaa kwa header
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
 * ⚡ Native Interactive Card Function
 */
async function sendNativeCard(sock, chatId, textBody, imageBuffer) {
    const botName = settings.botName || settings.botname || 'Mickey Glitch';
    const uptime = formatUptime(Date.now() - (global.botStartTime || Date.now()));

    // 1. Tengeneza Buttons
    const buttons = [
        {
            name: "quick_reply",
            buttonParamsJson: JSON.stringify({ display_text: "📋 Menu", id: ".menu" })
        },
        {
            name: "quick_reply",
            buttonParamsJson: JSON.stringify({ display_text: "📡 Ping", id: ".ping" })
        },
        {
            name: "quick_reply",
            buttonParamsJson: JSON.stringify({ display_text: "👑 Owner", id: ".owner" })
        }
    ];

    // 2. Andaa Muundo wa Interactive Message
    let messageContent = {
        interactiveMessage: {
            header: {
                title: `🟢 ${botName}`,
                subtitle: `✅ Online • ⚡ Ready`,
                hasMediaAttachment: false
            },
            body: {
                text: `⏱ *Uptime:* ${uptime}\n\n_${CONFIG.FOOTER}_`
            },
            nativeFlowMessage: {
                buttons: buttons,
                messageVersion: 1
            }
        }
    };

    // 3. Kama picha ipo, iunganishe kama header
    if (imageBuffer) {
        try {
            const media = await prepareWAMessageMedia(
                { image: imageBuffer }, 
                { upload: sock.waUploadToServer }
            );
            messageContent.interactiveMessage.header.hasMediaAttachment = true;
            messageContent.interactiveMessage.header.imageMessage = media.imageMessage;
        } catch (e) {
            console.error('[CONNECTION] Failed to prepare image header:', e.message);
        }
    }

    // 4. Tuma ujumbe
    return sock.relayMessage(chatId, messageContent, {
        messageId: await sock.generateMessageTag(),
        additionalNodes: [
            {
                tag: 'biz',
                attrs: {},
                content: [
                    {
                        tag: 'interactive',
                        attrs: { type: 'native_flow', v: '1' },
                        content: [
                            {
                                tag: 'native_flow',
                                attrs: { v: '9', name: 'mixed' }
                            }
                        ]
                    }
                ]
            }
        ],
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
    
    // Text mafupi (fallback)
    const shortText = `🟢 *${botName}*\n\n✅ Online • ⚡ Ready\n⏱ ${uptime}\n\n_${CONFIG.FOOTER}_`;

    try {
        // Pakua picha kwanza
        const thumbnailBuffer = await fetchThumbnail();
        
        // Tuma kadi ya Native (Picha Juu, Maneno Mafupi)
        await sendNativeCard(mickeySock, recipient, shortText, thumbnailBuffer);
        
        global.connectionNoticeSentAt = Date.now();
        UI.success(`Connection notice sent to: ${recipient}`);
    } catch (error) {
        console.error('[CONNECTION ERROR]', error);
        UI.warning('Native card failed. Sending text fallback...');
        
        // Fallback ya mwisho (Text safi)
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
    autoJoinTargets
};