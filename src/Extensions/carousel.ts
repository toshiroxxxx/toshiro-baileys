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

