const crypto = require('crypto');
const sharp = require('sharp');
const ffmpeg = require('fluent-ffmpeg');
const { PassThrough, Readable } = require('stream');
const { generateWAMessageFromContent, prepareWAMessageMedia } = require('@whiskeysockets/baileys');
const fetchImpl = global.fetch || require('node-fetch');

const VERSION = '4.7';

function extractIE(text, { extract = true, hyperlink = true, citation = true, latex = true } = {}) {
    if (!extract) {
        return { text, ie: [], inline_entities: [] };
    }

    const createIE = (type, ie) => {
        if (type === 'hyperlink') {
            return {
                key: ie.key,
                metadata: {
                    display_name: ie.text,
                    is_trusted: ie.is_trusted,
                    url: ie.url,
                    __typename: 'GenAIInlineLinkItem',
                },
            };
        }
        if (type === 'citation') {
            return {
                key: ie.key,
                metadata: {
                    reference_id: ie.reference_id,
                    reference_url: ie.url,
                    reference_title: ie.url,
                    reference_display_name: ie.url,
                    sources: [],
                    __typename: 'GenAISearchCitationItem',
                },
            };
        }
        if (type === 'latex') {
            return {
                key: ie.key,
                metadata: {
                    latex_expression: ie.text,
                    latex_image: {
                        url: ie.url,
                        width: Number(ie.width) || 100,
                        height: Number(ie.height) || 100,
                    },
                    font_height: Number(ie.font_height) || 83.333333333333,
                    padding: Number(ie.padding) || 15,
                    __typename: 'GenAILatexItem',
                },
            };
        }
        return null;
    };

    const ie = [];
    const inlineEntities = [];
    let result = '';
    let last = 0;
    let citationIndex = 1;
    let hyperlinkIndex = 0;
    let latexIndex = 0;
    const stack = [];

    for (let i = 0; i < text.length; i++) {
        if (text[i] === '[' && text[i - 1] !== '\\') {
            stack.push(i);
        } else if (text[i] === ']' && (text[i + 1] === '(' || text[i + 1] === '<')) {
            const start = stack.pop();
            if (start == null) continue;
            const open = text[i + 1];
            const close = open === '(' ? ')' : '>';
            const type = open === '(' ? 'link' : 'latex';
            let end = i + 2;
            let depth = 1;

            while (end < text.length && depth) {
                if (text[end] === open && text[end - 1] !== '\\') depth++;
                else if (text[end] === close && text[end - 1] !== '\\') depth--;
                end++;
            }

            if (depth) continue;

            const raw = text.slice(start + 1, i).trim();
            let url = text.slice(i + 2, end - 1).trim();
            let key; let tag; let data;

            if (type === 'latex') {
                if (!latex) continue;
                const [txt = '', width = null, height = null, fontHeight = null, padding = null] = raw.split('|');
                key = `NIXEL_LATEX_${latexIndex++}`;
                tag = `{{${key}}}${txt || 'image'}{{/${key}}}`;
                data = {
                    type: 'latex',
                    ie: { key, text: txt, url, width, height, font_height: fontHeight, padding },
                };
            } else if (raw) {
                if (!hyperlink) continue;
                const trusted = !url.startsWith('!');
                if (!trusted) url = url.slice(1);
                key = `NIXEL_HYPERLINK_${hyperlinkIndex++}`;
                tag = `{{${key}}}${url}{{/${key}}}`;
                data = {
                    type: 'hyperlink',
                    ie: { key, text: raw, url, is_trusted: trusted },
                };
            } else {
                if (!citation) continue;
                key = `NIXEL_CITATION_${citationIndex - 1}`;
                tag = `{{${key}}}${url}{{/${key}}}`;
                data = {
                    type: 'citation',
                    ie: { reference_id: citationIndex++, key, text: '', url },
                };
            }

            result += text.slice(last, start) + tag;
            last = end;
            ie.push(data);
            const entity = createIE(data.type, data.ie);
            if (entity) inlineEntities.push(entity);
            i = end - 1;
        }
    }

    result += text.slice(last);
    return { text: result, ie, inline_entities: inlineEntities };
}

async function waitAllPromises(input) {
    const isPromise = (value) => value && typeof value.then === 'function';
    const isObject = (value) => value && typeof value === 'object';

    const deep = async (value) => {
        if (isPromise(value)) return deep(await value);
        if (Array.isArray(value)) return Promise.all(value.map(deep));
        if (isObject(value)) {
            const entries = await Promise.all(Object.entries(value).map(async ([k, v]) => [k, await deep(v)]));
            return Object.fromEntries(entries);
        }
        return value;
    };

    return deep(await input);
}

class Toolkit {
    static extractIE(text, options = {}) {
        return extractIE(text, options);
    }

    static async resize(buffer, x, y, fit = 'cover') {
        return sharp(buffer)
            .resize(x, y, { fit, position: 'center', background: { r: 0, g: 0, b: 0, alpha: 0 } })
            .png()
            .toBuffer();
    }

    static async waitAllPromises(input) {
        return waitAllPromises(input);
    }

    static async fetchBuffer(url, options = {}, { silent = true } = {}) {
        try {
            const response = await fetchImpl(url, options);
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            return Buffer.from(await response.arrayBuffer());
        } catch (error) {
            if (silent) return Buffer.alloc(0);
            throw error;
        }
    }

    static async toUrl(_client, path, mediaType = 'document') {
        if (!path) throw new Error('Url or buffer needed');
        const media = await prepareWAMessageMedia(
            { [mediaType]: Buffer.isBuffer(path) ? path : { url: path } },
            { upload: _client?.waUploadToServer, jid: '@newsletter' }
        );
        return Object.values(media)[0]?.url;
    }

    static async resolveMedia(_client, media, mediaType = 'image', { resolveUrl = false, resolveWAUrl = false, result = 'url', resize = false, width = 300, height = 300 } = {}) {
        const isUrl = (str) => /^https?:\/\/.+/i.test(str);
        const isWAUrl = (str) => /^https?:\/\/[^/]*\.whatsapp\.net\//i.test(str);

        if (Array.isArray(media)) {
            return Promise.all(media.map((item) => Toolkit.resolveMedia(_client, item, mediaType, { resolveUrl, resolveWAUrl, result, resize, width, height })));
        }

        const originalIsBuffer = Buffer.isBuffer(media);
        if (typeof media === 'string' && isUrl(media)) {
            if (isWAUrl(media)) {
                if (resolveWAUrl) {
                    media = await Toolkit.fetchBuffer(media, {}, { silent: true });
                } else if (!resolveUrl) {
                    if (result === 'url') return media;
                    media = await Toolkit.fetchBuffer(media, {}, { silent: true });
                }
            } else {
                if (!resolveUrl) {
                    if (result === 'url') return media;
                    media = await Toolkit.fetchBuffer(media, {}, { silent: true });
                } else {
                    media = await Toolkit.fetchBuffer(media, {}, { silent: true });
                }
            }
        }

        if (typeof media === 'string' && !isUrl(media)) {
            media = Buffer.from(media, 'base64');
        }

        if (!Buffer.isBuffer(media) || !media.length) return undefined;
        if (resize && Buffer.isBuffer(media)) media = await Toolkit.resize(media, width, height);
        if (result === 'buffer') return media;
        if (result === 'base64') return media.toString('base64');
        return Toolkit.toUrl(_client, media, mediaType);
    }

    static getMp4Duration(buffer, { silent = true } = {}) {
        try {
            if (!Buffer.isBuffer(buffer) || buffer.length < 8) {
                if (silent) return 0;
                throw new Error('Invalid buffer');
            }
            let offset = 0;
            while (offset < buffer.length - 8) {
                const size = buffer.readUInt32BE(offset);
                if (size < 8 || offset + size > buffer.length) {
                    if (silent) return 0;
                    throw new Error('Invalid atom size');
                }
                const type = buffer.toString('ascii', offset + 4, offset + 8);
                if (type === 'moov') {
                    let moovOffset = offset + 8;
                    const moovEnd = offset + size;
                    while (moovOffset < moovEnd - 8) {
                        const childSize = buffer.readUInt32BE(moovOffset);
                        if (childSize < 8 || moovOffset + childSize > moovEnd) {
                            if (silent) return 0;
                            throw new Error('Invalid child atom size');
                        }
                        const childType = buffer.toString('ascii', moovOffset + 4, moovOffset + 8);
                        if (childType === 'mvhd') {
                            const version = buffer.readUInt8(moovOffset + 8);
                            if (version === 0) {
                                const timescale = buffer.readUInt32BE(moovOffset + 20);
                                const duration = buffer.readUInt32BE(moovOffset + 24);
                                if (!timescale) {
                                    if (silent) return 0;
                                    throw new Error('Invalid timescale');
                                }
                                return duration / timescale;
                            }
                            if (version === 1) {
                                const timescale = buffer.readUInt32BE(moovOffset + 32);
                                const duration = Number(buffer.readBigUInt64BE(moovOffset + 36));
                                if (!timescale) {
                                    if (silent) return 0;
                                    throw new Error('Invalid timescale');
                                }
                                return duration / timescale;
                            }
                        }
                        moovOffset += childSize;
                    }
                }
                offset += size;
            }
            if (silent) return 0;
            throw new Error('No mvhd found!');
        } catch (err) {
            if (silent) return 0;
            throw err;
        }
    }

