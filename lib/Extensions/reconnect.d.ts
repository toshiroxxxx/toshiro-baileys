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
export interface SmartReconnectOptions {
    /** Base delay in ms before the first retry (default 1500) */
    baseDelayMs?: number;
    /** Maximum delay in ms between retries (default 30000) */
    maxDelayMs?: number;
    /** Give up after this many consecutive failed attempts (default 10, 0 = unlimited) */
    maxRetries?: number;
    /** Called right before each reconnect attempt, with the attempt number */
    onRetry?: (attempt: number, delayMs: number) => void;
    /** Called when maxRetries is exceeded and Toshiro-Baileys gives up */
    onGiveUp?: () => void;
}
export declare const attachSmartReconnect: <T extends {
    ev: {
        on: (e: any, cb: any) => void;
    };
}>(sock: T, restart: () => void | Promise<void>, opts?: SmartReconnectOptions) => void;
//# sourceMappingURL=reconnect.d.ts.map