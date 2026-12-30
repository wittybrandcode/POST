# RELEASE.md — دليل إصدار نسخة سطح المكتب (`.exe`) والتحديث الآلي

هذا الدليل يشرح كيف تنشر إصدار **`POST_<version>_x64-setup.exe`** مباشرةً في صفحة **GitHub Releases** عبر `.github/workflows/release-desktop.yml`.

## 1. النشر التلقائي (Zero-Click على كل دفع)

بمجرد الدفع إلى **`main`** (أو دفع وسم `v*.*.*` أو تشغيل يدوي)، يبني GitHub Actions تلقائياً مثبّت **`POST_<version>_x64-setup.exe`** وينشره مباشرةً في **GitHub Releases** دون أي تدخل يدوي:
1. يعمل Job **`verify`** على `ubuntu-latest` لتشغيل `check:version-sync` و`check:prod` و`npm test`.
2. يعمل Job **`release-windows`** على `windows-latest`:
   - يثبّت Node.js 22 وBun وRust (`x86_64-pc-windows-msvc`).
   - يولّد جميع أيقونات Windows (`.ico` و`.png`) تلقائياً من `public/pwa-512x512.png`.
   - يبني `dist/` و`dist-server/server.js` ويجمّع الـ Sidecar `post-server-x86_64-pc-windows-msvc.exe`.
   - يبني مثبّت **`POST_<version>_x64-setup.exe`** وينشره/يحدّثه تلقائياً في **GitHub Releases** تحت وسم `v<version>` (ومعه `.sig` و`latest.json` عند إعداد مفاتيح التوقيع).

لإصدار رقم جديد (يحدّث الملفات الخمسة المرجعية تلقائياً ويُفعّل التحديث للتطبيقات المثبّتة مسبقاً):
```bash
npm run version:bump -- minor   # أو patch أو major أو رقم صريح مثل 1.1.0
# ثم وثّق التغييرات في CHANGELOG.md وتحقق عبر: npm run check:release-ready
git commit -am "chore(release): v1.1.0"
git tag -a v1.1.0 -m "POST v1.1.0"
git push --follow-tags
```
> راجع [`VERSIONING.md`](./VERSIONING.md) لمنهجية الترقيم الكاملة وسياسة التخلص من النسخ القديمة، و[`CHANGELOG.md`](./CHANGELOG.md) لسجل الإصدارات بدءاً من **`v1.0.0`**.

## 2. تفعيل التوقيع والتحديث الآلي (المرحلة 4 — مرّة واحدة)

1. على جهازك، ولّد زوج مفاتيح التوقيع:
   ```bash
   npx @tauri-apps/cli@2 signer generate -w ~/.tauri/post.key
   ```
2. احفظ نسخة احتياطية آمنة من `~/.tauri/post.key` وكلمة مروره **خارج المستودع**.
3. أضف الأسرار في **GitHub → Settings → Secrets and variables → Actions**:
   - `TAURI_SIGNING_PRIVATE_KEY`: محتوى ملف `~/.tauri/post.key`.
   - `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`: كلمة المرور التي اخترتها.
4. ضع **المفتاح العام فقط** (`.pub`) داخل `src-tauri/tauri.conf.json` في حقل `plugins.updater.pubkey`.

> **ملاحظة:** إذا لم تُضف أسرار التوقيع بعد، سيظل خط البناء يعمل وينتج ملف `.exe` مع تحذير واضح بأن ملفات التحديث الموقّعة (`latest.json` / `.sig`) غير مفعّلة بعد.

## 3. تدوير مفتاح التوقيع (Key Rotation)

عند الحاجة لتدوير مفتاح التوقيع مستقبلاً، أنتج زوجاً جديداً، وانشر **إصداراً انتقالياً واحداً** موقّعاً بالمفتاح القديم ويحمل المفتاح العام الجديد داخل `src-tauri/tauri.conf.json`، ثم بدّل `TAURI_SIGNING_PRIVATE_KEY` في GitHub Secrets بدءاً من الإصدار الذي يليه.
