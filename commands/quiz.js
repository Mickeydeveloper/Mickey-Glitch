const crypto = require('crypto');

function getQuizInput(message, args) {
    const messageText = message.message?.conversation
        || message.message?.extendedTextMessage?.text
        || message.message?.imageMessage?.caption
        || '';

    if (messageText) {
        return messageText.replace(/^[.!/][^\s]+\s*/, '').trim();
    }

    return Array.isArray(args) ? args.join(' ').trim() : String(args || '').trim();
}

async function quizCommand(sock, chatId, message, args = []) {
    const input = getQuizInput(message, args);
    const parts = input.split('|').map(part => part.trim());
    const question = parts.shift();
    const correctAnswer = parts.pop();
    const options = parts;

    if (!question || options.length < 2 || options.length > 12 || !correctAnswer) {
        return sock.sendMessage(chatId, {
            text: 'Matumizi: .quiz Swali | Chaguo 1 | Chaguo 2 | Jibu sahihi\nMfano: .quiz Mji mkuu wa Kenya? | Mombasa | Nairobi | Nairobi'
        }, { quoted: message });
    }

    const normalizedOptions = options.map(option => option.toLocaleLowerCase());
    if (normalizedOptions.some(option => !option) || new Set(normalizedOptions).size !== options.length) {
        return sock.sendMessage(chatId, {
            text: 'Chaguo lazima yawe tofauti na yasiwe tupu.'
        }, { quoted: message });
    }

    if (!options.some(option => option.toLocaleLowerCase() === correctAnswer.toLocaleLowerCase())) {
        return sock.sendMessage(chatId, {
            text: 'Jibu sahihi lazima liwe sawa na mojawapo ya chaguo.'
        }, { quoted: message });
    }

    try {
        const correctIndex = options.findIndex(
            option => option.toLocaleLowerCase() === correctAnswer.toLocaleLowerCase()
        );
        const quizData = {
            __typename: 'genaiunifiedresponse',
            response_id: crypto.randomUUID(),
            sections: [{
                __typename: 'genaiunifiedresponsesection',
                view_model: {
                    __typename: 'genaisinglelayoutviewmodel',
                    primitive: {
                        __typename: 'genaiquizprimitive',
                        title: 'Quick Quiz',
                        subject: 'Quiz',
                        questions: [{
                            __typename: 'genaiquizquestion',
                            question: {
                                __typename: 'genaistudymarkdowntext',
                                text: question
                            },
                            options: options.map(option => ({
                                __typename: 'genaistudymarkdowntext',
                                text: option
                            })),
                            correct_indices: [correctIndex],
                            explanation: {
                                __typename: 'genaistudymarkdowntext',
                                text: `Jibu sahihi: ${correctAnswer}`
                            }
                        }]
                    }
                }
            }]
        };

        const messageData = {
            botForwardedMessage: {
                message: {
                    richResponseMessage: {
                        messageType: 1,
                        unifiedResponse: {
                            data: Buffer.from(JSON.stringify(quizData)).toString('base64')
                        },
                        contextInfo: {
                            isForwarded: true,
                            forwardOrigin: 4
                        }
                    }
                }
            }
        };

        await sock.relayMessage(chatId, messageData, {});
    } catch (error) {
        console.error('[Quiz] Failed to send quiz:', error?.stack || error);
        await sock.sendMessage(chatId, {
            text: 'Quiz haikutumwa. Hakikisha Baileys inatumia `botForwardedMessage` na `richResponseMessage`.'
        }, { quoted: message });
    }
}

quizCommand.commandName = 'quiz';
quizCommand.description = 'Tengeneza quiz yenye jibu sahihi.';
quizCommand.category = 'FUN';

module.exports = quizCommand;