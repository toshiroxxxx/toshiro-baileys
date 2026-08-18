#!/data/data/com.termux/files/usr/bin/bash
set -e
echo "Applying carousel + buttons fix patch..."

mkdir -p $(dirname "src/Extensions/buttons.ts")
cat > "src/Extensions/buttons.ts" << 'TOSHIRO_EOF_MARKER'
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

import type { proto } from '../../WAProto/index.js'
import type { WAMessage, WAMessageContent } from '../Types/Message'
import { generateWAMessageFromContent } from '../Utils/messages'

export interface ReplyButton {
	type: 'reply'
	id: string
	text: string
}

export interface UrlButton {
	type: 'url'
	text: string
	url: string
	merchantUrl?: string
}

export interface CallButton {
	type: 'call'
	text: string
	phoneNumber: string
}

export interface CopyButton {
	type: 'copy'
	text: string
	copyCode: string
}

export interface ListRow {
	id: string
	title: string
	description?: string
}

export interface ListSection {
	title: string
	rows: ListRow[]
}

export interface ListButton {
	type: 'list'
	text: string
	sections: ListSection[]
}

export type ToshiroButton = ReplyButton | UrlButton | CallButton | CopyButton | ListButton

export interface InteractiveButtonOptions {
	/** Main message body text */
	text: string
	/** Optional header title (bold text above body) */
	title?: string
	/** Optional header subtitle */
	subtitle?: string
	/** Optional footer text (small grey text at bottom) */
	footer?: string
	/** The buttons to render */
	buttons: ToshiroButton[]
	/** Extra contextInfo (mentions, etc.) merged in as-is */
	contextInfo?: proto.IContextInfo
	/** Reply-quote an existing message, same as sock.sendMessage's `{ quoted }` option */
	quoted?: WAMessage
}

// NOTE: image/video/document headers are intentionally not exposed yet in
// this helper — building them correctly requires uploading the media via
// the socket's own `waUploadToServer` first. If you need a media header,
// build the `header` field manually on the object returned by
// `buildInteractiveButtonsContent` before sending it.

export const buildNativeFlowButton = (btn: ToshiroButton): proto.Message.InteractiveMessage.NativeFlowMessage.INativeFlowButton => {
	switch (btn.type) {
		case 'reply':
			return {
				name: 'quick_reply',
				buttonParamsJson: JSON.stringify({ display_text: btn.text, id: btn.id })
			}
		case 'url':
			return {
				name: 'cta_url',
				buttonParamsJson: JSON.stringify({
					display_text: btn.text,
					url: btn.url,
					merchant_url: btn.merchantUrl || btn.url
				})
			}
		case 'call':
			return {
				name: 'cta_call',
				buttonParamsJson: JSON.stringify({ display_text: btn.text, phone_number: btn.phoneNumber })
			}
		case 'copy':
			return {
				name: 'cta_copy',
				buttonParamsJson: JSON.stringify({ display_text: btn.text, copy_code: btn.copyCode })
			}
		case 'list':
			return {
				name: 'single_select',
				buttonParamsJson: JSON.stringify({
					title: btn.text,
					sections: btn.sections
				})
			}
		default: {
			const _exhaustive: never = btn
			throw new Error(`Unsupported button type: ${JSON.stringify(_exhaustive)}`)
		}
	}
}

/**
 * WhatsApp's Multi-Device protocol requires specific binary XML nodes
 * (biz / interactive / native_flow, plus a bot node for 1:1 chats)
 * alongside the protobuf message for interactive/nativeFlow messages
 * (buttons, lists, carousels) to actually render on the client. Without
 * these, relayMessage() succeeds silently but the recipient's WhatsApp
 * app drops the message entirely.
 */
const buildInteractiveAdditionalNodes = (jid: string) => {
	const isGroupChat = jid.endsWith('@g.us')
	const additionalNodes: any[] = [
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
	]
	if (!isGroupChat) {
		additionalNodes.push({ tag: 'bot', attrs: { biz_bot: '1' } })
	}
	return additionalNodes
}