    static getMp4Preview(videoBuffer, { time, result = 'buffer', resize = true, width = 300, height = 300, silent = true } = {}) {
        return new Promise((resolve, reject) => {
            const fail = (err) => {
                if (silent) return resolve(result === 'base64' ? '' : Buffer.alloc(0));
                return reject(err);
            };
            try {
                if (!Buffer.isBuffer(videoBuffer) || !videoBuffer.length) {
                    return fail(new Error('videoBuffer tidak valid atau kosong'));
                }
                const inputStream = new Readable({ read() {} });
                inputStream.push(videoBuffer);
                inputStream.push(null);
                const outputStream = new PassThrough();
                const chunks = [];
                outputStream.on('data', (chunk) => chunks.push(chunk));
                outputStream.on('end', async () => {
                    try {
                        let output = Buffer.concat(chunks);
                        if (!output.length) return fail(new Error('Output kosong — cek format atau timestamp video'));
                        if (resize) output = await Toolkit.resize(output, width, height);
                        return resolve(result === 'base64' ? output.toString('base64') : output);
                    } catch (err) {
                        return fail(err);
                    }
                });
                outputStream.on('error', fail);
                time ??= Math.min(Toolkit.getMp4Duration(videoBuffer) * 0.2, 10);
                ffmpeg(inputStream)
                    .outputOptions([`-ss ${time}`, '-vframes 1', '-vcodec png', '-f image2pipe'])
                    .on('error', (err) => fail(new Error(`ffmpeg error: ${err.message}`)))
                    .pipe(outputStream, { end: true });
            } catch (err) {
                return fail(err);
            }
        });
    }
}

class BaseBuilder {
    constructor() {
        this._title = '';
        this._subtitle = '';
        this._body = '';
        this._footer = '';
        this._contextInfo = {};
        this._extraPayload = {};
    }

    setTitle(title) {
        if (typeof title !== 'string') throw new TypeError('Title must be a string');
        this._title = title;
        return this;
    }

    setSubtitle(subtitle) {
        if (typeof subtitle !== 'string') throw new TypeError('Subtitle must be a string');
        this._subtitle = subtitle;
        return this;
    }

    setBody(body) {
        if (typeof body !== 'string') throw new TypeError('Body must be a string');
        this._body = body;
        return this;
    }

    setFooter(footer) {
        if (typeof footer !== 'string') throw new TypeError('Footer must be a string');
        this._footer = footer;
        return this;
    }

    setContextInfo(obj) {
        if (typeof obj !== 'object' || obj === null || Array.isArray(obj)) throw new TypeError('ContextInfo must be a plain object');
        this._contextInfo = obj;
        return this;
    }

    addPayload(obj) {
        if (typeof obj !== 'object' || obj === null || Array.isArray(obj)) throw new TypeError('Payload must be a plain object');
        Object.assign(this._extraPayload, obj);
        return this;
    }
}

class Button extends BaseBuilder {
    #client;

    constructor(client) {
        super();
        if (!client) throw new Error('Socket is required');
        this.#client = client;
        this._buttons = [];
        this._data;
        this._currentSelectionIndex = -1;
        this._currentSectionIndex = -1;
        this._params = {};
    }

    loadFrom(msg) {
        if (!msg) throw new Error('interactiveMessage needed');
        if (!msg.interactiveMessage) throw new Error('interactiveMessage not found');

        const { interactiveMessage, ...extraPayload } = msg;
        const header = interactiveMessage.header || {};
        const nativeFlow = interactiveMessage.nativeFlowMessage || {};
        this._title = header.title || '';
        this._subtitle = header.subtitle || '';
        this._body = interactiveMessage.body?.text || '';
        this._footer = interactiveMessage.footer?.text || '';
        this._contextInfo = interactiveMessage.contextInfo || {};
        this._extraPayload = extraPayload;
        this._buttons = Array.isArray(nativeFlow.buttons)
            ? nativeFlow.buttons.map((button) => ({
                  ...button,
                  buttonParamsJson: typeof button.buttonParamsJson === 'string'
                      ? button.buttonParamsJson
                      : JSON.stringify(button.buttonParamsJson || {}),
              }))
            : [];
        this._data = header.imageMessage
            ? { imageMessage: header.imageMessage }
            : header.videoMessage
                ? { videoMessage: header.videoMessage }
                : header.documentMessage
                    ? { documentMessage: header.documentMessage }
                    : undefined;
        this._params = {};
        if (typeof nativeFlow.messageParamsJson === 'string') {
            try {
                this._params = JSON.parse(nativeFlow.messageParamsJson || '{}');
            } catch {
                this._params = {};
            }
        }
        this._currentSelectionIndex = this._buttons.findLastIndex((button) => button.name === 'single_select');
        this._currentSectionIndex = -1;
        return this;
    }

    setVideo(path, options = {}) {
        if (!path) throw new Error('Url or buffer needed');
        this._data = Buffer.isBuffer(path) ? { video: path, ...options } : { video: { url: path }, ...options };
        return this;
    }

    setImage(path, options = {}) {
        if (!path) throw new Error('Url or buffer needed');
        this._data = Buffer.isBuffer(path) ? { image: path, ...options } : { image: { url: path }, ...options };
        return this;
    }

    setDocument(path, options = {}) {
        if (!path) throw new Error('Url or buffer needed');
        this._data = Buffer.isBuffer(path) ? { document: path, ...options } : { document: { url: path }, ...options };
        return this;
    }

    setMedia(obj) {
        if (typeof obj !== 'object' || obj === null || Array.isArray(obj)) throw new TypeError('Media must be a plain object');
        this._data = obj;
        return this;
    }

    clearButtons() {
        this._buttons = [];
        return this;
    }

    setParams(obj) {
        this._params = obj;
        return this;
    }

    addButton(name, params) {
        this._buttons.push({
            name,
            buttonParamsJson: typeof params === 'string' ? params : JSON.stringify(params),
        });
        return this;
    }

    makeRow(header = '', title = '', description = '', id = '') {
        if (this._currentSelectionIndex === -1 || this._currentSectionIndex === -1) throw new Error('You need to create a selection and a section first');
        const buttonParams = JSON.parse(this._buttons[this._currentSelectionIndex].buttonParamsJson);
        buttonParams.sections[this._currentSectionIndex].rows.push({ header, title, description, id });
        this._buttons[this._currentSelectionIndex].buttonParamsJson = JSON.stringify(buttonParams);
        return this;
    }

    makeSection(title = '', highlightLabel = '') {
        if (this._currentSelectionIndex === -1) throw new Error('You need to create a selection first');
        const buttonParams = JSON.parse(this._buttons[this._currentSelectionIndex].buttonParamsJson);
        buttonParams.sections.push({ title, highlight_label: highlightLabel, rows: [] });
        this._currentSectionIndex = buttonParams.sections.length - 1;
        this._buttons[this._currentSelectionIndex].buttonParamsJson = JSON.stringify(buttonParams);
        return this;
    }

    addSelection(title, options = {}) {
        this._buttons.push({ ...options, name: 'single_select', buttonParamsJson: JSON.stringify({ title, sections: [] }) });
        this._currentSelectionIndex = this._buttons.length - 1;
        this._currentSectionIndex = -1;
        return this;
    }

    addReply(displayText = '', id = '', options = {}) {
        this._buttons.push({
            name: 'quick_reply',
            buttonParamsJson: JSON.stringify({ display_text: displayText, id, ...options }),
        });
        return this;
    }

    addCall(displayText = '', id = '', options = {}) {
        this._buttons.push({
            name: 'cta_call',
            buttonParamsJson: JSON.stringify({ display_text: displayText, id, ...options }),
        });
        return this;
    }

    addReminder(displayText = '', id = '', options = {}) {
        this._buttons.push({
            name: 'cta_reminder',
            buttonParamsJson: JSON.stringify({ display_text: displayText, id, ...options }),
        });
        return this;
    }

    addCancelReminder(displayText = '', id = '', options = {}) {
        this._buttons.push({
            name: 'cta_cancel_reminder',
            buttonParamsJson: JSON.stringify({ display_text: displayText, id, ...options }),
        });
        return this;
    }

    addAddress(displayText = '', id = '', options = {}) {
        this._buttons.push({
            name: 'address_message',
            buttonParamsJson: JSON.stringify({ display_text: displayText, id, ...options }),
        });
        return this;
    }

    addLocation(options = {}) {
        this._buttons.push({ name: 'send_location', buttonParamsJson: JSON.stringify(options) });
        return this;
    }

    addUrl(displayText = '', url = '', webviewInteraction = false, options = {}) {
        this._buttons.push({
            ...options,
            name: 'cta_url',
            buttonParamsJson: JSON.stringify({ display_text: displayText, url, webview_interaction: webviewInteraction, ...options }),
        });
        return this;
    }

