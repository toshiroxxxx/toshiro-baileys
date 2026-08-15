/**
 * TOSHIRO-Baileys usage example
 * --------------------------------
 * Run with: yarn tsx Example/toshiro-example.ts
 * Or with pairing code: yarn tsx Example/toshiro-example.ts --phone 9665XXXXXXXX
 */

import makeWASocket from '../src/Socket/index'
import { startUnifiedConnection } from '../src/Extensions'

const phoneArgIndex = process.argv.indexOf('--phone')
const phoneNumber = phoneArgIndex !== -1 ? process.argv[phoneArgIndex + 1] : undefined

async function main() {
	const sock = await startUnifiedConnection(makeWASocket, {
		sessionPath: 'toshiro_auth_info',
		// 'auto' picks pairing-code if --phone was given, otherwise QR
		method: 'auto',
		phoneNumber,
		printQRInTerminal: true,

		onQR: qr => {
			// opts.printQRInTerminal already rendered it; use this if you want
			// to e.g. push the raw string to a web dashboard instead.
		},
		onPairingCode: code => {
			console.log(`\n📱 Enter this pairing code on your phone: ${code}\n`)
		},
		onLoggedIn: () => {
			console.log('✅ Logged in to WhatsApp!')
		},

		// anti-ban throttling (safe defaults, tune as needed)
		antiBan: {
			maxPerSecond: 1,
			minDelayMs: 700,
			perJidCooldownMs: 1200,
			onThrottle: (jid, waitedMs) => console.log(`[antiban] delaying ${waitedMs}ms before sending to ${jid}`)
		},

		// smart reconnect with exponential backoff
		reconnect: {
			maxRetries: 15,
			onRetry: (attempt, delayMs) => console.log(`[reconnect] attempt ${attempt} in ${delayMs}ms`),
			onGiveUp: () => console.log('[reconnect] giving up after too many failed attempts')
		}
	})

	sock.ev.on('messages.upsert', async ({ messages }) => {
		const msg = messages[0]
		if (!msg.message || msg.key.fromMe) return

		const from = msg.key.remoteJid!
		const text = msg.message.conversation || msg.message.extendedTextMessage?.text || ''

		if (text === '!menu') {
			// simple reply buttons
			await sock.sendReplyButtons(from, 'اختر أحد الخيارات التالية 👇', [
				{ id: 'opt_1', text: '📥 تحميل' },
				{ id: 'opt_2', text: '🎮 ألعاب' },
				{ id: 'opt_3', text: 'ℹ️ معلومات' }
			])
		}

		if (text === '!list') {
			await sock.sendListMessage(from, 'اختر قسم من القائمة:', 'عرض القائمة', [
				{
					title: 'الأقسام',
					rows: [
						{ id: 'sec_download', title: 'التحميل', description: 'تحميل من تيك توك/انستقرام/يوتيوب' },
						{ id: 'sec_group', title: 'إدارة القروبات' },
						{ id: 'sec_ai', title: 'الذكاء الاصطناعي' }
					]
				}
			])
		}
	})
}

main().catch(err => console.error(err))
