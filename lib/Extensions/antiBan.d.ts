/**
 * Toshiro-Baileys Extension: Anti-Ban Rate Limiting
 * ---------------------------------------------------
 * WhatsApp bans/restricts numbers primarily for spam-like sending
 * patterns: bursts of messages, identical broadcasts with no delay,
 * messaging many strangers in a short window, etc. This is *not* a magic
 * "unbannable" switch — no library can promise that — but a sane default
 * throttle removes the single biggest self-inflicted risk: bots blasting
 * messages in a tight loop with zero delay.
 *
 * This wraps `sock.sendMessage` with:
 *   - a global outgoing queue (max N sends/second, configurable)
 *   - a minimum human-like delay between messages, with jitter
 *   - a per-JID cooldown to avoid double-sending the same chat too fast
 */
import PQueue from 'p-queue';
export interface AntiBanOptions {
    /** Max messages allowed to leave per second, global (default 1) */
    maxPerSecond?: number;
    /** Minimum ms delay between any two outgoing sends (default 700) */
    minDelayMs?: number;
    /** Extra random jitter added on top of minDelayMs, 0..jitterMs (default 400) */
    jitterMs?: number;
    /** Minimum ms between two sends to the *same* jid (default 1200) */
    perJidCooldownMs?: number;
    /** Called when a send is delayed/queued, useful for logging */
    onThrottle?: (jid: string, waitedMs: number) => void;
}
export declare const attachAntiBan: <T extends {
    sendMessage: (...args: any[]) => Promise<any>;
}>(sock: T, opts?: AntiBanOptions) => T & {
    sendMessage: (...args: any[]) => Promise<any>;
    antiBanQueue: PQueue;
};
//# sourceMappingURL=antiBan.d.ts.map