    addCopy(displayText = '', copyCode = '', options = {}) {
        this._buttons.push({
            name: 'cta_copy',
            buttonParamsJson: JSON.stringify({ display_text: displayText, copy_code: copyCode, ...options }),
        });
        return this;
    }

    static paramsList = {
        limited_time_offer: { text: 'string', url: 'string', copy_code: 'string', expiration_time: 'number' },
        bottom_sheet: { in_thread_buttons_limit: 'number', divider_indices: ['number'], list_title: 'string', button_title: 'string' },
        tap_target_configuration: { title: 'string', description: 'string', canonical_url: 'string', domain: 'string', buttonIndex: 'number' },
    };

    async toCard() {
        return {
            body: { text: this._body },
            footer: { text: this._footer },
            header: {
                title: this._title,
                subtitle: this._subtitle,
                hasMediaAttachment: !!this._data,
                ...(this._data ? await prepareWAMessageMedia(this._data, { upload: this.#client.waUploadToServer }).catch((e) => {
                    if (String(e).includes('Invalid media type')) return this._data;
                    throw e;
                }) : {}),
            },
            nativeFlowMessage: {
                messageParamsJson: JSON.stringify(this._params),
                buttons: this._buttons,
            },
        };
    }

    async build(jid, { ...options } = {}) {
        const message = await this.toCard();
        return generateWAMessageFromContent(
            jid,
            {
                ...this._extraPayload,
                interactiveMessage: {
                    ...message,
                    contextInfo: this._contextInfo,
                },
            },
            { ...options }
        );
    }

    async send(jid, { fallbackText, ...options } = {}) {
        try {
            const msg = await this.build(jid, options);
            await this.#client.relayMessage(msg.key.remoteJid, msg.message, {
                messageId: msg.key.id,
                additionalNodes: [{
                    tag: 'biz',
                    attrs: {},
                    content: [{
                        tag: 'interactive',
                        attrs: { type: 'native_flow', v: '1' },
                        content: [{ tag: 'native_flow', attrs: { v: '9', name: 'mixed' } }],
                    }],
                }],
                ...options,
            });
            return msg;
        } catch (error) {
            const text = fallbackText || [this._body, this._title, this._subtitle, this._footer].filter(Boolean).join('\n') || '⚠️ This message is not supported by your current WhatsApp version.';
            if (jid && this.#client?.sendMessage) {
                await this.#client.sendMessage(jid, { text }, { ...options });
                return null;
            }
            throw error;
        }
    }
}

class ButtonV2 extends BaseBuilder {
    #client;

    constructor(client) {
        super();
        if (!client) throw new Error('Socket is required');
        this.#client = client;
        this._image;
        this._data;
        this._buttons = [];
        this._rows = [];
        this._currentRow = null;
    }

    loadFrom(msg) {
        if (!msg) throw new Error('buttonsMessage needed');
        if (!msg.buttonsMessage) throw new Error('buttonsMessage not found');

        const { buttonsMessage, ...extraPayload } = msg;
        const location = buttonsMessage.locationMessage || {};
        this._title = location.name || '';
        this._subtitle = location.address || '';
        this._body = buttonsMessage.contentText || '';
        this._footer = buttonsMessage.footerText || '';
        this._contextInfo = buttonsMessage.contextInfo || {};
        this._extraPayload = extraPayload;
        this._buttons = Array.isArray(buttonsMessage.buttons) ? [...buttonsMessage.buttons] : [];
        this._image = location.jpegThumbnail || undefined;
        this._data = undefined;
        return this;
    }

    text(text) {
        return this.setBody(text);
    }

    footer(text) {
        return this.setFooter(text);
    }

    button(displayText = '', buttonId = crypto.randomUUID()) {
        return this.addButton(displayText, buttonId);
    }

    row(callback) {
        if (typeof callback !== 'function') throw new TypeError('Row callback must be a function');
        this._currentRow = [];
        this._rows.push(this._currentRow);
        const rowBuilder = {
            button: (displayText, buttonId) => {
                this.addButton(displayText, buttonId);
                return rowBuilder;
            },
        };
        callback(rowBuilder);
        this._currentRow = null;
        return this;
    }

    addButton(displayText = '', buttonId = crypto.randomUUID()) {
        const row = this._currentRow || (this._rows.length ? this._rows[this._rows.length - 1] : null);
        if (!row) {
            this._currentRow = [];
            this._rows.push(this._currentRow);
        }
        const button = { buttonId, buttonText: { displayText }, type: 1 };
        this._buttons.push(button);
        (this._currentRow || this._rows[this._rows.length - 1]).push(button);
        return this;
    }

    addRawButton(obj) {
        if (typeof obj !== 'object' || obj === null || Array.isArray(obj)) throw new TypeError('Buttons must be a plain object');
        this._buttons.push(obj);
        return this;
    }

    setThumbnail(path) {
        if (!path) throw new Error('Url or buffer needed');
        this._image = path;
        return this;
    }

    setMedia(obj) {
        if (typeof obj !== 'object' || obj === null || Array.isArray(obj)) throw new TypeError('Media must be a plain object');
        this._data = obj;
        return this;
    }

    async build(jid, { ...options } = {}) {
        const thumbnail = this._image ? await Toolkit.resize(Buffer.isBuffer(this._image) ? this._image : await Toolkit.fetchBuffer(this._image, {}, { silent: true }), 300, 300) : null;
        const payload = {
            ...this._extraPayload,
            buttonsMessage: {
                contentText: this._body,
                footerText: this._footer,
                ...(this._data ? this._data : {
                    headerType: 6,
                    locationMessage: {
                        degreesLatitude: 0,
                        degreesLongitude: 0,
                        name: this._title,
                        address: this._subtitle,
                        jpegThumbnail: thumbnail,
                    },
                }),
                viewOnce: true,
                contextInfo: this._contextInfo,
                buttons: [...this._buttons],
            },
        };

        if (!jid) return payload;

        return generateWAMessageFromContent(
            jid,
            payload,
            { ...options }
        );
    }

    async send(jid, { fallbackText, ...options } = {}) {
        try {
            if (this._buttons.length < 1) throw new Error('ButtonV2 requires at least one button');
            const msg = await this.build(jid, options);
            await this.#client.relayMessage(msg.key.remoteJid, msg.message, {
                messageId: msg.key.id,
                additionalNodes: [{
                    tag: 'biz',
                    attrs: {},
                    content: [{
                        tag: 'interactive',
                        attrs: { type: 'native_flow', v: '1' },
                        content: [{ tag: 'native_flow', attrs: { v: '9', name: 'mixed' } }],
                    }],
                }],
                ...options,
            });
            return msg;
        } catch (error) {
            const text = fallbackText || [this._body, this._title, this._subtitle, this._footer].filter(Boolean).join('\n') || '⚠️ This message is not supported by your current WhatsApp version.';
            if (jid && this.#client?.sendMessage) {
                await this.#client.sendMessage(jid, { text }, { ...options });
                return null;
            }
            throw error;
        }
    }
}

class Carousel extends BaseBuilder {
    #client;

    constructor(client) {
        super();
        if (!client) throw new Error('Socket is required');
        this.#client = client;
        this._cards = [];
    }

    loadFrom(msg) {
        if (!msg) throw new Error('interactiveMessage needed');
        if (!msg.interactiveMessage) throw new Error('interactiveMessage not found');

        const { interactiveMessage, ...extraPayload } = msg;
        this._body = interactiveMessage.body?.text || '';
        this._footer = interactiveMessage.footer?.text || '';
        this._contextInfo = interactiveMessage.contextInfo || {};
        this._extraPayload = extraPayload;
        this._cards = Array.isArray(interactiveMessage.carouselMessage?.cards)
            ? [...interactiveMessage.carouselMessage.cards]
            : [];
        return this;
    }

    addCard(card) {
        const cards = Array.isArray(card) ? card : [card];
        const baseIndex = this._cards.length;
        for (const [index, c] of cards.entries()) {
            if (!c?.header?.hasMediaAttachment) throw new Error(`Card [${baseIndex + index}] must include an image or video in header`);
        }
        this._cards.push(...cards);
        return this;
    }

