
const fs = require('fs-extra');
const path = require('path');
const os = require('os');
const axios = require('axios');
const AdmZip = require('adm-zip');

const CONFIG = {
    REPO: 'Mickeydeveloper/Mickey-Glitch',
    BRANCH: 'main',
    TIMEOUT: 90000,

    // Mafaili ambayo hayaruhusiwi kufutwa au kubadilishwa
    PROTECTED: new Set([
        'node_modules',
        '.git',
        'data',
        'database',
        'logs',
        'cache',
        'temp',
        'tmp',
        'store',
        'session',
        'sessions',
        'auth',
        'backups'
    ]),

    PROTECTED_FILES: new Set([
        'settings.js',
        'settings.json',
        '.env'
    ])
};

let updateRunning = false;

function isProtected(relativePath) {
    const parts = relativePath
        .replace(/\\/g, '/')
        .split('/')
        .filter(Boolean);

    return parts.some(part => {
        const name = part.toLowerCase();

        return (
            CONFIG.PROTECTED.has(name) ||
            name.startsWith('auth_info') ||
            name.startsWith('.env')
        );
    }) || CONFIG.PROTECTED_FILES.has(
        path.basename(relativePath).toLowerCase()
    );
}

function safePath(base, relative) {
    const destination = path.resolve(base, relative);
    const root = path.resolve(base);

    if (
        destination !== root &&
        !destination.startsWith(root + path.sep)
    ) {
        throw new Error('Unsafe archive path detected.');
    }

    return destination;
}

async function downloadRepository() {
    const api = `https://api.github.com/repos/${CONFIG.REPO}/commits/${CONFIG.BRANCH}`;

    const headers = {
        'User-Agent': 'Mickey-Glitch-Updater',
        Accept: 'application/vnd.github+json'
    };

    const commit = await axios.get(api, {
        headers,
        timeout: 20000
    });

    const sha = commit.data?.sha;

    if (!/^[a-f0-9]{40}$/i.test(sha || '')) {
        throw new Error('Invalid GitHub commit SHA.');
    }

    const zipUrl =
        `https://github.com/${CONFIG.REPO}/archive/${sha}.zip`;

    const response = await axios.get(zipUrl, {
        responseType: 'arraybuffer',
        timeout: CONFIG.TIMEOUT,
        maxContentLength: 100 * 1024 * 1024,
        headers: {
            'User-Agent': 'Mickey-Glitch-Updater'
        }
    });

    return {
        sha,
        buffer: Buffer.from(response.data)
    };
}

// Safe ZIP extraction without shell commands
function extractRepository(buffer, stageDir) {
    const zip = new AdmZip(buffer);
    const entries = zip.getEntries();

    if (!entries.length) {
        throw new Error('GitHub repository archive is empty.');
    }

    const packageEntry = entries.find(entry => {
        const name = entry.entryName.replace(/\\/g, '/');

        return !entry.isDirectory &&
            name.endsWith('/package.json');
    });

    if (!packageEntry) {
        throw new Error('package.json not found in repository.');
    }

    const packageParts = packageEntry.entryName
        .replace(/\\/g, '/')
        .split('/')
        .filter(Boolean);

    const rootPrefix = packageParts
        .slice(0, -1)
        .join('/');

    let extracted = 0;

    for (const entry of entries) {
        if (entry.isDirectory) continue;

        const original = entry.entryName.replace(/\\/g, '/');

        if (!original.startsWith(rootPrefix + '/')) continue;

        const relative = original
            .slice(rootPrefix.length + 1);

        if (!relative || isProtected(relative)) continue;

        const normalized = path.posix.normalize(relative);

        if (
            normalized.startsWith('../') ||
            path.posix.isAbsolute(normalized)
        ) {
            throw new Error('Unsafe ZIP entry rejected.');
        }

        const destination = safePath(stageDir, normalized);

        fs.ensureDirSync(path.dirname(destination));
        fs.writeFileSync(destination, entry.getData());

        extracted++;
    }

    if (!fs.existsSync(path.join(stageDir, 'package.json'))) {
        throw new Error('Repository staging failed: package.json missing.');
    }

    if (!extracted) {
        throw new Error('No repository files were extracted.');
    }

    return extracted;
}

// Copy only. NEVER delete existing files.
function applyUpdate(stageDir, projectDir, backupDir) {
    const files = [];
    const backups = [];
    const created = [];

    function walk(directory) {
        for (const item of fs.readdirSync(directory, {
            withFileTypes: true
        })) {
            const fullPath = path.join(directory, item.name);
            const relative = path.relative(stageDir, fullPath);

            if (isProtected(relative)) continue;

            if (item.isDirectory()) {
                walk(fullPath);
            } else if (item.isFile()) {
                files.push(relative);
            }
        }
    }

    walk(stageDir);

    try {
        for (const relative of files) {
            const source = safePath(stageDir, relative);
            const destination = safePath(projectDir, relative);
            const backup = safePath(backupDir, relative);

            fs.ensureDirSync(path.dirname(destination));

            if (fs.existsSync(destination)) {
                fs.ensureDirSync(path.dirname(backup));
                fs.copyFileSync(destination, backup);
                backups.push(relative);
            } else {
                created.push(relative);
            }

            fs.copyFileSync(source, destination);
        }

        return {
            updated: files.length,
            protected: true
        };

    } catch (error) {
        console.error('[UPDATE] Rolling back changes:', error);

        // Restore original files
        for (const relative of backups.reverse()) {
            const backup = safePath(backupDir, relative);
            const destination = safePath(projectDir, relative);

            if (fs.existsSync(backup)) {
                fs.copyFileSync(backup, destination);
            }
        }

        // Remove files created by the failed update
        for (const relative of created) {
            const destination = safePath(projectDir, relative);

            if (fs.existsSync(destination)) {
                fs.removeSync(destination);
            }
        }

        throw new Error(
            `Update failed. Previous files restored: ${error.message}`
        );
    }
}

