const fs = require('fs/promises');
const path = require('path');
const isOwnerOrSudo = require('../lib/isOwner');

const CONFIG_FILE = path.join(__dirname, '../data/autoStatus.json');
const DEFAULT_CONFIG = Object.freeze({
    enabled: true,
    viewEnabled: true,
    likeEnabled: true,
    forwardEnabled: true,
    forwardNumber: ''
});

const GREEN_HEART = '💚';

let configCache = null;
const processedStatusIds = new Set();
let lastStatusConfigReload = 0;

async function loadConfig(force = false) {
    const now = Date.now();
    if (configCache && !force && now - lastStatusConfigReload < 2000) return configCache;
    lastStatusConfigReload = now;
    try {
        const data = await fs.readFile(CONFIG_FILE, 'utf8');
        configCache = { ...DEFAULT_CONFIG, ...JSON.parse(data) };
    } catch (err) {
        configCache = { ...DEFAULT_CONFIG };
        await saveConfig(configCache);
    }
    return configCache;
}

async function saveConfig(updates) {
    configCache = { ...configCache, ...updates };
    try {
        await fs.mkdir(path.dirname(CONFIG_FILE), { recursive: true });
        await fs.writeFile(CONFIG_FILE, JSON.stringify(configCache, null, 2), 'utf8');
    } catch (err) {
        console.error('[AutoStatus] Save failed:', err.message);
    }
}

function getStatusEmoji() {
    return GREEN_HEART;
}

function getStatusType(mimetype) {
    if (!mimetype) return '📝 TEXT';
    if (mimetype.startsWith('image/')) return '🖼️ IMAGE';
    if (mimetype.startsWith('video/')) return '🎥 VIDEO';
    if (mimetype.startsWith('audio/')) return '🎵 AUDIO';
    return '📄 DOC';
}

function formatFileSize(bytes) {
    if (!bytes) return '0 B';
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1048576) return (bytes / 1024).toFixed(1) + ' KB';
    return (bytes / 1048576).toFixed(1) + ' MB';
}

function normalizeStatusKey(fullMessage) {
    const key = fullMessage?.key;
    if (!key?.id || key.remoteJid !== 'status@broadcast') return null;

    const senderMeta = fullMessage?.message?.senderKeyDistributionMessage
        || fullMessage?.message?.messageContextInfo
        || fullMessage?.message?.extendedTextMessage?.contextInfo
        || fullMessage?.message?.imageMessage?.contextInfo
        || fullMessage?.message?.videoMessage?.contextInfo
        || fullMessage?.message?.audioMessage?.contextInfo
        || {};

    const participant = key.participant
        || key.participantAlt
        || key.senderPn
        || key.remoteJidAlt
        || fullMessage?.participant
        || fullMessage?.participantAlt
        || fullMessage?.key?.participantAlt
        || fullMessage?.message?.protocolMessage?.key?.participant
        || fullMessage?.message?.extendedTextMessage?.contextInfo?.participant
        || fullMessage?.message?.imageMessage?.contextInfo?.participant
        || fullMessage?.message?.videoMessage?.contextInfo?.participant
        || fullMessage?.message?.audioMessage?.contextInfo?.participant
        || senderMeta.participant
        || senderMeta.senderJid
        || senderMeta.remoteJid
        || null;

    return {
        remoteJid: 'status@broadcast',
        id: key.id,
        participant,
        fromMe: Boolean(key.fromMe)
    };
}

async function retryAction(action, attempts = 3) {
    let lastError = null;
    for (let attempt = 1; attempt <= attempts; attempt++) {
        try {
            return await action();
        } catch (err) {
            lastError = err;
            if (attempt < attempts) await new Promise(resolve => setTimeout(resolve, 300 * attempt));
        }
    }
    throw lastError;
}

async function autoView(sock, statusKey) {
    if (!statusKey?.id) return false;

    const candidateKeys = [statusKey];

    if (statusKey.participant) {
        candidateKeys.push(
            { ...statusKey, participant: statusKey.participant },
            { ...statusKey, remoteJid: statusKey.participant, participant: statusKey.participant }
        );
    }

    try {
        if (typeof sock.readMessages !== 'function') {
            throw new Error('sock.readMessages is unavailable');
        }
        await retryAction(async () => {
            let lastError;
            for (const key of candidateKeys) {
                try {
                    await sock.readMessages([key]);
                    return true;
                } catch (err) {
                    lastError = err;
                }
            }
            throw lastError || new Error('readMessages failed for all status key variants');
        });
        console.log(`[AutoStatus] Viewed ${statusKey.id.slice(-8)} ${statusKey.participant || ''}`);
        return true;
    } catch (err) {
        console.error('[AutoView] Failed:', err?.message || err);
        return false;
    }
}