    async build(jid, { ...options } = {}) {
        const cards = await Promise.all(this._cards.map(async (rawCard) => {
            const card = JSON.parse(JSON.stringify(rawCard));
            const mediaField = card.header?.imageMessage ? 'image' : card.header?.videoMessage ? 'video' : null;
            const mediaMessageKey = mediaField ? `${mediaField}Message` : null;
            const mediaMessage = mediaMessageKey ? card.header[mediaMessageKey] : null;

            if (mediaMessage?.url) {
                try {
                    const prepared = await prepareWAMessageMedia(
                        { [mediaField]: { url: mediaMessage.url, mimetype: mediaMessage.mimetype || (mediaField === 'image' ? 'image/png' : 'video/mp4') } },
                        { upload: this.#client.waUploadToServer }
                    );

                    if (prepared[mediaMessageKey]) {
                        card.header[mediaMessageKey] = {
                            ...prepared[mediaMessageKey],
                            mimetype: mediaMessage.mimetype || prepared[mediaMessageKey].mimetype || (mediaField === 'image' ? 'image/png' : 'video/mp4'),
                        };
                    } else {
                        throw new Error(`Baileys did not prepare carousel ${mediaField} media`);
                    }
                } catch (error) {
                    throw new Error(`Failed to prepare carousel ${mediaField} media: ${error.message}`);
                }
            }

            return card;
        }));

        return generateWAMessageFromContent(
            jid,
            {
                ...this._extraPayload,
                interactiveMessage: {
                    header: { hasMediaAttachment: false },
                    body: { text: this._body },
                    footer: { text: this._footer },
                    contextInfo: this._contextInfo,
                    carouselMessage: { cards },
                },
            },
            { ...options }
        );
    }

    async send(jid, { fallbackText, ...options } = {}) {
        try {
            const msg = await this.build(jid, options);
            await this.#client.relayMessage(msg.key.remoteJid, msg.message, {
                messageId: msg.key.id,
                additionalNodes: [{
                    tag: 'biz',
                    attrs: {},
                    content: [{
                        tag: 'interactive',
                        attrs: { type: 'native_flow', v: '1' },
                        content: [{ tag: 'native_flow', attrs: { v: '9', name: 'mixed' } }],
                    }],
                }],
                ...options,
            });
            return msg;
        } catch (error) {
            const text = fallbackText || [this._body, this._title, this._subtitle, this._footer].filter(Boolean).join('\n') || '⚠️ This message is not supported by your current WhatsApp version.';
            if (jid && this.#client?.sendMessage) {
                await this.#client.sendMessage(jid, { text }, { ...options });
                return null;
            }
            throw error;
        }
    }
}

class AIRichError extends Error {
    constructor(message, code, meta = {}) {
        super(message);
        this.name = 'AIRichError';
        this.code = code;
        Object.assign(this, meta);
    }
}

class ItemNotFoundError extends AIRichError {
    constructor(id, availableIds = []) {
        super(`Item id "${id}" not found`, 'ITEM_NOT_FOUND', { id, availableIds });
        this.name = 'ItemNotFoundError';
    }
}

class DuplicateIdError extends AIRichError {
    constructor(id) {
        super(`Item id "${id}" already exists`, 'DUPLICATE_ID', { id });
        this.name = 'DuplicateIdError';
    }
}

class AIRich extends BaseBuilder {
    #client;

    constructor(client, { dynamic = true, unsupportedTypeAlert = true } = {}) {
        if (!client) throw new Error('Socket is required');
        super();
        this.#client = client;
        this._contextInfo = {};
        this._submessages = [];
        this._sections = [];
        this._richResponseSources = [];
        this._nodes = [];
        this._idIndex = new Map();
        this._dynamic = !!dynamic;
        this._unsupportedTypeAlert = !!unsupportedTypeAlert;
        this._responseId = crypto.randomUUID();
        this._botResponseId = crypto.randomUUID();
        this._lastMessageKey = null;
    }

    loadFrom(msg) {
        const message = msg?.message ?? msg;
        const richResponse = message?.botForwardedMessage?.message?.richResponseMessage
            || message?.botForwardedMessage?.richResponseMessage
            || message?.richResponseMessage;
        if (!richResponse) throw new AIRichError('richResponseMessage not found', 'CONTENT_VALIDATION');

        const encoded = richResponse.unifiedResponse?.data;
        let sections = [];
        if (encoded) {
            try {
                sections = JSON.parse(Buffer.from(encoded, 'base64').toString('utf8')).sections || [];
            } catch {
                sections = [];
            }
        }

        const submessages = Array.isArray(richResponse.submessages) ? richResponse.submessages : [];
        this._nodes = [];
        const count = Math.max(sections.length, submessages.length);
        for (let index = 0; index < count; index++) {
            this._nodes.push({
                id: null,
                section: sections[index] ?? null,
                submessage: submessages[index] ?? null,
            });
        }
        this._contextInfo = richResponse.contextInfo || {};
        this._rebuildContent();
        return this;
    }

    _addContent(section, submessage, { id, replace, insertAt } = {}) {
        const nodeSectionCount = this._nodes.filter((node) => node.section).length;
        if (this._sections.length > nodeSectionCount) {
            const legacySections = this._sections.slice(nodeSectionCount);
            const legacyMessages = this._submessages.slice(this._nodes.filter((node) => node.submessage).length);
            legacySections.forEach((legacySection, index) => {
                this._nodes.push({ section: legacySection, submessage: legacyMessages[index] ?? null, id: null });
            });
        }
        const sections = section === undefined ? [] : (Array.isArray(section) ? section : [section]);
        if (sections.some((item) => !item || typeof item !== 'object')) {
            throw new TypeError('Section must be a plain object or array of plain objects');
        }
        if (!sections.length && submessage == null) throw new TypeError('Section or submessage is required');
        if (replace && insertAt) throw new AIRichError('replace and insertAt cannot be used together', 'CONTENT_VALIDATION');
        if (id && sections.length !== 1) throw new AIRichError('One id can only be assigned to one section', 'CONTENT_VALIDATION');
        if (id && this._idIndex.has(id) && replace !== id) throw new DuplicateIdError(id);

        const messages = submessage == null ? [] : (Array.isArray(submessage) ? submessage : [submessage]);
        const count = sections.length || messages.length;
        const nodes = Array.from({ length: count }, (_, index) => ({
            id: index === 0 ? id ?? null : null,
            section: sections[index] ?? null,
            submessage: messages.length === 1 ? messages[0] : messages[index] ?? null,
        }));

        if (replace) {
            const target = this._resolveNodeIndex(replace);
            if (nodes.length !== 1) throw new AIRichError('replace only supports one section', 'CONTENT_VALIDATION');
            if (!nodes[0].id) nodes[0].id = target.node.id;
            this._nodes.splice(target.index, 1, nodes[0]);
            this._rebuildContent();
            return this;
        }

        const insertIndex = insertAt ? this._resolveNodeIndex(insertAt).index + (Array.isArray(insertAt) && insertAt[1] < 0 ? 0 : 1) : this._nodes.length;
        this._nodes.splice(insertIndex, 0, ...nodes);
        this._rebuildContent();
        return this;
    }

    _rebuildContent() {
        this._sections = this._nodes.filter((node) => node.section).map((node) => node.section);
        this._submessages = this._nodes.filter((node) => node.submessage).map((node) => node.submessage);
        this._idIndex = new Map(this._nodes.filter((node) => node.id).map((node) => [node.id, node]));
    }

    _resolveNodeIndex(target) {
        const id = Array.isArray(target) ? target[0] : target;
        const offset = Array.isArray(target) ? target[1] || 0 : 0;
        const node = this._idIndex.get(id);
        if (!node) throw new ItemNotFoundError(id, [...this._idIndex.keys()]);
        const baseIndex = this._nodes.indexOf(node);
        const index = baseIndex + offset;
        if (index < 0 || index >= this._nodes.length) throw new AIRichError('Target index is out of range', 'INVALID_TARGET');
        return { node: this._nodes[index], index };
    }

    hasId(id) { return this._idIndex.has(id); }
    getIds() { return [...this._idIndex.keys()]; }
    delete(target) {
        const resolved = this._resolveNodeIndex(target);
        this._nodes.splice(resolved.index, 1);
        this._rebuildContent();
        return this;
    }

    setResponseId(id) { this._responseId = String(id); return this; }
    refreshResponseId() { this._responseId = crypto.randomUUID(); return this; }
    setBotResponseId(id) { this._botResponseId = String(id); return this; }
    refreshBotResponseId() { this._botResponseId = crypto.randomUUID(); return this; }
    createAlert(type) { return this._unsupportedTypeAlert ? { messageType: 2, messageText: `[ UNSUPPORTED_TYPE - ${type}]` } : undefined; }

    static generateVerificationMetadata() {
        const signatureMaterial = Buffer.from(`NIXEL.MessageBuilderV${VERSION}-VerificationSignature.Metadata`);
        const certificateMaterial = Buffer.from(`NIXEL.MessageBuilderV${VERSION}-CertificateChain.Metadata`);
        const pad = (material, length) => Buffer.concat([
            material,
            crypto.randomBytes(Math.max(0, length - material.length)),
        ]).subarray(0, length).toString('base64');

        return {
            proofs: [{
                version: 1,
                useCase: 1,
                signature: pad(signatureMaterial, 64),
                certificateChain: [
                    pad(certificateMaterial, 684),
                    pad(certificateMaterial, 892),
                ],
            }],
        };
    }

    get items() {
        return this._sections.flatMap((section) => {
            const viewModel = section?.view_model;
            return Array.isArray(viewModel?.primitives) ? viewModel.primitives : viewModel?.primitive ? [viewModel.primitive] : [];
        });
    }

    addSubmessage(submessage) {
        const items = Array.isArray(submessage) ? submessage : [submessage];
        for (const item of items) {
            if (typeof item !== 'object' || item === null || Array.isArray(item)) throw new TypeError('Submessage must be a plain object or array of plain objects');
        }
        return this._addContent(undefined, items);
    }

