/**
 * Toshiro-Baileys Extension: Smart Reconnect
 * ---------------------------------------------------
 * The stock Baileys example reconnects on every non-logged-out close, with
 * no backoff — which can hammer WhatsApp's servers and increase the risk
 * of a temporary IP/number restriction if the network is flaky.
 *
 * This wraps `connection.update` and reconnects with exponential backoff
 * + jitter, stops automatically on `loggedOut` / `badSession`, and caps
 * the number of consecutive attempts.
 */

import { Boom } from '@hapi/boom'
import { DisconnectReason } from '../Types'

export interface SmartReconnectOptions {
	/** Base delay in ms before the first retry (default 1500) */
	baseDelayMs?: number
	/** Maximum delay in ms between retries (default 30000) */
	maxDelayMs?: number
	/** Give up after this many consecutive failed attempts (default 10, 0 = unlimited) */
	maxRetries?: number
	/** Called right before each reconnect attempt, with the attempt number */
	onRetry?: (attempt: number, delayMs: number) => void
	/** Called when maxRetries is exceeded and Toshiro-Baileys gives up */
	onGiveUp?: () => void
}

export const attachSmartReconnect = <T extends { ev: { on: (e: any, cb: any) => void } }>(
	sock: T,
	restart: () => void | Promise<void>,
	opts: SmartReconnectOptions = {}
) => {
	const baseDelayMs = opts.baseDelayMs ?? 1500
	const maxDelayMs = opts.maxDelayMs ?? 30_000
	const maxRetries = opts.maxRetries ?? 10

	let attempt = 0
	let timer: ReturnType<typeof setTimeout> | undefined

	sock.ev.on('connection.update', (update: { connection?: string; lastDisconnect?: { error?: Error } }) => {
		const { connection, lastDisconnect } = update

		if (connection === 'open') {
			// reset backoff once we're actually connected
			attempt = 0
			if (timer) clearTimeout(timer)
			return
		}

		if (connection !== 'close') return

		const statusCode = (lastDisconnect?.error as Boom | undefined)?.output?.statusCode
		const shouldStop = statusCode === DisconnectReason.loggedOut || statusCode === DisconnectReason.badSession

		if (shouldStop) {
			return
		}

		if (maxRetries > 0 && attempt >= maxRetries) {
			opts.onGiveUp?.()
			return
		}

		attempt += 1
		const exponential = Math.min(maxDelayMs, baseDelayMs * 2 ** (attempt - 1))
		const jitter = Math.random() * exponential * 0.3
		const delayMs = Math.round(exponential + jitter)

		opts.onRetry?.(attempt, delayMs)

		timer = setTimeout(() => {
			void restart()
		}, delayMs)
	})
}
