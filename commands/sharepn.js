
const isOwnerOrSudo = require('../lib/isOwner');
const { createCtx } = require('../lib/messageBuilder');

const MAX_SENDS = 10;
const MIN_DELAY_MS = 500;
const MAX_DELAY_MS = 10000;
const DEFAULT_DELAY_MS = 1000;

const sleep = ms =>
    new Promise(resolve => setTimeout(resolve, ms));

function normalizeNumber(value) {
    return String(value || '')
        .replace(/[^0-9]/g, '');
}

function getBotNumber(sock) {
    const id = sock.user?.id || sock.user?.jid;

    if (!id) return null;

    return normalizeNumber(id.split(':')[0].split('@')[0]);
}

async function run(ctx) {
    const m = createCtx(
        ctx.sock,
        ctx.chatId,
        ctx.msg,
        {
            args: ctx.args,
            command: 'sharepn',
            prefix: ctx.prefix || '.',
            senderId: ctx.senderId
        }
    );

    try {
        m.isOwner = await isOwnerOrSudo(
            m.senderId,
            m.sock,
            m.chatId
        );

        if (!m.isOwner) {
            return m.reply(
                '❌ Owner au Sudo pekee anaweza kutumia command hii.'
            );
        }

        const args = m.args || [];

        const amount = Number(args[0]);

        if (
            !Number.isInteger(amount) ||
            amount < 1 ||
            amount > MAX_SENDS
        ) {
            return m.reply(
                `📌 *SHARE PHONE NUMBER*\n\n` +
                `Matumizi: ${m.used.prefix}sharepn <1-${MAX_SENDS}> [here|number] [delay]\n\n` +
                `Mfano:\n` +
                `${m.used.prefix}sharepn 1 here\n` +
                `${m.used.prefix}sharepn 3 255615944741 1000`
            );
        }

        const targetInput = args[1] || 'here';

        let target;

        if (targetInput.toLowerCase() === 'here') {
            target = m.chatId;
        } else if (/^\d{8,16}$/.test(targetInput)) {
            target = `${targetInput}@s.whatsapp.net`;
        } else if (
            /^[^@\s]+@(s\.whatsapp\.net|g\.us)$/.test(targetInput)
        ) {
            target = targetInput;
        } else {
            return m.reply('❌ Namba au JID ya mpokeaji si sahihi.');
        }

        const delay = args[2] === undefined
            ? DEFAULT_DELAY_MS
            : Number(args[2]);

        if (
            !Number.isInteger(delay) ||
            delay < MIN_DELAY_MS ||
            delay > MAX_DELAY_MS
        ) {
            return m.reply(
                `❌ Delay iwe kati ya ${MIN_DELAY_MS} na ${MAX_DELAY_MS} ms.`
            );
        }

        // Get bot's WhatsApp number
        const botNumber = getBotNumber(m.sock);

        if (!botNumber) {
            return m.reply(
                '❌ Imeshindwa kupata namba ya bot. Hakikisha WhatsApp imeunganishwa.'
            );
        }

        // Use configured bot name
        const settings = require('../settings');

        const botName =
            settings.botName ||
            settings.botname ||
            'Mickey Glitch Bot';

        const contact = {
            displayName: botName,
            vcard:
                'BEGIN:VCARD\n' +
                'VERSION:3.0\n' +
                `FN:${botName}\n` +
                `TEL;type=CELL;type=VOICE;waid=${botNumber}:+${botNumber}\n` +
                'END:VCARD'
        };

        await m.react('⏳');

        let sent = 0;

        for (let i = 0; i < amount; i++) {
            await m.sock.sendMessage(target, {
                contacts: {
                    displayName: botName,
                    contacts: [contact]
                }
            });

            sent++;

            if (i < amount - 1) {
                await sleep(delay);
            }
        }

        console.log(
            `[SHAREPN] ${sent}/${amount} contact cards sent to ${target}`
        );

        return m.reply(
            `╭━━━〔 *MICKEY SHARE PN* 〕━━━╮\n` +
            `┃\n` +
            `┃ ✅ *Contact sent successfully*\n` +
            `┃\n` +
            `┃ 🤖 Bot: ${botName}\n` +
            `┃ 📱 Number: +${botNumber}\n` +
            `┃ 📤 Sent: ${sent}/${amount}\n` +
            `┃ 🎯 Target: ${target}\n` +
            `┃ ⏱️ Delay: ${delay}ms\n` +
            `┃\n` +
            `╰━━━━━━━━━━━━━━━━━━━━╯`
        );

    } catch (error) {
        console.error(
            '[SHAREPN ERROR]',
            error?.stack || error
        );

        return m.reply(
            `❌ Imeshindikana kutuma contact.\n\n` +
            `Sababu: ${error?.message || 'Unknown error'}`
        );

    } finally {
        try {
            await m.react('');
        } catch {}
    }
}

module.exports = {
    name: 'sharepn',
    cmd: ['sp', 'sharepn', 'sharephonenumber'],
    aliases: ['sp', 'sharephonenumber'],
    category: 'owner',
    description: 'Share bot WhatsApp contact card',
    help: ['sharepn <amount> [here|number] [delay-ms]'],
    owner: true,
    code: run
};