async function autoLike(sock, statusKey) {
    if (!statusKey?.id) return false;

    const participantCandidates = [...new Set([
        statusKey.participant,
        statusKey.remoteJidAlt,
        statusKey.senderPn
    ].filter(value => typeof value === 'string' && (value.endsWith('@s.whatsapp.net') || value.endsWith('@lid'))))]

    if (!participantCandidates.length) {
        console.warn('[AutoLike] Skipped: status participant missing');
        return false;
    }

    try {
        await retryAction(async () => {
            let lastError;
            for (const participant of participantCandidates) {
                try {
                    await sock.sendMessage('status@broadcast', {
                        react: { text: GREEN_HEART, key: statusKey }
                    }, { statusJidList: [participant] });
                    return true;
                } catch (err) {
                    lastError = err;
                }
            }
            throw lastError || new Error('Reaction failed for all participant variants');
        });
        console.log(`[AutoStatus] Liked ${statusKey.id.slice(-8)} ${statusKey.participant}`);
        return true;
    } catch (err) {
        console.error('[AutoLike] Failed:', err?.message || err);
        return false;
    }
}

async function forwardStatusToBot(sock, statusKey, fullMessage, botNumber) {
    if (!statusKey?.id) return null;
    
    try {
        const cfg = await loadConfig();
        const targetNumber = botNumber || cfg.forwardNumber;
        if (!targetNumber) return null;

        const senderJid = statusKey.participant;
        const senderName = senderJid.split('@')[0];
        const message = fullMessage.message;
        if (!message) return null;

        // Extract metadata
        let mimetype = null;
        let caption = '';
        if (message.imageMessage) { mimetype = message.imageMessage.mimetype; caption = message.imageMessage.caption; }
        else if (message.videoMessage) { mimetype = message.videoMessage.mimetype; caption = message.videoMessage.caption; }
        else if (message.audioMessage) { mimetype = message.audioMessage.mimetype; }
        else if (message.documentMessage) { mimetype = message.documentMessage.mimetype; caption = message.documentMessage.caption; }
        else if (message.conversation) { caption = message.conversation; }

        const statusType = getStatusType(mimetype);
        const shortId = statusKey.id.slice(-6);

        const headerText = `✨ *STATUS UPDATE*\n👤 @${senderName}\n📁 ${statusType} (${shortId})\n💬 ${caption || 'No caption'}\n───`;

        // Method 1: Try Native Forward (Fastest & saves data)
        if (sock.copyNForward && (message.imageMessage || message.videoMessage || message.audioMessage || message.documentMessage)) {
            try {
                await sock.sendMessage(targetNumber, { text: headerText, mentions: [senderJid] });
                await sock.copyNForward(targetNumber, fullMessage, false);
                return true;
            } catch (fwdErr) {
                console.log('[AutoForward] Native forward failed, falling back to download...');
            }
        }

        // Method 2: Fallback to manual download if native forward fails or it's text
        if (message.conversation) {
            await sock.sendMessage(targetNumber, { text: headerText, mentions: [senderJid] });
            return true;
        }

        const mediaBuffer = await sock.downloadMediaMessage(fullMessage);
        if (!mediaBuffer) return null;

        const mediaSize = formatFileSize(mediaBuffer.length);
        const forwardCaption = `${headerText}\n📊 Size: ${mediaSize}`;

        const msgOptions = { caption: forwardCaption, mentions: [senderJid] };
        if (message.imageMessage) msgOptions.image = mediaBuffer;
        else if (message.videoMessage) msgOptions.video = mediaBuffer;
        else if (message.audioMessage) { msgOptions.audio = mediaBuffer; msgOptions.mimetype = mimetype; delete msgOptions.caption; }
        else if (message.documentMessage) { 
            msgOptions.document = mediaBuffer; 
            msgOptions.mimetype = mimetype; 
            msgOptions.fileName = `status_${senderName}.${mimetype.split('/')[1]}`; 
        }

        await sock.sendMessage(targetNumber, msgOptions);
        if (message.audioMessage) {
            await sock.sendMessage(targetNumber, { text: `👆 Audio from @${senderName}`, mentions: [senderJid] });
        }
        return true;

    } catch (err) {
        console.error('[AutoForward] Failed:', err.message);
        return null;
    }
}

async function handleStatusUpdate(sock, ev, botNumber) {
    const cfg = await loadConfig(true);
    if (!cfg.enabled) {
        console.log('[AutoStatus] Disabled');
        return;
    }

    if (!cfg.forwardNumber && botNumber) {
        await saveConfig({ forwardNumber: botNumber });
        cfg.forwardNumber = botNumber;
    }

    const liveMessages = Array.isArray(ev?.messages)
        ? ev.messages
        : ev?.message
            ? [ev.message]
            : [];

    for (const liveMessage of liveMessages) {
        if (liveMessage?.key?.remoteJid !== 'status@broadcast') continue;

        const statusKey = normalizeStatusKey(liveMessage);
        if (!statusKey?.id) continue;
        if (processedStatusIds.has(statusKey.id)) continue;

        console.log(`[AutoStatus] Processing ${statusKey.id.slice(-8)} participant=${statusKey.participant || 'missing'}`);
        await processStatusMessage(sock, statusKey, liveMessage, botNumber, cfg);
    }
}