    addSection(section) {
        const items = Array.isArray(section) ? section : [section];
        for (const item of items) {
            if (typeof item !== 'object' || item === null || Array.isArray(item)) throw new TypeError('Section must be a plain object or array of plain objects');
        }
        return this._addContent(items);
    }

    text(text, options = {}) {
        return this.addText(text, options);
    }

    addText(text, { hyperlink = true, citation = true, latex = true, id, replace, insertAt } = {}) {
        if (typeof text !== 'string') throw new TypeError('Text must be a string');
        const { text: extractedText, inline_entities } = extractIE(text, { hyperlink, citation, latex });
        const section = AIRich.newLayout('Single', {
            text: extractedText,
            ...(inline_entities.length && { inline_entities }),
            __typename: 'GenAIMarkdownTextUXPrimitive',
        });
        return this._addContent(section, { messageType: 2, messageText: text }, { id, replace, insertAt });
    }

    addFOAText(text, { id, replace, insertAt } = {}) {
        if (typeof text !== 'string') throw new TypeError('Text must be a string');
        return this._addContent(AIRich.newLayout('Single', {
            text,
            __typename: 'FOATextPrimitive',
        }), { messageType: 2, messageText: text }, { id, replace, insertAt });
    }

    addMetadata(text, { id, replace, insertAt } = {}) {
        if (typeof text !== 'string') throw new TypeError('Text must be a string');
        return this._addContent(AIRich.newLayout('Single', {
            text,
            __typename: 'GenAIMetadataTextPrimitive',
        }), { messageType: 2, messageText: text }, { id, replace, insertAt });
    }

    addCode(language, code, { id, replace, insertAt } = {}) {
        if (typeof language !== 'string' || typeof code !== 'string') throw new TypeError('Language and code must be a string');
        const meta = AIRich.tokenizer(code, language);
        return this._addContent(AIRich.newLayout('Single', {
            language,
            code_blocks: meta.unified_codeBlock,
            __typename: 'GenAICodeUXPrimitive',
        }), { messageType: 5, codeMetadata: { codeLanguage: language, codeBlocks: meta.codeBlock } }, { id, replace, insertAt });
    }

    addTable(table, { hyperlink = true, citation = true, latex = true, id, replace, insertAt } = {}) {
        if (!Array.isArray(table)) throw new TypeError('Table must be an array');
        const meta = AIRich.toTableMetadata(table, { hyperlink, citation, latex });
        return this._addContent(AIRich.newLayout('Single', { rows: meta.unified_rows, __typename: 'GenATableUXPrimitive' }), { messageType: 4, tableMetadata: { title: meta.title, rows: meta.rows } }, { id, replace, insertAt });
    }

