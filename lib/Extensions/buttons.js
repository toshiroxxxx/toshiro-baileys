/**
 * Toshiro-Baileys Extension: Interactive Buttons Layer
 * ------------------------------------------------------
 * WhatsApp removed server-side support for the legacy `buttonsMessage` /
 * `templateMessage` types for most accounts. The officially supported way
 * to send "buttons" today is via `interactiveMessage.nativeFlowMessage`,
 * which is what the WhatsApp client itself uses (quick replies, URL
 * buttons, call buttons, copy buttons, single/multi select lists).
 *
 * This module gives a friendly, typed API on top of that proto structure
 * so bot authors don't have to hand-build protobuf objects.
 *
 * NOTE: Because this depends on WhatsApp's own backend support for native
 * flow messages, behaviour can vary by account/region/WA version. Always
 * test on the target WhatsApp client build before relying on it in
 * production.
 */
import { generateWAMessageFromContent } from '../Utils/messages.js';
// NOTE: image/video/document headers are intentionally not exposed yet in
// this helper — building them correctly requires uploading the media via
// the socket's own `waUploadToServer` first. If you need a media header,
// build the `header` field manually on the object returned by
// `buildInteractiveButtonsContent` before sending it.
export const buildNativeFlowButton = (btn) => {
    switch (btn.type) {
        case 'reply':
            return {
                name: 'quick_reply',
                buttonParamsJson: JSON.stringify({ display_text: btn.text, id: btn.id })
            };
        case 'url':
            return {
                name: 'cta_url',
                buttonParamsJson: JSON.stringify({
                    display_text: btn.text,
                    url: btn.url,
                    merchant_url: btn.merchantUrl || btn.url
                })
            };
        case 'call':
            return {
                name: 'cta_call',
                buttonParamsJson: JSON.stringify({ display_text: btn.text, phone_number: btn.phoneNumber })
            };
        case 'copy':
            return {
                name: 'cta_copy',
                buttonParamsJson: JSON.stringify({ display_text: btn.text, copy_code: btn.copyCode })
            };
        case 'list':
            return {
                name: 'single_select',
                buttonParamsJson: JSON.stringify({
                    title: btn.text,
                    sections: btn.sections
                })
            };
        default: {
            const _exhaustive = btn;
            throw new Error(`Unsupported button type: ${JSON.stringify(_exhaustive)}`);
        }
    }
};
/**
 * WhatsApp's Multi-Device protocol requires specific binary XML nodes
 * (biz / interactive / native_flow, plus a bot node for 1:1 chats)
 * alongside the protobuf message for interactive/nativeFlow messages
 * (buttons, lists, carousels) to actually render on the client.
 */
export const buildInteractiveAdditionalNodes = (jid) => {
    const isGroupChat = jid.endsWith('@g.us');
    const additionalNodes = [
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
    ];
    if (!isGroupChat) {
        additionalNodes.push({ tag: 'bot', attrs: { biz_bot: '1' } });
    }
    return additionalNodes;
};
/**
 * Builds a raw WAMessageContent (`proto.IMessage`) containing an
 * `interactiveMessage` with a `nativeFlowMessage` of buttons. You can pass
 * this straight into `generateWAMessageFromContent` / `relayMessage`, or
 * just use `sendInteractiveButtons` below which does that for you.
 */
export const buildInteractiveButtonsContent = (opts) => {
    const nativeFlowButtons = opts.buttons.map(buildNativeFlowButton);
    const content = {
        viewOnceMessage: {
            message: {
                messageContextInfo: {
                    deviceListMetadataVersion: 2,
                    deviceListMetadata: {}
                },
                interactiveMessage: {
                    body: opts.text ? { text: opts.text } : undefined,
                    footer: opts.footer ? { text: opts.footer } : undefined,
                    header: opts.title || opts.subtitle
                        ? {
                            title: opts.title,
                            subtitle: opts.subtitle,
                            hasMediaAttachment: false
                        }
                        : undefined,
                    nativeFlowMessage: {
                        buttons: nativeFlowButtons,
                        messageVersion: 1
                    },
                    contextInfo: opts.contextInfo
                }
            }
        }
    };
    return content;
};
/**
 * High level helper: sends an interactive button message to `jid`.
 * Attach this once via `attachButtonSupport(sock)` and then call
 * `sock.sendInteractiveButtons(jid, opts)`.
 */
export const sendInteractiveButtons = async (
// minimal shape we need from the socket to avoid a circular import on WASocket
sock, jid, opts) => {
    const content = buildInteractiveButtonsContent(opts);
    const fullMsg = generateWAMessageFromContent(jid, content, {
        userJid: sock.user?.id,
        quoted: opts.quoted
    });
    await sock.relayMessage(jid, fullMsg.message, {
        messageId: fullMsg.key.id,
        additionalNodes: buildInteractiveAdditionalNodes(jid)
    });
    sock.ev.emit('messages.upsert', { messages: [fullMsg], type: 'append' });
    return fullMsg;
};
/**
 * Mutates a socket instance in place, adding `sendInteractiveButtons`,
 * `sendReplyButtons`, `sendListMessage`, `sendUrlButton` and
 * `sendCopyButton` convenience methods. Call this right after
 * `makeWASocket(...)`.
 */
export const attachButtonSupport = (sock) => {
    const extended = sock;
    extended.sendInteractiveButtons = (jid, opts) => sendInteractiveButtons(extended, jid, opts);
    extended.sendReplyButtons = (jid, text, buttons, opts = {}) => sendInteractiveButtons(extended, jid, {
        text,
        buttons: buttons.map(b => ({ type: 'reply', id: b.id, text: b.text })),
        ...opts
    });
    extended.sendListMessage = (jid, text, buttonText, sections, opts = {}) => sendInteractiveButtons(extended, jid, {
        text,
        buttons: [{ type: 'list', text: buttonText, sections }],
        ...opts
    });
    extended.sendUrlButton = (jid, text, url, buttonText = 'Open', opts = {}) => sendInteractiveButtons(extended, jid, {
        text,
        buttons: [{ type: 'url', text: buttonText, url }],
        ...opts
    });
    extended.sendCopyButton = (jid, text, copyCode, buttonText = 'Copy', opts = {}) => sendInteractiveButtons(extended, jid, {
        text,
        buttons: [{ type: 'copy', text: buttonText, copyCode }],
        ...opts
    });
    return extended;
};
//# sourceMappingURL=buttons.js.map
