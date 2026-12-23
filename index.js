/**
 * MICKEY GLITCH - A WhatsApp Bot
 * CUSTOM PAIRING - Uses Custom 8-digit code (MICKDADY)
 * MODERNISED CONSOLE UI & GITHUB IMAGE CONNECTION
 */

require("dotenv").config();
require("./settings");
const { assertValidBotName } = require('./lib/botGuard');
assertValidBotName();

const fs = require('fs');
const path = require('path');
const chalk = require('chalk');
const pino = require("pino");
const readline = require("readline");
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));

const { handleMessages, handleGroupParticipantUpdate, handleStatusUpdate } = require("./main");
const { handleAnticall } = require("./commands/anticall");
const { getButtonId, isButtonResponse, autoDetectButtonCommand, isCommandId } = require("./lib/buttonLoader");
const store = require("./lib/lightweight_store");
const settings = require("./settings");
const MickeyHelper = require("./lib/Mickey");

// Jaribu kupakia module ya Telegram (Telegram bot)
let startTelegramBot = null;
try {
    const telegramModule = require("./glitch/telegram-bot");
    startTelegramBot = telegramModule.startTelegramBot;
} catch (err) {
    // Puuza ikiwa haipo (silent fail)
}

// ────────────────────────────────────────────────
// LOGGER - SILENT FOR CLEAN CONSOLE
// ────────────────────────────────────────────────
const pinoLogger = pino({ level: process.env.BAILEYS_LOG_LEVEL || 'error' });
const originalConsoleLog = console.log.bind(console);
const sensitiveSessionLogPattern = /closing (?:open )?session|sessionentry\s*\{/i;

const isSensitiveSessionDiagnostic = (args) => args.some(value =>
    (typeof value === 'string' && sensitiveSessionLogPattern.test(value)) ||
    (value && typeof value === 'object' &&
        value.registrationId !== undefined &&
        value.currentRatchet &&
        value._chains)
);

for (const method of ['info', 'warn', 'error', 'debug', 'dir']) {
    const original = console[method].bind(console);
    console[method] = (...args) => {
        if (isSensitiveSessionDiagnostic(args)) return;
        original(...args);
    };
}

const consoleTimestamp = () => chalk.hex('#6E7681')(
    new Intl.DateTimeFormat('en-GB', {
        hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false
    }).format(new Date())
);

console.log = (...args) => {
    if (isSensitiveSessionDiagnostic(args)) return;
    originalConsoleLog(chalk.hex('#00D4FF')('  ●'), consoleTimestamp(), ...args);
};

// --- Global Settings ---
const _botName = settings.botName || settings.botname || "𝙼𝚒𝚌𝚔𝚎𝚢 𝙶𝚕𝚒𝚝𝚌𝚑™";
global.botname = _botName;
global.botName = _botName;
global.themeemoji = '•';

// ────────────────────────────────────────────────
// PATHS & AUTO CLEANUP
// ────────────────────────────────────────────────
const AUTH_DIR = path.resolve(process.cwd(), 'auth_info');
const TEMP_DIR = path.resolve(process.cwd(), 'tmp');
const CACHE_DIR = path.resolve(process.cwd(), 'cache');
const MEDIA_DIR = path.resolve(process.cwd(), 'media');

function ensureDirectories() {
    [AUTH_DIR, TEMP_DIR, CACHE_DIR, MEDIA_DIR].forEach(dir => {
        if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    });
}

function autoClean() {
    try {
        let cleaned = 0;
        [TEMP_DIR, CACHE_DIR, MEDIA_DIR].forEach(dir => {
            if (fs.existsSync(dir)) {
                const files = fs.readdirSync(dir);
                files.forEach(file => {
                    const filePath = path.join(dir, file);
                    try {
                        const stats = fs.statSync(filePath);
                        if (Date.now() - stats.mtimeMs > 3600000) {
                            if (stats.isDirectory()) {
                                fs.rmSync(filePath, { recursive: true, force: true });
                            } else {
                                fs.unlinkSync(filePath);
                            }
                            cleaned++;
                        }
                    } catch (_) {}
                });
            }
        });
        if (cleaned > 0) {
            console.log(chalk.cyan(`▓▒░ [CLEANER] auto-purged ${cleaned} temporary cache files.`));
        }
    } catch (_) {}
}

// ────────────────────────────────────────────────
// READLINE FOR CONSOLE INPUT
// ────────────────────────────────────────────────
let rl = null;
let isPairing = false;
let pairingAttempts = 0;

function createReadline() {
    if (rl) {
        try { rl.close(); } catch (_) {}
        rl = null;
    }
    rl = readline.createInterface({
        input: process.stdin,
        output: process.stdout
    });
    return rl;
}

async function askPhoneNumber() {
    return new Promise((resolve) => {
        const readlineInterface = createReadline();

        console.log('\n' + chalk.cyan.bold('┌────────────────────────────────────────────────────────┐'));
        console.log(chalk.cyan.bold('│') + chalk.bgCyan.black.bold('              📱 WHATSAPP PAIRING INTERFACE             ') + chalk.cyan.bold('│'));
        console.log(chalk.cyan.bold('└────────────────────────────────────────────────────────┘'));
        console.log(chalk.dim('  Ingiza namba ya simu ya WhatsApp (Mfano: 255612130873)'));
        console.log('');

        readlineInterface.question(chalk.cyan.bold('  ⚡ Namba yako ➜ '), (answer) => {
            let num = answer.trim().replace(/[^0-9]/g, '');
            if (!num.startsWith("255")) {
                num = "255" + num;
            }
            UI.success(`Namba imethibitishwa: ${num}`);
            try { readlineInterface.close(); } catch (_) {}
            if (rl === readlineInterface) rl = null;
            resolve(num);
        });
    });
}

// Initialize store & periodic save
try {
    store.readFromFile();
} catch (_) {}

setInterval(() => {
    if (typeof store.writeToFile === 'function') {
        Promise.resolve(store.writeToFile()).catch(err => {
            console.error('[Store] Periodic persistence failed:', err?.stack || err);
        });
    }
}, settings.storeWriteInterval || 10000);

// Safisha temp/cache kila saa 1 ili RAM/disk isijae baada ya siku kadhaa
setInterval(() => {
    autoClean();
}, 60 * 60 * 1000);

// ────────────────────────────────────────────────
// ULTRA-MODERN UI COMPONENTS
// ────────────────────────────────────────────────
const UI = {
    success: (text) => console.log(chalk.bgGreenBright.black.bold(' SUCCESS ') + chalk.greenBright('  ✔ ') + chalk.white(text)),
    error: (text) => console.log(chalk.bgRedBright.black.bold(' ERROR ') + chalk.redBright('  ✖ ') + chalk.white(text)),
    warning: (text) => console.log(chalk.bgYellowBright.black.bold(' WARNING ') + chalk.yellowBright('  ▲ ') + chalk.white(text)),
    info: (text) => console.log(chalk.bgBlueBright.black.bold(' INFO ') + chalk.cyanBright('  ◆ ') + chalk.hex('#C9D1D9')(text)),
    divider: () => console.log(chalk.hex('#30363D')('  ─'.repeat(54))),
    banner: () => {
        console.clear();
        console.log(chalk.magentaBright.bold(`
  ███╗   ███╗██╗ ██████╗██╗  ██╗███████╗██╗   ██╗
  ████╗ ████║██║██╔════╝██║ ██╔╝██╔════╝╚██╗ ██╔╝
  ██╔████╔██║██║██║     █████╔╝ █████╗   ╚████╔╝ 
  ██║╚██╔╝██║██║██║     ██╔═██╗ ██╔══╝    ╚██╔╝  
  ██║ ╚═╝ ██║██║╚██████╗██║  ██╗███████╗   ██║   
  ╚═╝     ╚═╝╚═╝ ╚═════╝╚═╝  ╚═╝╚══════╝   ╚═╝   `));
        console.log(chalk.hex('#FF4FD8')('  GLITCH ') + chalk.hex('#00D4FF').bold('BOT CORE') + chalk.hex('#6E7681')('  •  SYSTEM v3.1  •  LIVE') + '\n');
    }
};

// ────────────────────────────────────────────────
// MAIN BOT FUNCTION & SOCKET CLEANUP
// ────────────────────────────────────────────────
let whatsappBot = null;
let isWhatsAppRunning = false;
let reconnectAttempts = 0;
let isStartingBot = false;
let startupCleanupDone = false;
let inboundUpdateCount = 0;
let ignoredUpsertCount = 0;
let lastInboundAt = 0;
let lastInboundType = 'none';
let reconnectTimer = null;
let credentialSavePromise = Promise.resolve();
let makeWASocket;
let useMultiFileAuthState;
let DisconnectReason;
let Browsers;

const processedMessageIds = new Map();
const MAX_PROCESSED_MESSAGE_IDS = 10000;
const PROCESSED_MESSAGE_TTL_MS = 6 * 60 * 60 * 1000;

async function loadBaileys() {
    if (makeWASocket) return;

    const baileys = await import('@mickeyteam/baileys');
    makeWASocket = baileys.default || baileys.makeWASocket;
    useMultiFileAuthState = baileys.useMultiFileAuthState;
    DisconnectReason = baileys.DisconnectReason;
    Browsers = baileys.Browsers;

    if (!makeWASocket || !useMultiFileAuthState || !DisconnectReason || !Browsers) {
        throw new Error('The installed @mickeyteam/baileys package is missing required exports.');
    }
}

function isDuplicateMessage(message) {
    const jid = message?.key?.remoteJid;
    const id = message?.key?.id;
    if (typeof jid !== 'string' || typeof id !== 'string' || !id) return false;

    const now = Date.now();
    if (processedMessageIds.has(id)) return true;

    if (processedMessageIds.size >= MAX_PROCESSED_MESSAGE_IDS) {
        for (const [messageKey, timestamp] of processedMessageIds) {
            if (now - timestamp > PROCESSED_MESSAGE_TTL_MS) processedMessageIds.delete(messageKey);
        }
        while (processedMessageIds.size >= MAX_PROCESSED_MESSAGE_IDS) {
            processedMessageIds.delete(processedMessageIds.keys().next().value);
        }
    }

    processedMessageIds.set(id, now);
    return false;
}

const handleCommand = async (sock, message) => {
    const content = message?.message;
    if (!content || typeof content !== 'object') return;

    for (const [type, field] of [
        ['conversation', 'conversation'],
        ['extendedTextMessage', 'text'],
        ['imageMessage', 'caption'],
        ['videoMessage', 'caption']
    ]) {
        const text = content[type]?.[field] ?? (type === 'conversation' ? content.conversation : undefined);
        if (typeof text !== 'string') continue;
        if (/^\s*[!/]/.test(text)) {
            const replacement = text.replace(/^(\s*)[!/]/, '$1.');
            if (type === 'conversation') content.conversation = replacement;
            else content[type][field] = replacement;
        }
    }

    await handleMessages(sock, { type: 'notify', messages: [message] }, true);
};

async function cleanupPreviousSocket() {
    if (!whatsappBot) return;
    const prevBot = whatsappBot;
    whatsappBot = null;

    try {
        if (prevBot.ev && typeof prevBot.ev.removeAllListeners === 'function') {
            prevBot.ev.removeAllListeners();
        }
    } catch (_) {}

    try {
        if (typeof prevBot.end === 'function') {
            await Promise.resolve(prevBot.end()).catch(() => {});
        } else if (prevBot.ws && typeof prevBot.ws.close === 'function') {
            prevBot.ws.close();
        }
    } catch (_) {}
}

function scheduleReconnect(delayMs, reasonText) {
    if (reconnectTimer) return;
    if (reasonText) console.log(reasonText);

    reconnectTimer = setTimeout(() => {
        reconnectTimer = null;
        void startBot();
    }, delayMs);
    reconnectTimer.unref?.();
}

const startBot = async () => {
    if (isStartingBot) return whatsappBot;
    isStartingBot = true;

    try {
        await loadBaileys();
        isWhatsAppRunning = false;
        await cleanupPreviousSocket();
        ensureDirectories();

        if (!startupCleanupDone) {
            autoClean();
            startupCleanupDone = true;
        }

        UI.banner();

        const { state, saveCreds } = await useMultiFileAuthState(AUTH_DIR);

        const hasSession = state.creds?.registered === true;
        console.log(chalk.bgHex('#161B22').hex('#7D5FFF').bold(' AUTH ') + chalk.hex('#7D5FFF')('  Security'), hasSession ? chalk.greenBright('Session Loaded ✓') : chalk.yellowBright('Waiting for authentication'));

        const sock = makeWASocket({
            logger: pinoLogger,
            printQRInTerminal: false,
            browser: Browsers.ubuntu('Chrome'),
            auth: state,
            markOnlineOnConnect: true,
            syncFullHistory: false,
            generateHighQualityLinkPreview: true,
            connectTimeoutMs: 60000,
            defaultQueryTimeoutMs: 60000,
            keepAliveIntervalMs: 30000,
            patchMessageBeforeSending: (message) => {
                const requiresPatch = !!(message.buttonsMessage || message.templateMessage || message.listMessage);
                if (requiresPatch) {
                    message = {
                        viewOnceMessage: {
                            message: {
                                messageContextInfo: {
                                    deviceListMetadataVersion: 2,
                                    deviceListMetadata: {},
                                },
                                ...message,
                            },
                        },
                    };
                }
                return message;
            }
        });

        whatsappBot = sock;
        const ev = sock.ev;

        ev.on("creds.update", () => {
            credentialSavePromise = credentialSavePromise
                .catch(() => {})
                .then(() => saveCreds())
                .catch(err => {
                    console.error('[Auth] Failed to persist updated credentials:', err?.stack || err);
                });
        });

        if (typeof store.bind === 'function') {
            try {
                store.bind(ev);
            } catch (e) {
                UI.warning(`Store bind skipped: ${e.message}`);
            }
        }

        // --- Message Handler with Decrypt Error Recovery ---
        ev.on("messages.upsert", async (chatUpdate) => {
            const messages = Array.isArray(chatUpdate?.messages) ? chatUpdate.messages : [];
            console.log(`[Message] Upsert received (type=${chatUpdate?.type || 'unknown'}, count=${messages.length})`);
            inboundUpdateCount += messages.length;
            if (messages.length) {
                lastInboundAt = Date.now();
                lastInboundType = chatUpdate?.type || 'unknown';
            }
            const upsertType = chatUpdate?.type;

            for (const message of messages) {
                const jid = message?.key?.remoteJid;
                const messageId = message?.key?.id || 'unknown';
                if (typeof jid !== 'string') continue;

                if (jid === 'status@broadcast') {
                    const botJid = sock.user?.id?.split(':')?.[0] || '';
                    const botNumber = botJid ? `${botJid}@s.whatsapp.net` : null;
                    await handleStatusUpdate(sock, { messages: [message] }, botNumber);
                    continue;
                }

                if (upsertType !== 'notify' && upsertType !== 'append') {
                    ignoredUpsertCount++;
                    continue;
                }

                if (!message?.message) continue;

                if (upsertType === 'append') {
                    const rawTimestamp = Number(message?.messageTimestamp);
                    const timestampSeconds = Number.isFinite(rawTimestamp) && rawTimestamp > 1_000_000_000_000
                        ? Math.floor(rawTimestamp / 1000)
                        : rawTimestamp;
                    const messageAgeSeconds = timestampSeconds
                        ? Math.floor(Date.now() / 1000) - timestampSeconds
                        : Infinity;

                    if (!Number.isFinite(timestampSeconds) || messageAgeSeconds < -30 || messageAgeSeconds > 180) {
                        ignoredUpsertCount++;
                        continue;
                    }
                }

                if (isDuplicateMessage(message)) {
                    console.log(`[Message] Ignored duplicate (id=${messageId})`);
                    continue;
                }

                console.log(`[Message] Received notify (jid=${jid}, id=${messageId})`);
                try {
                    if (isButtonResponse && isButtonResponse(message)) {
                        const buttonId = getButtonId && getButtonId(message);
                        if (buttonId && isCommandId && isCommandId(buttonId)) {
                            const command = autoDetectButtonCommand && autoDetectButtonCommand(message);
                            if (command) {
                                message.message.conversation = command;
                                message.message.extendedTextMessage = null;
                            }
                        }
                    }

                    await handleCommand(sock, message);
                } catch (err) {
                    console.error(`[Message Handler] Failed (jid=${jid}, id=${messageId}):`, err?.stack || err);
                    try {
                        await sock.sendMessage(jid, { text: 'Ujumbe umepokelewa, lakini haukuweza kuchakatwa.' });
                    } catch (sendError) {
                        console.error(`[Send Error] Failed to acknowledge message (jid=${jid}, id=${messageId}):`, sendError?.stack || sendError);
                    }
                }
            }
        });

        ev.on("messages.update", async (updates) => {
            try {
                const list = Array.isArray(updates) ? updates : updates?.updates ? updates.updates : [];
                for (const update of list) {
                    const key = update?.key || update?.update?.key;
                    if (key?.remoteJid !== 'status@broadcast') continue;
                    const botJid = sock.user?.id?.split(':')?.[0] || '';
                    const botNumber = botJid ? `${botJid}@s.whatsapp.net` : null;
                    await handleStatusUpdate(sock, { messages: [{ key, message: update?.update?.message || update?.message || {} }] }, botNumber);
                }
            } catch (err) {
                console.error('[Status Update] Failed:', err?.stack || err);
            }
        });

        ev.on("messaging-history.set", async (history) => {
            try {
                const messages = Array.isArray(history?.messages) ? history.messages : [];
                const statusMessages = messages.filter(message => message?.key?.remoteJid === 'status@broadcast');
                if (!statusMessages.length) return;

                const botJid = sock.user?.id?.split(':')?.[0] || '';
                const botNumber = botJid ? `${botJid}@s.whatsapp.net` : null;
                await handleStatusUpdate(sock, { messages: statusMessages }, botNumber);
            } catch (err) {
                console.error('[Status History] Failed:', err?.stack || err);
            }
        });

        // --- Call Handler with Error Recovery ---
        ev.on("call", async (callData) => {
            try {
                if (handleAnticall) await handleAnticall(sock, { call: callData });
            } catch (err) {
                console.error('[Call Handler] Failed:', err?.stack || err);
            }
        });

        // --- Group Participant Handler with Error Recovery ---
        ev.on("group-participants.update", async (update) => {
            try {
                if (handleGroupParticipantUpdate) await handleGroupParticipantUpdate(sock, update);
            } catch (err) {
                console.error('[Group Update] Failed:', err?.stack || err);
            }
        });

        // --- Error Event Handler ---
        ev.on("error", (err) => {
            const msg = err?.message || String(err);
            if (msg.includes('decrypt') || msg.includes('no session') || msg.includes('No session')) {
                console.warn('[Session] Recoverable message/session error:', err?.stack || err);
            } else {
                console.error('[Socket] Error event:', err?.stack || err);
            }
        });

        // --- Connection Handler ---
        ev.on("connection.update", async (update) => {
            const { connection, lastDisconnect, qr } = update;

            if (qr) UI.info('[QR] QR received; payload suppressed to protect authentication.');
            if (connection === 'connecting') UI.info('[Connection] Connecting to WhatsApp...');

            if (connection === "open") {
                isWhatsAppRunning = true;

                try {
                    if (typeof handleStatusUpdate === 'function') {
                        const autostatusModule = require('./commands/autostatus');
                        if (typeof autostatusModule.probeAutoStatus === 'function') {
                            await autostatusModule.probeAutoStatus(sock);
                        }
                    }
                } catch (err) {
                    console.warn('[AutoStatus] Probe failed:', err?.message || err);
                }
                reconnectAttempts = 0;
                isPairing = false;
                pairingAttempts = 0;

                console.log('\n' + chalk.bgGreenBright.black.bold('  CORE ONLINE  ') + chalk.greenBright('  System synchronized with WhatsApp.\n'));

                const ramUsage = (process.memoryUsage().rss / 1024 / 1024).toFixed(2);

                console.log(chalk.bgHex('#161B22').hex('#00D4FF').bold(' BOT METRICS '));
                console.log(chalk.hex('#30363D')('  ├─ ') + chalk.hex('#C9D1D9')('User') + chalk.hex('#30363D')(' ─── ') + chalk.greenBright(sock.user?.id || 'Unknown'));
                console.log(chalk.hex('#30363D')('  ├─ ') + chalk.hex('#C9D1D9')('Memory') + chalk.hex('#30363D')(' ─ ') + chalk.yellowBright(`${ramUsage} MB`));
                console.log(chalk.hex('#30363D')('  └─ ') + chalk.hex('#C9D1D9')('State') + chalk.hex('#30363D')(' ─── ') + chalk.greenBright('LIVE'));
                UI.divider();

                try {
                    if (typeof MickeyHelper?.handleConnection === 'function') {
                        await MickeyHelper.handleConnection(sock, UI);
                    } else {
                        UI.warning('Connection helper is unavailable; WhatsApp socket remains active.');
                    }
                } catch (e) {
                    console.error('[Connection Helper] Failed:', e?.stack || e);
                    UI.warning('Connection helper failed; WhatsApp socket remains active.');
                }

                if (rl) {
                    try { rl.close(); } catch (_) {}
                    rl = null;
                }
            }

            if (connection === "close") {
                isWhatsAppRunning = false;
                await cleanupPreviousSocket();

                const statusCode = lastDisconnect?.error?.output?.statusCode;
                const errorMessage = lastDisconnect?.error?.message || 'Unknown';
                UI.warning(`[Connection] Closed (status=${statusCode ?? 'unknown'}).`);

                if (statusCode === DisconnectReason.loggedOut) {
                    UI.error('WhatsApp logged out. Removing revoked auth files before pairing again.');
                    try {
                        await fs.promises.rm(AUTH_DIR, { recursive: true, force: true });
                        ensureDirectories();
                        isPairing = false;
                        pairingAttempts = 0;
                        scheduleReconnect(3000, '[Retry] Starting a fresh pairing flow in 3s.');
                    } catch (err) {
                        console.error('[Auth] Could not clear revoked auth files:', err?.stack || err);
                    }
                    return;
                }

                if (statusCode === 406 || /not[ -]?acceptable/i.test(errorMessage)) {
                    UI.warning('[Connection] not-acceptable is recoverable; keeping auth files and retrying.');
                }

                const delayTime = Math.min(3000 * (2 ** Math.min(reconnectAttempts, 5)), 60000);
                reconnectAttempts++;
                scheduleReconnect(delayTime, `[Retry] Reconnecting in ${(delayTime / 1000).toFixed(0)}s (attempt ${reconnectAttempts}).`);
            }
        });

        // ────────────────────────────────────────────────
        // PAIRING - INJECTING CUSTOM CODE "MICKDADY"
        // ────────────────────────────────────────────────
        if (!hasSession && !isPairing) {
            isPairing = true;
            let keepAliveInterval = null;
            let pairingTimeout = null;

            const stopPairingTimers = () => {
                if (keepAliveInterval) {
                    clearInterval(keepAliveInterval);
                    keepAliveInterval = null;
                }
                if (pairingTimeout) {
                    clearTimeout(pairingTimeout);
                    pairingTimeout = null;
                }
            };

            try {
                const phoneNumber = await askPhoneNumber();
                UI.info('Intercepting token stream and pushing custom signature...');

                await delay(3000);

                await sock.requestPairingCode(phoneNumber, "MICKDADY");

                console.log('\n' + chalk.magenta.bold('  ┌────────────────────────────────────────────────────────┐'));
                console.log(chalk.magenta.bold('  │') + chalk.bgMagenta.black.bold('              🔐 CUSTOM WHATSAPP PAIRING CODE             ') + chalk.magenta.bold('  │'));
                console.log(chalk.magenta.bold('  ├────────────────────────────────────────────────────────┤'));
                console.log(chalk.magenta.bold('  │') + chalk.white.bold('   Nenda: WhatsApp ➜ Settings ➜ Linked Devices ➜ Link    ') + chalk.magenta.bold('│'));
                console.log(chalk.magenta.bold('  │') + chalk.white.bold('   Kisha chagua "Link with phone number instead"        ') + chalk.magenta.bold('│'));
                console.log(chalk.magenta.bold('  ├────────────────────────────────────────────────────────┤'));
                console.log(chalk.magenta.bold('  │') + chalk.greenBright.bold('               👉    M I C K D A D Y    👈               ') + chalk.magenta.bold('│'));
                console.log(chalk.magenta.bold('  └────────────────────────────────────────────────────────┘\n'));

                UI.info('Waiting for authorization handshakes... (10-30s)');

                keepAliveInterval = setInterval(() => {
                    if (isWhatsAppRunning) {
                        stopPairingTimers();
                    }
                }, 5000);

                pairingTimeout = setTimeout(() => {
                    stopPairingTimers();
                    isPairing = false;
                }, 120000);
            } catch (err) {
                stopPairingTimers();
                isPairing = false;
                console.error('[Pairing] Pairing request failed:', err?.stack || err);
                UI.error('Pairing request failed; check the secure console and connection logs.');
                if (pairingAttempts < 3) {
                    pairingAttempts++;
                    scheduleReconnect(5000, `[Retry] Pairing retry scheduled (${pairingAttempts}/3).`);
                }
            }
        }

        return sock;
    } catch (err) {
        console.error('[Connection] Socket startup failed:', err?.stack || err);
        UI.error('Socket startup failed; retry scheduled.');
        scheduleReconnect(5000, '[Retry] Socket startup retry scheduled in 5s.');
        return whatsappBot;
    } finally {
        isStartingBot = false;
    }
};

// ────────────────────────────────────────────────
// KEEP ALIVE & MONITORING
// ────────────────────────────────────────────────
function startKeepAlive() {
    setInterval(() => {
        const status = isWhatsAppRunning ? chalk.greenBright('ONLINE') : chalk.redBright('OFFLINE');
        const ram = (process.memoryUsage().rss / 1024 / 1024).toFixed(1);
        const inboundAgeMs = lastInboundAt ? (Date.now() - lastInboundAt) : null;
        const inboundAge = inboundAgeMs !== null ? `${Math.floor(inboundAgeMs / 60000)}m ago` : 'none yet';
        const heap = (process.memoryUsage().heapUsed / 1024 / 1024).toFixed(1);

        console.log(chalk.hex('#30363D')('  ├─') + chalk.bgHex('#161B22').hex('#C9D1D9').bold(' MONITOR ') + chalk.hex('#30363D')('  status ') + status + chalk.hex('#30363D')('  •  RSS ') + chalk.yellowBright(`${ram} MB`) + chalk.hex('#30363D')('  •  Heap ') + chalk.yellowBright(`${heap} MB`));
        console.log(chalk.hex('#30363D')('  └─') + chalk.hex('#C9D1D9')(` inbound updates=${inboundUpdateCount}, ignored non-notify=${ignoredUpsertCount}, last=${lastInboundType} ${inboundAge}`));

    }, 5 * 60 * 1000);
}

// ────────────────────────────────────────────────
// INITIALIZATION ENTRYPOINT
// ────────────────────────────────────────────────
async function initializeBot() {
    process.on('unhandledRejection', (reason) => {
        console.error('[UnhandledRejection]', reason?.stack || reason);
    });

    process.on('uncaughtException', (err) => {
        console.error('[UncaughtException]', err?.stack || err);
    });

    UI.banner();
    startKeepAlive();

    const hasTelegramToken = settings.telegram?.botToken && settings.telegram.botToken?.trim()?.length > 0;

    if (hasTelegramToken && startTelegramBot) {
        try {
            await startTelegramBot();
            UI.success('Telegram mainframe operational.');
        } catch (err) {
            UI.warning(`Telegram linkage error: ${err.message}`);
        }
    } else {
        UI.info('WhatsApp standalone operation active.');
    }

    await startBot();

    process.on('SIGINT', async () => {
        console.log(chalk.yellow('\n  👋 Terminating bot processes...'));
        await cleanupPreviousSocket();
        if (rl) { try { rl.close(); } catch (_) {} }
        process.exit(0);
    });
}

initializeBot().catch(err => {
    UI.error(`Fatal crash: ${err.message}`);
    process.exit(1);
});
