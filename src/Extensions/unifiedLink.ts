/**
 * Toshiro-Baileys Extension: Unified Device Linking
 * ---------------------------------------------------
 * Official Baileys exposes two *separate* low-level primitives for linking
 * a device:
 *   1. QR codes, delivered via the `connection.update` event (`qr` field)
 *   2. `sock.requestPairingCode(phoneNumber)` for the 8-character link code
 *
 * Bot authors normally have to write their own glue code (decide which
 * method to use, render the QR, retry pairing codes, handle timeouts,
 * handle `restartRequired`, etc.) every single time they start a new
 * project. This module wraps that into one function with one config
 * object and one set of callbacks, and includes a smart auto-reconnect
 * loop (see reconnect.ts) baked in by default.
 */

import type makeWASocket from '../Socket/index'
import { DisconnectReason } from '../Types'
import { useMultiFileAuthState } from '../Utils/use-multi-file-auth-state'
import type { UserFacingSocketConfig } from '../Types'
import { attachButtonSupport } from './buttons'
import { attachSmartReconnect, type SmartReconnectOptions } from './reconnect'
import { attachAntiBan, type AntiBanOptions } from './antiBan'

export type LinkMethod = 'qr' | 'code' | 'auto'

export interface UnifiedLinkOptions {
	/** Folder to persist the multi-file auth state in */
	sessionPath: string
	/** 'qr' = always QR, 'code' = always pairing code, 'auto' = code if phoneNumber given, else QR */
	method?: LinkMethod
	/** Required when method is 'code' (or 'auto' + no existing session) */
	phoneNumber?: string
	/** Optional fixed 8-char pairing code instead of a random one */
	customPairingCode?: string
	/** Print the QR to the terminal automatically (needs `qrcode-terminal` installed) */
	printQRInTerminal?: boolean
	/** Called every time a fresh QR string is available */
	onQR?: (qr: string) => void
	/** Called once the pairing code has been generated */
	onPairingCode?: (code: string) => void
	/** Called once login succeeds */
	onLoggedIn?: () => void
	/** Called on every connection.update, after internal handling */
	onConnectionUpdate?: (update: Record<string, any>) => void
	/** Extra Baileys socket config (logger, browser, etc.) merged in */
	socketConfig?: Partial<UserFacingSocketConfig>
	/** Smart reconnect tuning, or false to disable */
	reconnect?: SmartReconnectOptions | false
	/** Anti-ban rate limiting, or false to disable */
	antiBan?: AntiBanOptions | false
}

/**
 * Starts (or resumes) a WhatsApp connection using one unified flow for
 * both QR and pairing-code linking. Returns the live socket instance,
 * already extended with `sendInteractiveButtons` and friends.
 */
export const startUnifiedConnection = async (
	makeWASocketFn: typeof makeWASocket,
	opts: UnifiedLinkOptions
) => {
	const { state, saveCreds } = await useMultiFileAuthState(opts.sessionPath)

	const method: LinkMethod = opts.method ?? (opts.phoneNumber ? 'code' : 'qr')
	if (method === 'code' && !opts.phoneNumber) {
		throw new Error('[toshiro-baileys] method "code" requires opts.phoneNumber (digits only, with country code)')
	}

	let sock = makeWASocketFn({
		...opts.socketConfig,
		auth: state,
		printQRInTerminal: false // we handle QR ourselves for a unified experience
	})

	sock = attachButtonSupport(sock) as typeof sock

	if (opts.antiBan !== false) {
		sock = attachAntiBan(sock, opts.antiBan || {}) as typeof sock
	}

	sock.ev.on('creds.update', saveCreds)

	let pairingCodeRequested = false

	sock.ev.on('connection.update', async update => {
		const { connection, qr, isNewLogin } = update as {
			connection?: string
			qr?: string
			isNewLogin?: boolean
		}

		if (qr && (method === 'qr' || method === 'auto')) {
			if (opts.printQRInTerminal) {
				await printQrToTerminal(qr)
			}

			opts.onQR?.(qr)
		}

		if (connection === 'open') {
			pairingCodeRequested = false
			opts.onLoggedIn?.()
		}

		if (isNewLogin) {
			opts.onLoggedIn?.()
		}

		opts.onConnectionUpdate?.(update as Record<string, any>)
	})

	// Fire the pairing-code request once the socket is ready to accept it,
	// but only if we don't already have a registered session.
	if (method === 'code' && !state.creds.registered) {
		sock.ev.on('connection.update', async update => {
			if (pairingCodeRequested) return
			const { connection } = update as { connection?: string }
			// connecting/open means the websocket handshake is progressing;
			// requestPairingCode can be safely called once the socket exists.
			if (connection === 'connecting' || connection === undefined) {
				pairingCodeRequested = true
				try {
					const code = await sock.requestPairingCode(opts.phoneNumber!, opts.customPairingCode)
					const formatted = formatPairingCode(code)
					opts.onPairingCode?.(formatted)
				} catch (err) {
					pairingCodeRequested = false
					throw err
				}
			}
		})
	}

	if (opts.reconnect !== false) {
		attachSmartReconnect(sock, () => { void startUnifiedConnection(makeWASocketFn, opts) }, opts.reconnect || {})
	}

	return sock
}

/** Formats an 8-char pairing code as `XXXX-XXXX` for readability */
export const formatPairingCode = (code: string): string => {
	const clean = code.replace(/-/g, '')
	return clean.length === 8 ? `${clean.slice(0, 4)}-${clean.slice(4)}` : code
}

const printQrToTerminal = async (qr: string) => {
	try {
		// optional dependency - only required if printQRInTerminal is used
    // @ts-ignore - optional peer dependency
		const mod: any = await import('qrcode-terminal')
		const qrcodeTerminal = mod.default ?? mod
		qrcodeTerminal.generate(qr, { small: true })
	} catch {
		console.log(
			'[toshiro-baileys] Install "qrcode-terminal" to render the QR in your terminal, or handle opts.onQR yourself.'
		)
	}
}

export const isLoggedOut = (statusCode?: number) =>
	statusCode === DisconnectReason.loggedOut || statusCode === DisconnectReason.badSession
