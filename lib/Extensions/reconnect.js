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
import { Boom } from '@hapi/boom';
import { DisconnectReason } from '../Types/index.js';
export const attachSmartReconnect = (sock, restart, opts = {}) => {
    const baseDelayMs = opts.baseDelayMs ?? 1500;
    const maxDelayMs = opts.maxDelayMs ?? 30000;
    const maxRetries = opts.maxRetries ?? 10;
    let attempt = 0;
    let timer;
    sock.ev.on('connection.update', (update) => {
        const { connection, lastDisconnect } = update;
        if (connection === 'open') {
            // reset backoff once we're actually connected
            attempt = 0;
            if (timer)
                clearTimeout(timer);
            return;
        }
        if (connection !== 'close')
            return;
        const statusCode = lastDisconnect?.error?.output?.statusCode;
        const shouldStop = statusCode === DisconnectReason.loggedOut || statusCode === DisconnectReason.badSession;
        if (shouldStop) {
            return;
        }
        if (maxRetries > 0 && attempt >= maxRetries) {
            opts.onGiveUp?.();
            return;
        }
        attempt += 1;
        const exponential = Math.min(maxDelayMs, baseDelayMs * 2 ** (attempt - 1));
        const jitter = Math.random() * exponential * 0.3;
        const delayMs = Math.round(exponential + jitter);
        opts.onRetry?.(attempt, delayMs);
        timer = setTimeout(() => {
            void restart();
        }, delayMs);
    });
};
//# sourceMappingURL=reconnect.js.map