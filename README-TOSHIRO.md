# TOSHIRO-Baileys

فورك خاص مبني فوق مكتبة [Baileys](https://github.com/WhiskeySockets/Baileys) الرسمية (WhiskeySockets)، بترخيص MIT.
كل التعديلات مضافة كطبقة منفصلة في `src/Extensions/` فوق الكود الأصلي — لم يتم تعديل أي شيء في بروتوكول واتساب أو التشفير نفسه، وهذا يخلي الفورك:
- آمن (ما يكسر شي حساس بالمكتبة الأصلية)
- سهل التحديث (تقدر تسحب تحديثات Baileys الرسمية وتدمجها بدون تعارض كبير)

## الإضافات الجديدة

### 1. طبقة الأزرار التفاعلية (`Extensions/buttons.ts`)

واتساب أوقفت دعم الأزرار القديمة (`buttonsMessage`) من طرف السيرفر لمعظم الحسابات. البديل الرسمي الشغال هو `interactiveMessage.nativeFlowMessage`، وهذا اللي بنينا عليه الطبقة:

```ts
// أزرار رد سريع
await sock.sendReplyButtons(jid, 'اختر خيار:', [
  { id: 'btn_1', text: 'خيار 1' },
  { id: 'btn_2', text: 'خيار 2' }
])

// قائمة منسدلة
await sock.sendListMessage(jid, 'اختر من القائمة', 'عرض الخيارات', [
  { title: 'قسم 1', rows: [{ id: 'r1', title: 'عنصر 1', description: 'وصف' }] }
])

// تحكم كامل: أزرار رابط / اتصال / نسخ
await sock.sendInteractiveButtons(jid, {
  text: 'رسالة مع أزرار متنوعة',
  footer: 'TOSHIRO RX',
  buttons: [
    { type: 'url', text: 'زورونا', url: 'https://example.com' },
    { type: 'call', text: 'اتصل بنا', phoneNumber: '+966500000000' },
    { type: 'copy', text: 'نسخ الكود', copyCode: 'TOSHIRO2026' }
  ]
})
```

⚠️ **ملاحظة صادقة:** هذا يعتمد على دعم واتساب من طرفهم للـ native flow، وقد يختلف حسب الحساب/الإصدار. جرّبه على حسابك قبل الاعتماد عليه بالكامل.

### 2. الربط الموحد (`Extensions/unifiedLink.ts`)

دالة وحدة تدمج QR وكود الربط (أرقام وحروف) بواجهة واحدة، بدل ما تكتب المنطق يدويًا كل مرة:

```ts
import makeWASocket, { startUnifiedConnection } from 'toshiro-baileys'

const sock = await startUnifiedConnection(makeWASocket, {
  sessionPath: 'auth_info',
  method: 'auto',              // 'qr' | 'code' | 'auto'
  phoneNumber: '9665XXXXXXXX', // مطلوب فقط لو method = 'code'
  printQRInTerminal: true,
  onPairingCode: (code) => console.log('كود الربط:', code),
  onLoggedIn: () => console.log('تم الاتصال ✅')
})
```

### 3. إعادة اتصال ذكية (`Extensions/reconnect.ts`)
مفعّلة تلقائيًا مع `startUnifiedConnection` (تقدر تعطلها بـ `reconnect: false`). تستخدم exponential backoff + jitter بدل إعادة المحاولة الفورية، وتتوقف تلقائيًا عند تسجيل الخروج (`loggedOut`).

### 4. حماية من الحظر (`Extensions/antiBan.ts`)
مفعّلة تلقائيًا (تقدر تعطلها بـ `antiBan: false`). تحدد سرعة الإرسال وتضيف تأخير طبيعي بين الرسائل لتقليل خطر إيقاف الرقم.

```ts
antiBan: {
  maxPerSecond: 1,
  minDelayMs: 700,
  perJidCooldownMs: 1200
}
```

## بنية المشروع

```
src/
  Extensions/       ← كل الإضافات الجديدة (هذا الفورك)
    buttons.ts
    unifiedLink.ts
    reconnect.ts
    antiBan.ts
    index.ts
  Socket/            ← نفس كود Baileys الأصلي (بدون تعديل)
  Utils/             ← نفس كود Baileys الأصلي (بدون تعديل)
  ...
```

## البناء والتثبيت

```bash
yarn install
yarn build      # ينتج مجلد lib/ الجاهز للنشر أو الاستخدام
```

## الترخيص
MIT — نفس ترخيص Baileys الأصلي. راجع ملف `LICENSE` لتفاصيل حقوق النسخة الأصلية والتعديلات.