    addSource(sources = [], { id, replace, insertAt } = {}) {
        if (!(Array.isArray(sources) && (sources.every((item) => typeof item === 'string') || sources.every((item) => Array.isArray(item) && item.every((v) => typeof v === 'string'))))) {
            throw new TypeError('Sources must be a string array or an array of string arrays');
        }
        if (sources.every((item) => typeof item === 'string')) sources = [sources];
        const source = sources.map(([icon, url, text]) => ({
            source_type: 'THIRD_PARTY',
            source_display_name: text ?? '',
            source_subtitle: 'AI',
            source_url: url ?? '',
            favicon: {
                url: Toolkit.resolveMedia(this.#client, icon ?? '', 'image'),
                mime_type: 'image/jpeg',
                width: 16,
                height: 16,
            },
        }));
        return this._addContent(AIRich.newLayout('Single', { sources: source, __typename: 'GenAISearchResultPrimitive' }), this.createAlert('GenAISearchResultPrimitive'), { id, replace, insertAt });
    }

    addCompact({ title = '', subtitle = '', secondary_subtitle = '', image, entity_id = '', entity_url = '', entity_type = 1, action_type = 3, is_verified = false } = {}, { id, replace, insertAt } = {}) {
        const primitive = {
            title,
            subtitle,
            secondary_subtitle,
            ...(image ? { image: { url: image, mime_type: 'image/jpeg' } } : {}),
            entity_id,
            entity_url,
            entity_type,
            action_type,
            is_verified: Boolean(is_verified),
            __typename: 'GenAICompactEntityPrimitive',
        };

        return this._addContent(AIRich.newLayout('ActionRow', [primitive]), undefined, { id, replace, insertAt });
    }

    addReels(reelsItems = [], { id, replace, insertAt } = {}) {
        if (!(reelsItems && typeof reelsItems === 'object' && !Array.isArray(reelsItems) || (Array.isArray(reelsItems) && reelsItems.every((item) => item && typeof item === 'object' && !Array.isArray(item))))) {
            throw new TypeError('Reels items must be an object or an array of objects');
        }
        if (!Array.isArray(reelsItems)) reelsItems = [reelsItems];
        const reels = reelsItems.map((item) => ({
            ...item,
            _avatar: Toolkit.resolveMedia(this.#client, item.profileIconUrl ?? item.profile_url ?? item.profile ?? '', 'image'),
            _thumbnail: Toolkit.resolveMedia(this.#client, item.thumbnailUrl ?? item.thumbnail ?? '', 'image'),
        }));
        const submessage = {
            messageType: 9,
            contentItemsMetadata: {
                contentType: 1,
                itemsMetadata: reels.map((item) => ({
                    reelItem: {
                        title: item.username ?? '',
                        profileIconUrl: item._avatar,
                        thumbnailUrl: item._thumbnail,
                        videoUrl: item.videoUrl ?? item.url ?? '',
                    },
                })),
            },
        };
        reels.forEach((item, idx) => {
            this._richResponseSources.push({
                provider: 'NIXEL',
                thumbnailCDNURL: item._thumbnail,
                sourceProviderURL: item.videoUrl ?? item.url ?? '',
                sourceQuery: '',
                faviconCDNURL: item._avatar,
                citationNumber: idx + 1,
                sourceTitle: item.username ?? '',
            });
        });
        return this._addContent(AIRich.newLayout('HScroll', reels.map((item) => ({
            reels_url: item.videoUrl ?? item.url ?? '',
            thumbnail_url: item._thumbnail,
            creator: item.username ?? item.title ?? '',
            avatar_url: item._avatar,
            reels_title: item.reels_title ?? item.title ?? '',
            likes_count: item.likes_count ?? item.like ?? 0,
            shares_count: item.shares_count ?? item.share ?? 0,
            view_count: item.view_count ?? item.view ?? 0,
            reel_source: item.reel_source ?? item.source ?? 'IG',
            is_verified: !!(item.is_verified || item.verified),
            __typename: 'GenAIReelPrimitive',
        }))), submessage, { id, replace, insertAt });
    }

    addImage(imageUrl, { resolveUrl = false, width, height, status = 'READY', update_text, id, replace, insertAt } = {}) {
        if (!(typeof imageUrl === 'string' || Buffer.isBuffer(imageUrl) || (Array.isArray(imageUrl) && imageUrl.every((v) => typeof v === 'string' || Buffer.isBuffer(v))))) {
            throw new TypeError('imageUrl must be string | buffer | array of string/buffer');
        }
        const list = Array.isArray(imageUrl)
            ? imageUrl.map((v) => {
                const url = Toolkit.resolveMedia(this.#client, v, 'image', { resolveUrl });
                return { imagePreviewUrl: url, imageHighResUrl: url, sourceUrl: url };
            })
            : (() => {
                const url = Toolkit.resolveMedia(this.#client, imageUrl, 'image', { resolveUrl });
                return [{ imagePreviewUrl: url, imageHighResUrl: url, sourceUrl: url }];
            })();
        const sections = list.map(({ imagePreviewUrl }) => AIRich.newLayout('Single', {
                media: { url: imagePreviewUrl, mime_type: 'image/png' },
                imagine_type: 'IMAGE',
                status: { status, update_text },
                __typename: 'GenAIImaginePrimitive',
            }));
        return this._addContent(sections, { messageType: 1, gridImageMetadata: { gridImageUrl: { imagePreviewUrl: list[0]?.imagePreviewUrl }, imageUrls: list } }, { id, replace, insertAt });
    }

    addVideo(videoUrl, { autoFill = true, status = 'READY', estimatedTime, id, replace, insertAt } = {}) {
        const isObjectVideo = (v) => v && typeof v === 'object' && v.url;
        const isValidPrimitive = typeof videoUrl === 'string' || Buffer.isBuffer(videoUrl) || isObjectVideo(videoUrl) || (Array.isArray(videoUrl) && videoUrl.every((v) => typeof v === 'string' || Buffer.isBuffer(v) || isObjectVideo(v)));
        if (!isValidPrimitive) throw new TypeError('videoUrl must be string | buffer | object | array');
        const items = Array.isArray(videoUrl) ? videoUrl : [videoUrl];
        const sections = items.map((item) => {
            const isObject = isObjectVideo(item);
            const url = isObject ? Toolkit.resolveMedia(this.#client, item.url ?? '', 'video') : Toolkit.resolveMedia(this.#client, item, 'video');
            const bufferPromise = autoFill ? Promise.resolve(url).then((u) => Toolkit.fetchBuffer(u)) : null;
            const fileLength = isObject && item.file_length != null ? item.file_length : autoFill ? bufferPromise.then((b) => b?.length ?? 0) : 0;
            const duration = isObject && item.duration != null ? item.duration : autoFill ? bufferPromise.then((b) => Toolkit.getMp4Duration(b, { silent: true })) : 0;
            const thumbnail = isObject && item.thumbnail ? Toolkit.resolveMedia(this.#client, item.thumbnail, 'image', { result: 'base64', resize: true, width: 300, height: 300 }) : autoFill ? bufferPromise ? bufferPromise.then((b) => Toolkit.getMp4Preview(b, { time: 0, result: 'base64' })) : null : null;
            return AIRich.newLayout('Single', {
                media: { url, mime_type: isObject ? (item.mime_type ?? 'video/mp4') : 'video/mp4', file_length: fileLength, duration },
                imagine_type: 'ANIMATE',
                status: { status, estimated_completion_time: estimatedTime != null ? Math.floor((Date.now() + estimatedTime) / 1000) : undefined },
                thumbnail: { raw_media: thumbnail },
                __typename: 'GenAIImaginePrimitive',
            });
        });
        return this._addContent(sections, this.createAlert('GenAIImaginePrimitive (ANIMATE)'), { id, replace, insertAt });
    }

    addProduct(data = {}, { id, replace, insertAt } = {}) {
        if (!((data && typeof data === 'object' && !Array.isArray(data)) || (Array.isArray(data) && data.every((item) => item && typeof item === 'object' && !Array.isArray(item))))) {
            throw new TypeError('Product items must be an object or an array of objects');
        }
        const items = Array.isArray(data) ? data : [data];
        const product = items.map((item) => ({
            title: item.title,
            brand: item.brand,
            price: item.price,
            sale_price: item.sale_price,
            product_url: item.product_url ?? item.url,
            image: { url: Toolkit.resolveMedia(this.#client, item.image_url ?? item.image, 'image') },
            additional_images: [{ url: Toolkit.resolveMedia(this.#client, item.icon_url ?? item.icon, 'image') }],
            __typename: 'GenAIProductItemCardPrimitive',
        }));
        return this._addContent(AIRich.newLayout(Array.isArray(data) ? 'HScroll' : 'Single', Array.isArray(data) ? product : product[0]), this.createAlert('GenAIProductItemCardPrimitive'), { id, replace, insertAt });
    }

    addPost(data = {}, { id, replace, insertAt } = {}) {
        if (!((data && typeof data === 'object' && !Array.isArray(data)) || (Array.isArray(data) && data.every((item) => item && typeof item === 'object' && !Array.isArray(item))))) {
            throw new TypeError('Post items must be an object or an array of objects');
        }
        const posts = Array.isArray(data) ? data : [data];
        const primitives = posts.map((p) => ({
            title: p.title ?? '',
            subtitle: p.subtitle ?? '',
            username: p.username ?? '',
            profile_picture_url: Toolkit.resolveMedia(this.#client, p.profile_picture_url ?? p.profile_url ?? p.profile ?? '', 'image'),
            is_verified: !!(p.is_verified || p.verified),
            thumbnail_url: Toolkit.resolveMedia(this.#client, p.thumbnail_url ?? p.thumbnail ?? '', 'image'),
            post_caption: p.post_caption ?? p.caption ?? '',
            likes_count: p.likes_count ?? p.like ?? 0,
            comments_count: p.comments_count ?? p.comment ?? 0,
            shares_count: p.shares_count ?? p.share ?? 0,
            post_url: p.post_url ?? p.url ?? '',
            post_deeplink: p.post_deeplink ?? p.deeplink ?? '',
            source_app: p.source_app || p.source || 'INSTAGRAM',
            footer_label: p.footer_label ?? p.footer ?? '',
            footer_icon: Toolkit.resolveMedia(this.#client, p.footer_icon ?? p.icon ?? '', 'image'),
            is_carousel: posts.length > 1,
            orientation: p.orientation ?? 'LANDSCAPE',
            post_type: p.post_type ?? 'VIDEO',
            __typename: 'GenAIPostPrimitive',
        }));
        return this._addContent(AIRich.newLayout('HScroll', primitives), this.createAlert('GenAIPostPrimitive'), { id, replace, insertAt });
    }

    addTip(text, { id, replace, insertAt } = {}) {
        if (typeof text !== 'string') throw new TypeError('Text must be a string');
        return this._addContent(AIRich.newLayout('Single', { text: `ⓘ ${text}`, __typename: 'GenAIMetadataTextPrimitive' }), { messageType: 2, messageText: text }, { id, replace, insertAt });
    }

    addWidget(data = {}, { layout, id, replace, insertAt } = {}) {
        if (!((data && typeof data === 'object' && !Array.isArray(data)) ||
            (Array.isArray(data) && data.every((item) => item && typeof item === 'object' && !Array.isArray(item))))) {
            throw new TypeError('Widget must be an object or an array of objects');
        }

        const isArray = Array.isArray(data);
        const items = isArray ? data : [data];
        const widgets = items.map((item) => ({
            __typename: 'GenAI3PExtWidgetPrimitive',
            header: {
                __typename: 'GenAI3PExtWidgetStandardHeader',
                title: item.title ?? '',
                ...(item.header ?? {}),
            },
            body: {
                __typename: 'GenAI3PExtCalendarEventList',
                sections: item.sections ?? [],
                ctas: (item.actions ?? []).map((action) => ({
                    __typename: 'GenAI3PExtWidgetCTA',
                    label: action.label ?? '',
                    state: action.state ?? 'PENDING',
                    kind: action.kind ?? 'OTHER',
                    tool_call_id: action.tool_call_id ?? action.id ?? '',
                    ...(action.toast ? {
                        toast: {
                            __typename: 'GenAI3PExtWidgetToast',
                            label: action.toast.label ?? action.label ?? '',
                        },
                    } : {}),
                })),
                ...(item.body ?? {}),
            },
        }));

        return this._addContent(AIRich.newLayout(
            layout ?? (isArray ? 'HScroll' : 'Single'),
            isArray ? widgets : widgets[0],
        ), this.createAlert('GenAI3PExtWidgetStandardHeader'), { id, replace, insertAt });
    }

    addFooterAction(data, { layout, id, replace, insertAt } = {}) {
        if (!((data && typeof data === 'object' && !Array.isArray(data)) ||
            (Array.isArray(data) && data.every((item) => item && typeof item === 'object' && !Array.isArray(item))))) {
            throw new TypeError('Footer action must be an object or an array of objects');
        }

        const isArray = Array.isArray(data);
        const items = isArray ? data : [data];
        const actions = items.map((item) => ({
            __typename: 'GenAIFooterActionPrimitive',
            cta_text: item.text ?? item.cta_text ?? '',
            cta_type: item.type ?? item.cta_type ?? 'OPEN_URL',
            cta_url: item.url ?? item.cta_url ?? '',
        }));

        return this._addContent(AIRich.newLayout(
            layout ?? (isArray ? 'HScroll' : 'Single'),
            isArray ? actions : actions[0],
        ), this.createAlert('GenAIFooterActionPrimitive'), { id, replace, insertAt });
    }

    addSuggest(suggestion, { scroll = true, layout, id, replace, insertAt } = {}) {
        if (!(typeof suggestion === 'string' || (Array.isArray(suggestion) && suggestion.every((v) => typeof v === 'string')))) throw new TypeError('Suggestion must be a string or array of strings');
        const suggest = Array.isArray(suggestion)
            ? suggestion.map((text) => ({ prompt_text: text, prompt_type: 'SUGGESTED_PROMPT', __typename: 'GenAIFollowUpSuggestionPillPrimitive' }))
            : [{ prompt_text: suggestion, prompt_type: 'SUGGESTED_PROMPT', __typename: 'GenAIFollowUpSuggestionPillPrimitive' }];
        const type = layout ?? (suggest.length === 1 ? 'Single' : scroll ? 'HScroll' : 'ActionRow');
        return this._addContent(AIRich.newLayout(type, type === 'Single' ? suggest[0] : suggest, { __typename: 'GenAIUnifiedResponseSection' }), this.createAlert('GenAIFollowUpSuggestionPillPrimitive'), { id, replace, insertAt });
    }

    async build(jid, { forwarded = true, notification = false, includesUnifiedResponse = true, includesSubmessages = true, quoted, quotedParticipant, messageId, ...options } = {}) {
        const forward = forwarded ? {
            forwardingScore: 1,
            isForwarded: true,
            forwardedAiBotMessageInfo: { botJid: '0@bot' },
            forwardOrigin: 4,
        } : {};
        const notif = notification ? {
            sessionTransparencyMetadata: {
                disclaimerText: '~ Ahmad tumbuh kembang',
                hcaId: `hca_${Date.now()}`,
                sessionTransparencyType: 1,
            },
        } : {};
        const qObj = quoted ? {
            stanzaId: quoted?.key?.id || quoted?.id,
            participant: quotedParticipant || quoted?.key?.participant || quoted?.key?.remoteJid,
            quotedType: 0,
            quotedMessage: typeof quoted === 'object' && quoted !== null ? (quoted.message ?? quoted) : undefined,
        } : {};
        const sections = this._footer
            ? [...(await waitAllPromises(this._sections)), AIRich.newLayout('Single', { text: this._footer, __typename: 'GenAIMetadataTextPrimitive' })]
            : [...(await waitAllPromises(this._sections))];
        if (!jid) throw new Error('JID is required');
        if (this._dynamic) {
            this.refreshResponseId();
            this.refreshBotResponseId();
        }
        return generateWAMessageFromContent(jid, {
            messageContextInfo: {
                messageSecret: crypto.randomBytes(32).toString('base64'),
                deviceListMetadata: {},
                deviceListMetadataVersion: 2,
                botMetadata: {
                    messageDisclaimerText: this._title,
                    richResponseSourcesMetadata: { sources: this._richResponseSources },
                    botResponseId: this._botResponseId,
                    verificationMetadata: AIRich.generateVerificationMetadata(),
                    ...notif,
                },
            },
            ...this._extraPayload,
            botForwardedMessage: {
                message: {
                    richResponseMessage: {
                        messageType: 1,
                        submessages: includesSubmessages ? await waitAllPromises(this._submessages) : [],
                        unifiedResponse: { data: includesUnifiedResponse ? Buffer.from(JSON.stringify({ response_id: this._responseId, sections })).toString('base64') : '' },
                        contextInfo: { ...forward, ...qObj, ...this._contextInfo },
                    },
                },
            },
        }, { messageId: messageId || crypto.randomUUID(), ...options });
    }

    async buildEdit(targetJid, targetId, { msg, messageId, ...options } = {}) {
        const editedMessage = msg || (await this.build(targetJid, options)).message;
        return generateWAMessageFromContent(targetJid, {
            botForwardedMessage: {
                message: {
                    protocolMessage: {
                        key: { remoteJid: targetJid, fromMe: true, id: targetId },
                        type: 14,
                        editedMessage,
                    },
                },
            },
        }, { messageId: messageId || crypto.randomUUID(), ...options });
    }

    async sendEdit(jid, id, { msg, messageId, additionalNodes = [], ...options } = {}) {
        const targetJid = jid || this._lastMessageKey?.remoteJid;
        const targetId = id || this._lastMessageKey?.id;
        if (!targetJid || !targetId) throw new Error('JID and message id are required');
        const edit = await this.buildEdit(targetJid, targetId, { msg, messageId, ...options });
        await this.#client.relayMessage(targetJid, edit.message, { messageId: edit.key.id, additionalNodes });
        return edit;
    }

    async send(jid, { forwarded = true, notification = false, includesUnifiedResponse = true, includesSubmessages = true, bypassDownload = true, fallbackText, ...options } = {}) {
        try {
            const msg = await this.build(jid, { forwarded, notification, includesUnifiedResponse, includesSubmessages, ...options });
            await this.#client.relayMessage(jid, msg.message, {
                messageId: msg.key.id,
                additionalNodes: [{
                    tag: 'biz',
                    attrs: {},
                    content: [{
                        tag: 'interactive',
                        attrs: { type: 'native_flow', v: '1' },
                        content: [{ tag: 'native_flow', attrs: { v: '9', name: 'mixed' } }],
                    }],
                }],
                ...options,
            });
            if (includesUnifiedResponse && bypassDownload) {
                await this.sendEdit(jid, msg.key.id, { msg: msg.message });
            }
            this._lastMessageKey = msg.key;
            return msg;
        } catch (error) {
            const text = fallbackText || [this._title, this._subtitle, this._body, this._footer].filter(Boolean).join('\n') || '⚠️ This message is not supported by your current WhatsApp version.';
            if (jid && this.#client?.sendMessage) {
                await this.#client.sendMessage(jid, { text }, { ...options });
                return null;
            }
            throw error;
        }
    }

    static tokenizer(code, lang = 'javascript') {
        const keywordsMap = {
            javascript: new Set(['break', 'case', 'catch', 'continue', 'debugger', 'delete', 'do', 'else', 'finally', 'for', 'function', 'if', 'in', 'instanceof', 'new', 'return', 'switch', 'this', 'throw', 'try', 'typeof', 'var', 'void', 'while', 'with', 'true', 'false', 'null', 'undefined', 'class', 'const', 'let', 'super', 'extends', 'export', 'import', 'yield', 'static', 'constructor', 'async', 'await', 'get', 'set']),
            typescript: new Set(['abstract', 'any', 'as', 'asserts', 'bigint', 'boolean', 'declare', 'enum', 'implements', 'infer', 'interface', 'is', 'keyof', 'module', 'namespace', 'never', 'readonly', 'require', 'number', 'object', 'override', 'private', 'protected', 'public', 'satisfies', 'string', 'symbol', 'type', 'unknown', 'using', 'from', 'break', 'case', 'catch', 'continue', 'do', 'else', 'finally', 'for', 'function', 'if', 'new', 'return', 'switch', 'this', 'throw', 'try', 'var', 'void', 'while', 'class', 'const', 'let', 'extends', 'import', 'export', 'async', 'await']),
            python: new Set(['False', 'None', 'True', 'and', 'as', 'assert', 'async', 'await', 'break', 'class', 'continue', 'def', 'del', 'elif', 'else', 'except', 'finally', 'for', 'from', 'global', 'if', 'import', 'in', 'is', 'lambda', 'nonlocal', 'not', 'or', 'pass', 'raise', 'return', 'try', 'while', 'with', 'yield']),
            java: new Set(['abstract', 'assert', 'boolean', 'break', 'byte', 'case', 'catch', 'char', 'class', 'const', 'continue', 'default', 'do', 'double', 'else', 'enum', 'extends', 'final', 'finally', 'float', 'for', 'goto', 'if', 'implements', 'import', 'instanceof', 'int', 'interface', 'long', 'native', 'new', 'package', 'private', 'protected', 'public', 'return', 'short', 'static', 'strictfp', 'super', 'switch', 'synchronized', 'this', 'throw', 'throws', 'transient', 'try', 'void', 'volatile', 'while']),
            golang: new Set(['break', 'case', 'chan', 'const', 'continue', 'default', 'defer', 'else', 'fallthrough', 'for', 'func', 'go', 'goto', 'if', 'import', 'interface', 'map', 'package', 'range', 'return', 'select', 'struct', 'switch', 'type', 'var']),
            c: new Set(['auto', 'break', 'case', 'char', 'const', 'continue', 'default', 'do', 'double', 'else', 'enum', 'extern', 'float', 'for', 'goto', 'if', 'int', 'long', 'register', 'return', 'short', 'signed', 'sizeof', 'static', 'struct', 'switch', 'typedef', 'union', 'unsigned', 'void', 'volatile', 'while']),
            cpp: new Set(['alignas', 'alignof', 'and', 'auto', 'bool', 'break', 'case', 'catch', 'class', 'const', 'constexpr', 'continue', 'delete', 'do', 'double', 'else', 'enum', 'explicit', 'export', 'extern', 'false', 'float', 'for', 'friend', 'if', 'inline', 'int', 'long', 'mutable', 'namespace', 'new', 'noexcept', 'nullptr', 'operator', 'private', 'protected', 'public', 'return', 'short', 'signed', 'sizeof', 'static', 'struct', 'switch', 'template', 'this', 'throw', 'true', 'try', 'typedef', 'typename', 'union', 'unsigned', 'using', 'virtual', 'void', 'while']),
            php: new Set(['abstract', 'and', 'array', 'as', 'break', 'callable', 'case', 'catch', 'class', 'clone', 'const', 'continue', 'declare', 'default', 'do', 'echo', 'else', 'elseif', 'empty', 'enddeclare', 'endfor', 'endforeach', 'endif', 'endswitch', 'endwhile', 'extends', 'final', 'finally', 'fn', 'for', 'foreach', 'function', 'global', 'goto', 'if', 'implements', 'include', 'include_once', 'instanceof', 'interface', 'match', 'namespace', 'new', 'null', 'or', 'private', 'protected', 'public', 'require', 'require_once', 'return', 'static', 'switch', 'throw', 'trait', 'try', 'use', 'var', 'while', 'yield']),
            rust: new Set(['as', 'break', 'const', 'continue', 'crate', 'else', 'enum', 'extern', 'false', 'fn', 'for', 'if', 'impl', 'in', 'let', 'loop', 'match', 'mod', 'move', 'mut', 'pub', 'ref', 'return', 'self', 'Self', 'static', 'struct', 'super', 'trait', 'true', 'type', 'unsafe', 'use', 'where', 'while']),
            html: new Set(['html', 'head', 'body', 'div', 'span', 'p', 'a', 'img', 'video', 'audio', 'script', 'style', 'link', 'meta', 'form', 'input', 'button', 'table', 'tr', 'td', 'th', 'ul', 'ol', 'li', 'section', 'article', 'header', 'footer', 'nav', 'main']),
            bash: new Set(['if', 'then', 'else', 'elif', 'fi', 'for', 'while', 'do', 'done', 'case', 'esac', 'function', 'in', 'select', 'until', 'break', 'continue', 'return', 'export', 'readonly', 'local', 'declare']),
            markdown: new Set(['#', '##', '###', '####', '#####', '######']),
        };
        if (!lang || lang === 'txt' || lang === 'text' || lang === 'plaintext') {
            return { codeBlock: [{ codeContent: code, highlightType: 0 }], unified_codeBlock: [{ content: code, type: 'DEFAULT' }] };
        }
        const TYPE_MAP = { 0: 'DEFAULT', 1: 'KEYWORD', 2: 'METHOD', 3: 'STR', 4: 'NUMBER', 5: 'COMMENT' };
        const keywords = keywordsMap[lang.toLowerCase()] || new Set();
        const tokens = [];
        let i = 0;
        const push = (content, type) => {
            if (!content) return;
            const last = tokens[tokens.length - 1];
            if (last && last.highlightType === type) last.codeContent += content;
            else tokens.push({ codeContent: content, highlightType: type });
        };
        const isIdentifier = (char) => {
            switch (lang.toLowerCase()) {
                case 'css': return /[a-zA-Z0-9_$-]/.test(char);
                case 'html': return /[a-zA-Z0-9_$:-]/.test(char);
                default: return /[a-zA-Z0-9_$]/.test(char);
            }
        };
        while (i < code.length) {
            const c = code[i];
            if (/\s/.test(c)) {
                let s = i;
                while (i < code.length && /\s/.test(code[i])) i++;
                push(code.slice(s, i), 0);
                continue;
            }
            if ((c === '/' && code[i + 1] === '/') || (c === '#' && ['python', 'bash'].includes(lang))) {
                let s = i;
                while (i < code.length && code[i] !== '\n') i++;
                push(code.slice(s, i), 5);
                continue;
            }
            if (c === '"' || c === "'" || c === '`') {
                let s = i;
                const q = c;
                i++;
                while (i < code.length) {
                    if (code[i] === '\\' && i + 1 < code.length) i += 2;
                    else if (code[i] === q) { i++; break; }
                    else i++;
                }
                push(code.slice(s, i), 3);
                continue;
            }
            if (/[0-9]/.test(c)) {
                let s = i;
                while (i < code.length && /[0-9._]/.test(code[i])) i++;
                push(code.slice(s, i), 4);
                continue;
            }
            if (/[a-zA-Z_$]/.test(c)) {
                let s = i;
                while (i < code.length && isIdentifier(code[i])) i++;
                const word = code.slice(s, i);
                let type = 0;
                if (keywords.has(word)) type = 1;
                else if (lang === 'css') {
                    let j = i;
                    while (j < code.length && /\s/.test(code[j])) j++;
                    if (code[j] === ':') type = 1;
                } else if (lang === 'html') {
                    let p = s - 1;
                    while (p >= 0 && /\s/.test(code[p])) p--;
                    if (code[p] === '<' || (code[p] === '/' && code[p - 1] === '<')) type = 1;
                }
                if (type === 0) {
                    let j = i;
                    while (j < code.length && /\s/.test(code[j])) j++;
                    if (code[j] === '(') type = 2;
                }
                push(word, type);
                continue;
            }
            push(c, 0);
            i++;
        }
        return {
            codeBlock: tokens,
            unified_codeBlock: tokens.map((t) => ({ content: t.codeContent, type: TYPE_MAP[t.highlightType] })),
        };
    }

    static toTableMetadata(arr, { hyperlink = true, citation = true, latex = true } = {}) {
        if (!Array.isArray(arr) || !arr.every((row) => Array.isArray(row) && row.every((cell) => typeof cell === 'string'))) throw new TypeError('Table must be a nested array of strings');
        const [header, ...rows] = arr;
        const maxLen = Math.max(header.length, ...rows.map((r) => r.length));
        const normalize = (r) => [...r, ...Array(maxLen - r.length).fill('')];
        const unifiedRows = [{ is_header: true, cells: normalize(header) }, ...rows.map((r) => ({ is_header: false, cells: normalize(r) }))].map((row) => {
            const markdownCells = row.cells.map((cell) => {
                const extracted = extractIE(cell, { hyperlink, citation, latex });
                return { text: extracted.text, ...(extracted.inline_entities.length ? { inline_entities: extracted.inline_entities } : {}) };
            });
            return { ...row, ...(markdownCells.some((c) => c.inline_entities?.length) ? { markdown_cells: markdownCells } : {}) };
        });
        const rowsMeta = unifiedRows.map((r) => ({ items: r.cells, ...(r.is_header ? { isHeading: true } : {}) }));
        return { title: '', rows: rowsMeta, unified_rows: unifiedRows };
    }

    static newLayout(name, data, extra = {}) {
        return {
            ...extra,
            view_model: {
                [Array.isArray(data) ? 'primitives' : 'primitive']: data,
                __typename: `GenAI${name}LayoutViewModel`,
            },
        };
    }
}

function createCtx(sock, chatId, msg, extra = {}) {
    const resolvedChatId = chatId || msg?.key?.remoteJid || msg?.chatId;
    const resolvedSenderId = msg?.key?.participant || msg?.key?.remoteJid || msg?.senderId;
    const message = msg?.message || {};
    const messageType = Object.keys(message)[0] || '';
    const content = message[messageType] || {};

    const text = typeof extra.text === 'string'
        ? extra.text
        : content.conversation || content.extendedTextMessage?.text || content.imageMessage?.caption || content.videoMessage?.caption || content.documentMessage?.caption || '';

    const mentionedJid = Array.isArray(content?.contextInfo?.mentionedJid) ? content.contextInfo.mentionedJid : [];
    const quotedMessage = content?.contextInfo?.quotedMessage || null;
    const quoted = quotedMessage
        ? {
              sender: content?.contextInfo?.participant || resolvedChatId,
              message: quotedMessage,
              body: quotedMessage.conversation || quotedMessage.extendedTextMessage?.text || quotedMessage.imageMessage?.caption || quotedMessage.videoMessage?.caption || quotedMessage.documentMessage?.caption || '',
              download: async () => null,
          }
        : null;

    const args = Array.isArray(extra.args) ? extra.args : [];
    const commandName = extra.command || String(text.trim().split(/\s+/)[0] || '').replace(/^\./, '').toLowerCase();

    const ctx = {
        sock,
        chatId: resolvedChatId,
        senderId: resolvedSenderId,
        msg,
        _msg: msg,
        core: sock,
        text,
        args,
        quoted,
        mentionedJid,
        used: {
            prefix: extra.prefix || '.',
            command: commandName,
            input: text,
        },
        ...extra,
        sendMessage: async (targetChatId = resolvedChatId, content, options = {}) => {
            try {
                const resolvedTarget = targetChatId || resolvedChatId;
                if (typeof content === 'string') {
                    return await sock?.sendMessage?.(resolvedTarget, { text: content }, options);
                }
                return await sock?.sendMessage?.(resolvedTarget, content, options);
            } catch (error) {
                console.error('ctx.sendMessage failed:', error);
                return null;
            }
        },
        reply: async (content, options = {}) => {
            try {
                const replyOptions = { quoted: msg, ...(options || {}) };
                if (typeof content === 'string') {
                    return await sock?.sendMessage?.(resolvedChatId, { text: content }, replyOptions);
                }
                return await sock?.sendMessage?.(resolvedChatId, content, replyOptions);
            } catch (error) {
                console.error('ctx.reply failed:', error);
                return null;
            }
        },
        send: async (content, options = {}) => ctx.reply(content, options),
    };

    return ctx;
}

function generateMessageSourceCode({
    title = 'MICKEY BOT',
    subtitle = 'Message Builder',
    body = 'Hello from MICKEY',
    footer = 'Generated by MICKEY',
    buttons = [
        { label: 'Open Menu', id: '.menu' },
        { label: 'AI Help', id: '.ai' },
    ],
} = {}) {
    const lines = [];
    lines.push("const { ButtonV2 } = require('./lib/messageBuilder');");
    lines.push('');
    lines.push('const builder = new ButtonV2(sock)');
    lines.push(`    .setTitle(${JSON.stringify(title)})`);
    lines.push(`    .setSubtitle(${JSON.stringify(subtitle)})`);
    lines.push(`    .setBody(${JSON.stringify(body)})`);
    lines.push(`    .setFooter(${JSON.stringify(footer)})`);

    buttons.forEach((button) => {
        lines.push(`    .addButton(${JSON.stringify(button.label)}, ${JSON.stringify(button.id)})`);
    });

    lines.push('');
    lines.push('await builder.send(chatId, { quoted: msg });');

    return ['```js', ...lines, '```'].join('\n');
}

module.exports = {
    VERSION,
    Button,
    ButtonV2,
    Carousel,
    AIRich,
    Toolkit,
    generateMessageSourceCode,
    createCtx,
    extractIE,
};