async function updateCommand(sock, chatId, message) {
    if (updateRunning) {
        return sock.sendMessage(chatId, {
            text: '⏳ *Update nyingine inaendelea. Tafadhali subiri.*'
        });
    }

    if (!message?.key?.fromMe) return;

    updateRunning = true;

    const projectDir = process.cwd();
    const workDir = path.join(
        os.tmpdir(),
        `mickey-update-${process.pid}`
    );

    const stageDir = path.join(workDir, 'staging');
    const backupDir = path.join(workDir, 'backup');

    try {
        await sock.sendMessage(chatId, {
            react: {
                text: '⏳',
                key: message.key
            }
        });

        await sock.sendMessage(chatId, {
            text:
                '🚀 *MICKEY GLITCH UPDATE SYSTEM*\n\n' +
                '📡 Connecting to GitHub...\n' +
                '🔐 Protecting WhatsApp session...\n' +
                '🛡️ Protecting database and settings...\n' +
                '📦 Preparing safe update...'
        });

        fs.removeSync(workDir);
        fs.ensureDirSync(stageDir);
        fs.ensureDirSync(backupDir);

        // Download latest repository
        const { sha, buffer } = await downloadRepository();

        await sock.sendMessage(chatId, {
            text:
                '📥 *Repository downloaded successfully!*\n\n' +
                `🔖 Commit: ${sha.slice(0, 12)}\n` +
                '📦 Extracting files safely...'
        });

        // Extract into temporary staging directory
        const extracted = extractRepository(
            buffer,
            stageDir
        );

        // Apply files with rollback protection
        const result = applyUpdate(
            stageDir,
            projectDir,
            backupDir
        );

        // Save update information without replacing existing data
        const versionDir = path.join(projectDir, 'data');

        fs.ensureDirSync(versionDir);

        fs.writeJsonSync(
            path.join(versionDir, 'currentVersion.json'),
            {
                sha,
                updatedAt: new Date().toISOString(),
                filesUpdated: result.updated
            },
            { spaces: 2 }
        );

        console.log('[MICKEY UPDATE] Successful:', sha);

        await sock.sendMessage(chatId, {
            react: {
                text: '✅',
                key: message.key
            }
        });

        await sock.sendMessage(chatId, {
            text:
                '╭━━━〔 🚀 *MICKEY GLITCH UPDATE* 〕━━━╮\n' +
                '┃\n' +
                '┃  <escape>🟢</escape> *UPDATE SUCCESSFUL*\n' +
                '┃\n' +
                `┃  📦 Files extracted: ${extracted}\n` +
                `┃  📝 Files updated: ${result.updated}\n` +
                `┃  🔖 Commit: ${sha.slice(0, 12)}\n` +
                '┃\n' +
                '┃  🛡️ *PROTECTION STATUS*\n' +
                '┃  ✓ WhatsApp session preserved\n' +
                '┃  ✓ Database preserved\n' +
                '┃  ✓ Settings preserved\n' +
                '┃  ✓ .env preserved\n' +
                '┃  ✓ Existing files not deleted\n' +
                '┃\n' +
                '╰━━━━━━━━━━━━━━━━━━━━━━╯\n\n' +
                '✅ Update imekamilika.\n\n' +
                '⚠️ Restart ya process inaweza kuhitajika ili mabadiliko yote yaanze kufanya kazi. Tumia restart ya hosting panel au process manager.\n\n' +
                '🔥 *MICKEY GLITCH TECHNOLOGY*'
        });

        // No process.exit()
        // No automatic session deletion
        // No automatic WhatsApp logout

        console.log('[MICKEY UPDATE] Bot process left running.');

    } catch (error) {
        console.error('[MICKEY UPDATE ERROR]', error);

        await sock.sendMessage(chatId, {
            react: {
                text: '❌',
                key: message.key
            }
        }).catch(() => {});

        await sock.sendMessage(chatId, {
            text:
                '❌ *MICKEY GLITCH UPDATE FAILED*\n\n' +
                `Reason: ${error.message}\n\n` +
                '🛡️ Existing session and protected files have not been intentionally deleted.\n\n' +
                'Check hosting logs for more information.'
        }).catch(() => {});

    } finally {
        // Temporary update files only
        fs.removeSync(workDir);

        updateRunning = false;
    }
}

module.exports = updateCommand;
