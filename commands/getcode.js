const fs = require('fs');
const path = require('path');
const { createCtx, AIRich } = require('../lib/messageBuilder');
const isOwnerOrSudo = require('../lib/isOwner'); // Muhimu kwa ajili ya ulinzi

const delay = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));

async function getcodeCommand(sock, chatId, message, args) {
    const ctx = createCtx(sock, chatId, message, { args });

    try {
        // ═══════════════════════════════════════════════════════
        // 🔒 1. UKAGUZI WA OWNER / SUDO
        // ═══════════════════════════════════════════════════════
        const senderId = message.key.participant || message.key.remoteJid;
        
        // Kama ujumbe hautoki kwa bot yenyewe (fromMe), hakikisha ni owner
        if (!message.key.fromMe) {
            const isAllowed = await isOwnerOrSudo(senderId, sock, chatId);
            if (!isAllowed) {
                return ctx.reply('⛔ *Access Denied!*\n\nCommand hii inaruhusiwa kwa *Owner* au *Sudo* tu.');
            }
        }

        // ═══════════════════════════════════════════════════════
        // 📂 2. UKAGUZI WA JINA LA FAILI
        // ═══════════════════════════════════════════════════════
        const commandArgs = Array.isArray(args) ? args : [];
        const fileNameInput = commandArgs.join(' ').trim();

        if (!fileNameInput) {
            return ctx.reply('❌ Tafadhali weka jina la faili!\n\nMfano: `.getcode play.js` au `.getcode menu`');
        }

        // Zuia Path Traversal (kama mtu akiandika ../../.env)
        if (fileNameInput.includes('..') || fileNameInput.includes('/') || fileNameInput.includes('\\')) {
            return ctx.reply('❌ *Invalid Path!* Usiweke alama za `/`, `\\`, au `..` kwenye jina la faili.');
        }

        const fileName = fileNameInput.endsWith('.js') ? fileNameInput : `${fileNameInput}.js`;
        const commandsDir = path.join(process.cwd(), 'commands');
        
        // Hakikisha folda ya commands ipo
        if (!fs.existsSync(commandsDir)) {
            return ctx.reply('❌ Folda ya `commands` haipo kwenye mfumo.');
        }

        let targetFile = null;

        // ═══════════════════════════════════════════════════════
        // 🔍 3. KUTAFUTA FAILI (Recursive Scan)
        // ═══════════════════════════════════════════════════════
        const scanDir = (dir) => {
            const files = fs.readdirSync(dir);

            for (const file of files) {
                const fullPath = path.join(dir, file);
                const stat = fs.statSync(fullPath);

                if (stat.isDirectory()) {
                    scanDir(fullPath);
                    if (targetFile) return;
                    continue;
                }

                if (file.toLowerCase() === fileName.toLowerCase()) {
                    targetFile = fullPath;
                    return;
                }
            }
        };

        scanDir(commandsDir);

        if (!targetFile) {
            return ctx.reply(`❌ Command \`${fileNameInput}\` haipo kwenye folda la commands.`);
        }

        // ═══════════════════════════════════════════════════════
        // 📄 4. KUSOMA NA KUTUMA CODE
        // ═══════════════════════════════════════════════════════
        const source = fs.readFileSync(targetFile, 'utf8');
        const maxLength = 50000;
        const codeBody = source.length > maxLength
            ? source.slice(0, maxLength) + '\n\n// Output was truncated because it was too long...'
            : source;

        const targetChatId = ctx._msg?.key?.remoteJid || ctx.chatId;
        
        // Tengeneza rich message
        const rich = new AIRich(ctx.core)
            .setTitle(`📄 ${path.relative(process.cwd(), targetFile)}`)
            .addText('⏳ Inaandaa source code...', { id: 'code_intro' });

        await rich.send(targetChatId);
        await delay(1200);

        // Ongeza code kwenye ujumbe
        rich.addCode(
            'javascript',
            codeBody,
            { insertAt: 'code_intro', id: 'code1' },
        );
        
        // Edit ujumbe (badala ya kutuma mpya) kuonyesha code
        await rich.sendEdit();
        await delay(1200);

        // Futa maandishi ya mwanzo "Inaandaa source code..."
        rich.delete('code_intro');
        await rich.sendEdit();

    } catch (e) {
        console.error('GetCode Error:', e);
        await ctx.reply(`❌ Hitilafu imetokea: ${e.message}`);
    }
}

// Metadata ya Command
module.exports = getcodeCommand;
module.exports.name = 'getcode';
module.exports.aliases = ['code', 'source'];
module.exports.category = 'owner';
module.exports.desc = 'Pata source code ya command (Owner Only)';