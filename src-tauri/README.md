# POST Desktop (Tauri v2)

يضم هذا المجلد هيكل تطبيق سطح المكتب لـ **POST** المبني على **Tauri v2** مع تشغيل الخادم الخلفي (`dist-server/server.js`) كعملية **Sidecar** محلية معزولة على `127.0.0.1` ومنفذ حر عشوائي.

## البناء المحلي على Windows

1. المتطلبات: Node.js 22+، Rust (`x86_64-pc-windows-msvc`)، WebView2 (مثبّت افتراضياً على Windows 10/11)، وBun (لتجميع الـ Sidecar).
2. توليد الأيقونات من أيقونة المشروع عالية الدقة (مرة واحدة):
   ```bash
   npx tauri icon public/pwa-512x512.png
   ```
3. تثبيت أدوات Tauri CLI:
   ```bash
   npm install -D @tauri-apps/cli
   ```
4. بناء ملف التثبيت `.exe`:
   ```bash
   npm run check:version-sync
   npx tauri build
   ```

## الأمان والصلاحيات
- يستمع الخادم المحلي على `127.0.0.1` فقط ويُغلق تلقائياً عند إغلاق النافذة (`WindowEvent::Destroyed` و`RunEvent::Exit`).
- يمنع `capabilities/default.json` تنفيذ أي أمر خارج `binaries/post-server`.
- تحفظ ملفات العمل `.post.json` عبر أوامر Rust المحصّنة مع رفض المسارات النسبية (`..`) والامتدادات غير المصرح بها.
- تحديث `plugins.updater.pubkey` و`endpoints` يتم في **المرحلة 4** (دون وضع المفتاح الخاص في المستودع أبداً).
