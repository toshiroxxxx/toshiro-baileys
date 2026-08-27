/**
 * Toshiro-Baileys Extension: AI Rich Response Messages
 * ------------------------------------------------------
 * This is WhatsApp's own "Meta AI" rich-response message type —
 * `Message.richResponseMessage` (field 97, `AIRichResponseMessage`) in the
 * official WhatsApp protobuf schema. It is what powers the native
 * syntax-highlighted code cards, tables, image galleries, and video/gif
 * blocks you see in Meta AI chats inside WhatsApp.
 *
 * It is NOT the same mechanism as buttons.ts/carousel.ts
 * (`interactiveMessage.nativeFlowMessage`) — this is its own top-level
 * message field, and WhatsApp itself renders each submessage type
 * natively (collapsible code block included) — nothing here is a
 * generated image.
 *
 * Two real constraints from the proto shape itself:
 *   - Image/video/gif blocks reference a URL (`imagePreviewUrl` /
 *     `imageHighResUrl` / `sourceUrl` / dynamicMetadata.url) — WhatsApp's
 *     client fetches the asset itself. There is no "upload a buffer"
 *     path for these blocks (unlike sock.sendMessage({ image })), so any
 *     locally-generated image (e.g. from cardRenderer) must be hosted at
 *     a public URL first — see core/apiServer.js in the bot for a ready
 *     place to serve buffers.
 *   - There is no "suggest chip" submessage type in this proto — for
 *     quick-reply pills, combine this with attachButtonSupport()
 *     (buttons.ts) as a separate follow-up message, the same way the bot
 *     already does elsewhere.
 *
 * ⚠️ This is a reverse-engineered usage of an official-but-undocumented
 * field (third-party WhatsApp bot libraries like Zaileys' AIRich use the
 * same field). It is not documented by WhatsApp/Meta for bot use, so
 * behaviour/rendering can change without notice — test on your target
 * client build before relying on it in production, same caveat as
 * buttons.ts/carousel.ts.
 */

import type { proto } from '../../WAProto/index.js'
import type { WAMessage, WAMessageContent } from '../Types/Message'
import { generateWAMessageFromContent } from '../Utils/messages'
import { buildInteractiveAdditionalNodes } from './buttons'

export interface AIRichImageRef {
	previewUrl: string
	highResUrl?: string
	sourceUrl?: string
}

export interface AIRichTextBlock {
	type: 'text'
	text: string
}

export interface AIRichCodeBlock {
	type: 'code'
	language?: string
	code: string
}

export interface AIRichTableBlock {
	type: 'table'
	title?: string
	/** First row is treated as the header. */
	rows: string[][]
}

export interface AIRichInlineImageBlock {
	type: 'image'
	image: AIRichImageRef
	caption?: string
	align?: 'leading' | 'trailing' | 'center'
	tapLinkUrl?: string
}

export interface AIRichGridImageBlock {
	type: 'gallery'
	cover: AIRichImageRef
	images: AIRichImageRef[]
}

export interface AIRichDynamicBlock {
	type: 'video' | 'gif'
	url: string
	loopCount?: number
	version?: number
}

export type AIRichBlock =
	| AIRichTextBlock
	| AIRichCodeBlock
	| AIRichTableBlock
	| AIRichInlineImageBlock
	| AIRichGridImageBlock
	| AIRichDynamicBlock

export interface AIRichResponseOptions {
	blocks: AIRichBlock[]
	contextInfo?: proto.IContextInfo
	quoted?: WAMessage
}

const ALIGN_MAP = {
	leading: 0,
	trailing: 1,
	center: 2
} as const

const buildImageUrl = (ref: AIRichImageRef): proto.IAIRichResponseImageURL => ({
	imagePreviewUrl: ref.previewUrl,
	imageHighResUrl: ref.highResUrl || ref.previewUrl,
	sourceUrl: ref.sourceUrl
})

export const buildAIRichSubMessage = (block: AIRichBlock): proto.IAIRichResponseSubMessage => {
	switch (block.type) {
		case 'text':
			return { messageType: 2 /* AI_RICH_RESPONSE_TEXT */, messageText: block.text }
		case 'code':
			return {
				messageType: 5 /* AI_RICH_RESPONSE_CODE */,
				codeMetadata: {
					codeLanguage: block.language || 'plaintext',
					codeBlocks: [{ codeContent: block.code, highlightType: 0 }]
				}
			}
		case 'table':
			return {
				messageType: 4 /* AI_RICH_RESPONSE_TABLE */,
				tableMetadata: {
					title: block.title,
					rows: block.rows.map((r, i) => ({ items: r, isHeading: i === 0 }))
				}
			}
		case 'image':
			return {
				messageType: 3 /* AI_RICH_RESPONSE_INLINE_IMAGE */,
				imageMetadata: {
					imageUrl: buildImageUrl(block.image),
					imageText: block.caption,
					alignment: ALIGN_MAP[block.align || 'leading'],
					tapLinkUrl: block.tapLinkUrl
				}
			}
		case 'gallery':
			return {
				messageType: 1 /* AI_RICH_RESPONSE_GRID_IMAGE */,
				gridImageMetadata: {
					gridImageUrl: buildImageUrl(block.cover),
					imageUrls: block.images.map(buildImageUrl)
				}
			}
		case 'video':
		case 'gif':
			return {
				messageType: 6 /* AI_RICH_RESPONSE_DYNAMIC */,
				dynamicMetadata: {
					type: block.type === 'video' ? 1 /* IMAGE-as-video passthrough */ : 2 /* GIF */,
					url: block.url,
					loopCount: block.loopCount || 0,
					version: block.version || 1
				}
			}
		default: {
			const _exhaustive: never = block
			throw new Error(`Unsupported AIRich block: ${JSON.stringify(_exhaustive)}`)
		}
	}
}

export const buildAIRichResponseContent = (opts: AIRichResponseOptions): WAMessageContent => ({
	richResponseMessage: {
		messageType: 1 /* AI_RICH_RESPONSE_TYPE_STANDARD */,
		submessages: opts.blocks.map(buildAIRichSubMessage),
		contextInfo: {
			isForwarded: true,
			forwardingScore: 2,
			...opts.contextInfo
		}
	}
})

/**
 * High level helper: sends an AI-rich response message to `jid`.
 * Attach via `attachAIRichSupport(sock)` then call `sock.sendAIRich(jid, opts)`.
 */
export const sendAIRichResponse = async (
	sock: {
		relayMessage: (jid: string, message: proto.IMessage, options: any) => Promise<any>
		ev: { emit: (event: any, arg: any) => void }
		user?: { id: string }
	},
	jid: string,
	opts: AIRichResponseOptions
): Promise<WAMessage> => {
	const content = buildAIRichResponseContent(opts)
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

export const attachAIRichSupport = <T extends Record<string, any>>(sock: T) => {
	const extended = sock as T & {
		sendAIRich: (jid: string, opts: AIRichResponseOptions) => Promise<WAMessage>
	}
	extended.sendAIRich = (jid, opts) => sendAIRichResponse(extended as any, jid, opts)
	return extended
}