/**
 * Builds a raw WAMessageContent (`proto.IMessage`) containing an
 * `interactiveMessage` with a `nativeFlowMessage` of buttons. You can pass
 * this straight into `generateWAMessageFromContent` / `relayMessage`, or
 * just use `sendInteractiveButtons` below which does that for you.
 *
 * Wrapped in `viewOnceMessage` — this is what makes WhatsApp actually
 * render `interactiveMessage` reliably across current app builds (a bare
 * top-level `interactiveMessage` is silently dropped by many clients).
 */
export const buildInteractiveButtonsContent = (opts: InteractiveButtonOptions): WAMessageContent => {
	const nativeFlowButtons = opts.buttons.map(buildNativeFlowButton)

	const content: WAMessageContent = {
		viewOnceMessage: {
			message: {
				messageContextInfo: {
					deviceListMetadataVersion: 2,
					deviceListMetadata: {}
				},
				interactiveMessage: {
					body: opts.text ? { text: opts.text } : undefined,
					footer: opts.footer ? { text: opts.footer } : undefined,
					header:
						opts.title || opts.subtitle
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
	}

	return content
}

/**
 * High level helper: sends an interactive button message to `jid`.
 * Attach this once via `attachButtonSupport(sock)` and then call
 * `sock.sendInteractiveButtons(jid, opts)`.
 */
export const sendInteractiveButtons = async (
	// minimal shape we need from the socket to avoid a circular import on WASocket
	sock: {
		relayMessage: (jid: string, message: proto.IMessage, options: any) => Promise<any>
		ev: { emit: (event: any, arg: any) => void }
		user?: { id: string }
	},
	jid: string,
	opts: InteractiveButtonOptions
): Promise<WAMessage> => {
	const content = buildInteractiveButtonsContent(opts)
	const fullMsg = generateWAMessageFromContent(jid, content, {
		userJid: sock.user?.id as string,
		quoted: opts.quoted
	})

	await sock.relayMessage(jid, fullMsg.message!, {
		messageId: fullMsg.key.id!,
		additionalNodes: buildInteractiveAdditionalNodes(jid)
	})
	sock.ev.emit('messages.upsert', { messages: [fullMsg], type: 'append' })

	return fullMsg
}

/**
 * Mutates a socket instance in place, adding `sendInteractiveButtons`,
 * `sendReplyButtons`, `sendListMessage`, `sendUrlButton` and
 * `sendCopyButton` convenience methods. Call this right after
 * `makeWASocket(...)`.
 */
export const attachButtonSupport = <T extends Record<string, any>>(sock: T) => {
	const extended = sock as T & {
		sendInteractiveButtons: (jid: string, opts: InteractiveButtonOptions) => Promise<WAMessage>
		sendReplyButtons: (
			jid: string,
			text: string,
			buttons: { id: string; text: string }[],
			opts?: Partial<InteractiveButtonOptions>
		) => Promise<WAMessage>
		sendListMessage: (
			jid: string,
			text: string,
			buttonText: string,
			sections: ListSection[],
			opts?: Partial<InteractiveButtonOptions>
		) => Promise<WAMessage>
		sendUrlButton: (
			jid: string,
			text: string,
			url: string,
			buttonText?: string,
			opts?: Partial<InteractiveButtonOptions>
		) => Promise<WAMessage>
		sendCopyButton: (
			jid: string,
			text: string,
			copyCode: string,
			buttonText?: string,
			opts?: Partial<InteractiveButtonOptions>
		) => Promise<WAMessage>
	}

	extended.sendInteractiveButtons = (jid, opts) => sendInteractiveButtons(extended as any, jid, opts)

	extended.sendReplyButtons = (jid, text, buttons, opts = {}) =>
		sendInteractiveButtons(extended as any, jid, {
			text,
			buttons: buttons.map(b => ({ type: 'reply', id: b.id, text: b.text })),
			...opts
		})

	extended.sendListMessage = (jid, text, buttonText, sections, opts = {}) =>
		sendInteractiveButtons(extended as any, jid, {
			text,
			buttons: [{ type: 'list', text: buttonText, sections }],
			...opts
		})

	extended.sendUrlButton = (jid, text, url, buttonText = 'Open', opts = {}) =>
		sendInteractiveButtons(extended as any, jid, {
			text,
			buttons: [{ type: 'url', text: buttonText, url }],
			...opts
		})

	extended.sendCopyButton = (jid, text, copyCode, buttonText = 'Copy', opts = {}) =>
		sendInteractiveButtons(extended as any, jid, {
			text,
			buttons: [{ type: 'copy', text: buttonText, copyCode }],
			...opts
		})

	return extended
}

TOSHIRO_EOF_MARKER
echo "wrote src/Extensions/buttons.ts"

mkdir -p $(dirname "src/Extensions/carousel.ts")
cat > "src/Extensions/carousel.ts" << 'TOSHIRO_EOF_MARKER'
/**
 * Toshiro-Baileys Extension: Carousel Messages
 * ------------------------------------------------------
 * Real WhatsApp "carousel" messages — a horizontally swipeable row of
 * cards, each with its own image, title/body/footer text, and its own
 * buttons (`interactiveMessage.carouselMessage`, distinct from the
 * single-card `nativeFlowMessage` in buttons.ts). This is the format
 * WhatsApp Business API product/catalog-style bots use for browsing
 * multiple results in one message.
 *
 * Each card's image is uploaded through the socket's own media pipeline
 * (`prepareWAMessageMedia`, the same one `sock.sendMessage({ image })`
 * uses internally) so cards behave exactly like a normal WhatsApp image
 * message — no manual protobuf/media-key handling needed by bot authors.
 *
 * NOTE: Like buttons.ts, this depends on WhatsApp's own backend support
 * for interactive/nativeFlow messages. Behaviour can vary by account/
 * region/WA app version — test on your target client build.
 */

import type { proto } from '../../WAProto/index.js'
import type { WAMediaUpload, WAMessage, WAMessageContent } from '../Types/Message'
import { generateWAMessageFromContent, prepareWAMessageMedia } from '../Utils/messages'
import { buildInteractiveAdditionalNodes, buildNativeFlowButton, type ToshiroButton } from './buttons'

export interface CarouselCard {
	/** Card image — required, every carousel card in WhatsApp has a media header */
	image: WAMediaUpload
	/** Optional bold title shown above the card body */
	title?: string
	/** Card body text */
	text?: string
	/** Card footer (small grey text at the bottom of the card) */
	footer?: string
	/** Buttons for this specific card (url / copy / call / reply) */
	buttons?: ToshiroButton[]
}

export interface CarouselOptions {
	/** Message body text shown above the carousel row */
	text: string
	/** Message footer shown above/around the carousel row */
	footer?: string
	/** The cards to render, left to right */
	cards: CarouselCard[]
	/** Extra contextInfo (mentions, etc.) merged in as-is */
	contextInfo?: proto.IContextInfo
	/** Reply-quote an existing message, same as sock.sendMessage's `{ quoted }` option */
	quoted?: WAMessage
}

// minimal shape we need from the socket to avoid a circular import on WASocket
export interface CarouselSocket {
	relayMessage: (jid: string, message: proto.IMessage, options: any) => Promise<any>
	ev: { emit: (event: any, arg: any) => void }
	user?: { id: string }
	waUploadToServer: (...args: any[]) => Promise<any>
}

/**
 * Builds a raw WAMessageContent (`proto.IMessage`) containing an
 * `interactiveMessage` with a `carouselMessage` of cards. Uploads every
 * card image first (in parallel) via the socket's real media pipeline.
 */
export const buildCarouselContent = async (sock: CarouselSocket, opts: CarouselOptions): Promise<WAMessageContent> => {
	if (!opts.cards?.length) {
		throw new Error('sendCarousel requires at least one card')
	}

	const preparedCards = await Promise.all(
		opts.cards.map(async card => {
			if (!card.image) {
				throw new Error('Every carousel card requires an image')
			}

			const mediaMessage = await prepareWAMessageMedia({ image: card.image } as any, {
				upload: sock.waUploadToServer
			})

			const cardContent: proto.Message.IInteractiveMessage = {
				header: {
					title: card.title,
					hasMediaAttachment: true,
					imageMessage: mediaMessage.imageMessage
				},
				body: card.text ? { text: card.text } : undefined,
				footer: card.footer ? { text: card.footer } : undefined,
				nativeFlowMessage: {
					buttons: (card.buttons || []).map(buildNativeFlowButton),
					messageVersion: 1
				}
			}

			return cardContent
		})
	)

	const content: WAMessageContent = {
		viewOnceMessage: {
			message: {
				messageContextInfo: {
					deviceListMetadataVersion: 2,
					deviceListMetadata: {}
				},
				interactiveMessage: {
					body: opts.text ? { text: opts.text } : undefined,
					footer: opts.footer ? { text: opts.footer } : undefined,
					carouselMessage: {
						cards: preparedCards,
						messageVersion: 1
					},
					contextInfo: opts.contextInfo
				}
			}
		}
	}

	return content
}

/**
 * High level helper: sends a carousel message to `jid`. Attach this once
 * via `attachCarouselSupport(sock)` and then call `sock.sendCarousel(jid, opts)`.
 */
export const sendCarousel = async (sock: CarouselSocket, jid: string, opts: CarouselOptions): Promise<WAMessage> => {
	const content = await buildCarouselContent(sock, opts)
	const fullMsg = generateWAMessageFromContent(jid, content, {
		userJid: sock.user?.id as string,
		quoted: opts.quoted
	})

	await sock.relayMessage(jid, fullMsg.message!, {
		messageId: fullMsg.key.id!,
		additionalNodes: buildInteractiveAdditionalNodes(jid)
	})
	sock.ev.emit('messages.upsert', { messages: [fullMsg], type: 'append' })

	return fullMsg
}

/**
 * Mutates a socket instance in place, adding `sendCarousel`. Call this
 * right after `makeWASocket(...)`, same as `attachButtonSupport`.
 */
export const attachCarouselSupport = <T extends Record<string, any>>(sock: T) => {
	const extended = sock as T & {
		sendCarousel: (jid: string, opts: CarouselOptions) => Promise<WAMessage>
	}

	extended.sendCarousel = (jid, opts) => sendCarousel(extended as any, jid, opts)

	return extended
}

TOSHIRO_EOF_MARKER
echo "wrote src/Extensions/carousel.ts"

mkdir -p $(dirname "src/Extensions/index.ts")
cat > "src/Extensions/index.ts" << 'TOSHIRO_EOF_MARKER'
/**
 * Toshiro-Baileys Extensions
 * ---------------------------------------------------
 * Everything in this folder is ADDED on top of the official Baileys
 * (WhiskeySockets/Baileys) core. None of the WhatsApp protocol / crypto
 * internals were modified — these are additive helpers that sit on top
 * of the public socket API, which keeps this fork easy to rebase against
 * upstream and safe from subtle protocol bugs.
 */

export * from './buttons'
export * from './carousel'
export * from './unifiedLink'
export * from './reconnect'
export * from './antiBan'

TOSHIRO_EOF_MARKER
echo "wrote src/Extensions/index.ts"

mkdir -p $(dirname "lib/Extensions/buttons.js")
cat > "lib/Extensions/buttons.js" << 'TOSHIRO_EOF_MARKER'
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
TOSHIRO_EOF_MARKER
echo "wrote lib/Extensions/buttons.js"

mkdir -p $(dirname "lib/Extensions/buttons.d.ts")
cat > "lib/Extensions/buttons.d.ts" << 'TOSHIRO_EOF_MARKER'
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
import type { proto } from '../../WAProto/index.js';
import type { WAMessage, WAMessageContent } from '../Types/Message.js';
export interface ReplyButton {
    type: 'reply';
    id: string;
    text: string;
}
export interface UrlButton {
    type: 'url';
    text: string;
    url: string;
    merchantUrl?: string;
}
export interface CallButton {
    type: 'call';
    text: string;
    phoneNumber: string;
}
export interface CopyButton {
    type: 'copy';
    text: string;
    copyCode: string;
}
export interface ListRow {
    id: string;
    title: string;
    description?: string;
}
export interface ListSection {
    title: string;
    rows: ListRow[];
}
export interface ListButton {
    type: 'list';
    text: string;
    sections: ListSection[];
}
export type ToshiroButton = ReplyButton | UrlButton | CallButton | CopyButton | ListButton;
export interface InteractiveButtonOptions {
    /** Main message body text */
    text: string;
    /** Optional header title (bold text above body) */
    title?: string;
    /** Optional header subtitle */
    subtitle?: string;
    /** Optional footer text (small grey text at bottom) */
    footer?: string;
    /** The buttons to render */
    buttons: ToshiroButton[];
    /** Extra contextInfo (mentions, etc.) merged in as-is */
    contextInfo?: proto.IContextInfo;
    /** Reply-quote an existing message, same as sock.sendMessage's `{ quoted }` option */
    quoted?: WAMessage;
}
export declare const buildNativeFlowButton: (btn: ToshiroButton) => proto.Message.InteractiveMessage.NativeFlowMessage.INativeFlowButton;
export declare const buildInteractiveAdditionalNodes: (jid: string) => any[];
/**
 * Builds a raw WAMessageContent (`proto.IMessage`) containing an
 * `interactiveMessage` with a `nativeFlowMessage` of buttons. You can pass
 * this straight into `generateWAMessageFromContent` / `relayMessage`, or
 * just use `sendInteractiveButtons` below which does that for you.
 */
export declare const buildInteractiveButtonsContent: (opts: InteractiveButtonOptions) => WAMessageContent;
/**
 * High level helper: sends an interactive button message to `jid`.
 * Attach this once via `attachButtonSupport(sock)` and then call
 * `sock.sendInteractiveButtons(jid, opts)`.
 */
export declare const sendInteractiveButtons: (sock: {
    relayMessage: (jid: string, message: proto.IMessage, options: any) => Promise<any>;
    ev: {
        emit: (event: any, arg: any) => void;
    };
    user?: {
        id: string;
    };
}, jid: string, opts: InteractiveButtonOptions) => Promise<WAMessage>;
/**
 * Mutates a socket instance in place, adding `sendInteractiveButtons`,
 * `sendReplyButtons`, `sendListMessage`, `sendUrlButton` and
 * `sendCopyButton` convenience methods. Call this right after
 * `makeWASocket(...)`.
 */
export declare const attachButtonSupport: <T extends Record<string, any>>(sock: T) => T & {
    sendInteractiveButtons: (jid: string, opts: InteractiveButtonOptions) => Promise<WAMessage>;
    sendReplyButtons: (jid: string, text: string, buttons: {
        id: string;
        text: string;
    }[], opts?: Partial<InteractiveButtonOptions>) => Promise<WAMessage>;
    sendListMessage: (jid: string, text: string, buttonText: string, sections: ListSection[], opts?: Partial<InteractiveButtonOptions>) => Promise<WAMessage>;
    sendUrlButton: (jid: string, text: string, url: string, buttonText?: string, opts?: Partial<InteractiveButtonOptions>) => Promise<WAMessage>;
    sendCopyButton: (jid: string, text: string, copyCode: string, buttonText?: string, opts?: Partial<InteractiveButtonOptions>) => Promise<WAMessage>;
};
//# sourceMappingURL=buttons.d.ts.map
TOSHIRO_EOF_MARKER
echo "wrote lib/Extensions/buttons.d.ts"

mkdir -p $(dirname "lib/Extensions/carousel.js")
cat > "lib/Extensions/carousel.js" << 'TOSHIRO_EOF_MARKER'
/**
 * Toshiro-Baileys Extension: Carousel Messages
 * ------------------------------------------------------
 * Real WhatsApp "carousel" messages — a horizontally swipeable row of
 * cards, each with its own image, title/body/footer text, and its own
 * buttons (`interactiveMessage.carouselMessage`, distinct from the
 * single-card `nativeFlowMessage` in buttons.js). This is the format
 * WhatsApp Business API product/catalog-style bots use for browsing
 * multiple results in one message.
 *
 * Each card's image is uploaded through the socket's own media pipeline
 * (`prepareWAMessageMedia`, the same one `sock.sendMessage({ image })`
 * uses internally) so cards behave exactly like a normal WhatsApp image
 * message — no manual protobuf/media-key handling needed by bot authors.
 *
 * NOTE: Like buttons.js, this depends on WhatsApp's own backend support
 * for interactive/nativeFlow messages. Behaviour can vary by account/
 * region/WA app version — test on your target client build.
 */
import { generateWAMessageFromContent, prepareWAMessageMedia } from '../Utils/messages.js';
import { buildInteractiveAdditionalNodes, buildNativeFlowButton } from './buttons.js';
/**
 * Builds a raw WAMessageContent (`proto.IMessage`) containing an
 * `interactiveMessage` with a `carouselMessage` of cards. Uploads every
 * card image first (in parallel) via the socket's real media pipeline.
 */
export const buildCarouselContent = async (sock, opts) => {
    if (!opts.cards?.length) {
        throw new Error('sendCarousel requires at least one card');
    }
    const preparedCards = await Promise.all(opts.cards.map(async (card) => {
        if (!card.image) {
            throw new Error('Every carousel card requires an image');
        }
        const mediaMessage = await prepareWAMessageMedia({ image: card.image }, {
            upload: sock.waUploadToServer
        });
        const cardContent = {
            header: {
                title: card.title,
                hasMediaAttachment: true,
                imageMessage: mediaMessage.imageMessage
            },
            body: card.text ? { text: card.text } : undefined,
            footer: card.footer ? { text: card.footer } : undefined,
            nativeFlowMessage: {
                buttons: (card.buttons || []).map(buildNativeFlowButton),
                messageVersion: 1
            }
        };
        return cardContent;
    }));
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
                    carouselMessage: {
                        cards: preparedCards,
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
 * High level helper: sends a carousel message to `jid`. Attach this once
 * via `attachCarouselSupport(sock)` and then call `sock.sendCarousel(jid, opts)`.
 */
export const sendCarousel = async (sock, jid, opts) => {
    const content = await buildCarouselContent(sock, opts);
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
 * Mutates a socket instance in place, adding `sendCarousel`. Call this
 * right after `makeWASocket(...)`, same as `attachButtonSupport`.
 */
export const attachCarouselSupport = (sock) => {
    const extended = sock;
    extended.sendCarousel = (jid, opts) => sendCarousel(extended, jid, opts);
    return extended;
};
//# sourceMappingURL=carousel.js.map

TOSHIRO_EOF_MARKER
echo "wrote lib/Extensions/carousel.js"

mkdir -p $(dirname "lib/Extensions/carousel.d.ts")
cat > "lib/Extensions/carousel.d.ts" << 'TOSHIRO_EOF_MARKER'
import type { proto } from '../../WAProto/index.js';
import type { WAMediaUpload, WAMessage, WAMessageContent } from '../Types/Message.js';
import { type ToshiroButton } from './buttons.js';
export interface CarouselCard {
    image: WAMediaUpload;
    title?: string;
    text?: string;
    footer?: string;
    buttons?: ToshiroButton[];
}
export interface CarouselOptions {
    text: string;
    footer?: string;
    cards: CarouselCard[];
    contextInfo?: proto.IContextInfo;
    quoted?: WAMessage;
}
export interface CarouselSocket {
    relayMessage: (jid: string, message: proto.IMessage, options: any) => Promise<any>;
    ev: {
        emit: (event: any, arg: any) => void;
    };
    user?: {
        id: string;
    };
    waUploadToServer: (...args: any[]) => Promise<any>;
}
export declare const buildCarouselContent: (sock: CarouselSocket, opts: CarouselOptions) => Promise<WAMessageContent>;
export declare const sendCarousel: (sock: CarouselSocket, jid: string, opts: CarouselOptions) => Promise<WAMessage>;
export declare const attachCarouselSupport: <T extends Record<string, any>>(sock: T) => T & {
    sendCarousel: (jid: string, opts: CarouselOptions) => Promise<WAMessage>;
};
//# sourceMappingURL=carousel.d.ts.map

TOSHIRO_EOF_MARKER
echo "wrote lib/Extensions/carousel.d.ts"

mkdir -p $(dirname "lib/Extensions/index.js")
cat > "lib/Extensions/index.js" << 'TOSHIRO_EOF_MARKER'
/**
 * Toshiro-Baileys Extensions
 * ---------------------------------------------------
 * Everything in this folder is ADDED on top of the official Baileys
 * (WhiskeySockets/Baileys) core. None of the WhatsApp protocol / crypto
 * internals were modified — these are additive helpers that sit on top
 * of the public socket API, which keeps this fork easy to rebase against
 * upstream and safe from subtle protocol bugs.
 */
export * from './buttons.js';
export * from './carousel.js';
export * from './unifiedLink.js';
export * from './reconnect.js';
export * from './antiBan.js';
//# sourceMappingURL=index.js.map
TOSHIRO_EOF_MARKER
echo "wrote lib/Extensions/index.js"

echo "Done. Now: cd into your bot folder and reinstall, or push this repo to GitHub and redeploy on Catabump."