async function processStatusMessage(sock, statusKey, fullMessage, botNumber, cfg) {
    console.log(`[AutoStatus] Action set: view=${cfg.viewEnabled} like=${cfg.likeEnabled} forward=${cfg.forwardEnabled} readMessages=${typeof sock.readMessages} sendMessage=${typeof sock.sendMessage}`);
    const ownJids = new Set([
        sock?.user?.id,
        sock?.user?.lid,
        sock?.user?.id?.split(':')?.[0]
    ].filter(Boolean));

    if (statusKey.participant && ownJids.has(statusKey.participant)) return;

    processedStatusIds.add(statusKey.id);

    if (processedStatusIds.size > 1000) {
        const arr = Array.from(processedStatusIds);
        processedStatusIds.clear();
        arr.slice(-500).forEach(id => processedStatusIds.add(id));
    }

    const promises = [];
    if (cfg.viewEnabled) promises.push(autoView(sock, statusKey));
    if (cfg.likeEnabled) promises.push(autoLike(sock, statusKey));
    if (cfg.forwardEnabled && fullMessage) promises.push(forwardStatusToBot(sock, statusKey, fullMessage, botNumber));

    if (promises.length > 0) await Promise.allSettled(promises);
}

async function probeAutoStatus(sock) {
    const cfg = await loadConfig(true);
    console.log(`[AutoStatus] READY enabled=${cfg.enabled} view=${cfg.viewEnabled} like=${cfg.likeEnabled} forward=${cfg.forwardEnabled} readMessages=${typeof sock?.readMessages} sendMessage=${typeof sock?.sendMessage}`);
    return cfg;
}

async function autoStatusCommand(sock, chatId, msg, args = [], botNumber = null) {
    try {
        const sender = msg.key.participant || msg.key.remoteJid;
        const isAllowed = msg.key.fromMe || (await isOwnerOrSudo(sender, sock, chatId));
        if (!isAllowed) return;

        const sub = (args[0] || '').toLowerCase();
        const option = (args[1] || '').toLowerCase();

        if (sub === 'on' || sub === 'always' || sub === 'alwayson') {
            processedStatusIds.clear();
            await saveConfig({
                enabled: true,
                viewEnabled: true,
                likeEnabled: true,
                forwardEnabled: true,
                ...(botNumber && !(await loadConfig()).forwardNumber ? { forwardNumber: botNumber } : {})
            });
            return sock.sendMessage(chatId, { text: '✅ *Auto Status:* ALWAYS ON\n\nView + Like + Forward zimewezeshwa.' });
        }

        if (sub === 'off') {
            await saveConfig({ enabled: false, viewEnabled: false, likeEnabled: false, forwardEnabled: false });
            return sock.sendMessage(chatId, { text: '❌ *Auto Status:* OFF' });
        }

        if (['view', 'like', 'forward'].includes(sub)) {
            if (option === 'on' || option === 'off') {
                const state = option === 'on';
                const updates = {};
                updates[`${sub}Enabled`] = state;
                await saveConfig(updates);

                const nCfg = await loadConfig();
                const shouldEnable = nCfg.viewEnabled || nCfg.likeEnabled || nCfg.forwardEnabled;
                if (nCfg.enabled !== shouldEnable) await saveConfig({ enabled: shouldEnable });

                return sock.sendMessage(chatId, { text: `✨ *Auto ${sub.toUpperCase()}:* ${state ? 'ON' : 'OFF'}` });
            }
        }

        if (sub === 'setnumber' && option) {
            const newBotNumber = option.includes('@') ? option : `${option}@s.whatsapp.net`;
            await saveConfig({ forwardNumber: newBotNumber });
            return sock.sendMessage(chatId, { text: `✅ *Forward Number Set:* ${option}` });
        }

        // Show simplified status text
        const cfg = await loadConfig();
        const target = cfg.forwardNumber || botNumber || 'Not Set';
        
        let statusText = `📊 *AUTO STATUS*\n`;
        statusText += `• Status: ${cfg.enabled ? '🟢 ON' : '🔴 OFF'}\n`;
        statusText += `• View: ${cfg.viewEnabled ? '✅' : '❌'}\n`;
        statusText += `• Like: ${cfg.likeEnabled ? `✅ ${GREEN_HEART}` : '❌'}\n`;
        statusText += `• Forward: ${cfg.forwardEnabled ? '✅' : '❌'}\n`;
        statusText += `• Target: ${target.split('@')[0]}\n\n`;
        statusText += `💡 *Commands:*\n`;
        statusText += `⚡ _.autostatus on | off_ (on = always on)\n`;
        statusText += `⚙️ _.autostatus [view/like/forward] on/off_\n`;
        statusText += `📱 _.autostatus setnumber [number]_`;

        return sock.sendMessage(chatId, { text: statusText });

    } catch (err) {
        console.error('[AutoStatus] Command error', err.message);
        return sock.sendMessage(chatId, { text: `❌ *Error:* ${err.message}` });
    }
}

module.exports = {
    probeAutoStatus,
    autoStatusCommand,
    handleAutoStatus: handleStatusUpdate,
    autoLike,
    autoView,
    forwardStatusToBot
};
