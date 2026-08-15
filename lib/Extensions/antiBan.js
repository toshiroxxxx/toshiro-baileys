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
export const attachAntiBan = (sock, opts = {}) => {
    const maxPerSecond = opts.maxPerSecond ?? 1;
    const minDelayMs = opts.minDelayMs ?? 700;
    const jitterMs = opts.jitterMs ?? 400;
    const perJidCooldownMs = opts.perJidCooldownMs ?? 1200;
    const queue = new PQueue({
        concurrency: 1,
        interval: 1000,
        intervalCap: Math.max(1, maxPerSecond)
    });
    const lastSentPerJid = new Map();
    let lastSentGlobal = 0;
    const originalSendMessage = sock.sendMessage.bind(sock);
    const throttledSendMessage = (jid, ...rest) => queue.add(async () => {
        const now = Date.now();
        const sinceGlobal = now - lastSentGlobal;
        const sinceJid = now - (lastSentPerJid.get(jid) ?? 0);
        const neededGlobalWait = Math.max(0, minDelayMs + Math.random() * jitterMs - sinceGlobal);
        const neededJidWait = Math.max(0, perJidCooldownMs - sinceJid);
        const waitMs = Math.max(neededGlobalWait, neededJidWait);
        if (waitMs > 0) {
            opts.onThrottle?.(jid, waitMs);
            await new Promise(resolve => setTimeout(resolve, waitMs));
        }
        lastSentGlobal = Date.now();
        lastSentPerJid.set(jid, lastSentGlobal);
        // @ts-ignore - forwarding variadic args to the original signature
        return originalSendMessage(jid, ...rest);
    });
    const extended = sock;
    // @ts-ignore - intentional override with a throttled wrapper
    extended.sendMessage = throttledSendMessage;
    extended.antiBanQueue = queue;
    return extended;
};
//# sourceMappingURL=antiBan.js.map