# RELEASE.md — دليل إصدار نسخة سطح المكتب (`.exe`) والتحديث الآلي

هذا الدليل يشرح كيف تنشر إصدار **`POST_<version>_x64-setup.exe`** مباشرةً في صفحة **GitHub Releases** عبر `.github/workflows/release-desktop.yml`.

## 1. النشر التلقائي النظيف (Zero-Click SemVer)

بمجرد المزامنة أو الدفع إلى **`main`** (أو دفع وسم `v*.*.*`):
1. يعمل Job **`verify`** على `ubuntu-latest` لتشغيل `check:version-sync` و`check:prod` و`npm test` والتحقق مما إذا كان وسم الإصدار الحالي (`v<version>`، حالياً **`v1.0.0`**) منشوراً مسبقاً أم لا.
2. إذا لم يكن الوسم **`v<version>`** موجوداً بعد، يعمل Job **`release-windows`** على `windows-latest`:
   - يثبّت Node.js 22 وBun وRust (`x86_64-pc-windows-msvc`).
   - يولّد جميع أيقونات Windows (`.ico` و`.png`) تلقائياً من `public/pwa-512x512.png`.
   - يبني `dist/` و`dist-server/server.js` ويجمّع الـ Sidecar `post-server-x86_64-pc-windows-msvc.exe`.
   - يبني مثبّت **`POST_<version>_x64-setup.exe`** وينشئ الوسم الرسمي **`v<version>`** تلقائياً في **GitHub Releases** (دون إنشاء وسوم `-build.N`).
3. بعدها مباشرةً يعمل Job **`enforce-single-release`** تلقائياً في كل دفع إلى `main` بعد التحقق من نشر **`v<version>`** كإصدار رسمي مستقر، فيحذف **كل** الإصدارات والوسوم الأخرى تلقائياً ويجعل **`v<version>`** الإصدار الوحيد و`Latest` دون أي تدخل يدوي.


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

> **ملاحظة:** إذا لم تُضف أسرار التوقيع بعد، سيظل خط البناء يعمل وينتج ملف `.exe` مرفقاً بملف **`SHA256SUMS.txt`** واختبار إقلاع فعلي للخادم المدمج، مع تحذير واضح بأن ملفات التوقيع الرقمي (`latest.json` / `.sig`) غير مفعّلة بعد.

## 3. دورة الإطلاق التجريبي ثم المستقر (`v1.1.0-beta.1` ← `v1.1.0`)

1. أي وسم يحتوي على شرطة (مثل `v1.1.0-beta.1`) يُنشر تلقائياً كـ **Prerelease** دون حذف الإصدار المستقر الحالي (`Latest`).
2. يستخرج خط النشر ملاحظات الإصدار تلقائياً من القسم المطابق داخل `CHANGELOG.md` ويشغّل اختبار إقلاع فعلي للخادم المدمج (`post-server`) قبل النشر.
3. بعد التحقق من التحديث داخل التطبيق عبر قناة **تجريبية Beta**، نفّذ `npm run version:bump -- 1.1.0` وحدّث `CHANGELOG.md` ثم ادفع الوسم **`v1.1.0`** ليصبح الإصدار المستقر الوحيد (`Latest`).

## 4. تدوير مفتاح التوقيع (Key Rotation)

عند الحاجة لتدوير مفتاح التوقيع مستقبلاً، أنتج زوجاً جديداً، وانشر **إصداراً انتقالياً واحداً** موقّعاً بالمفتاح القديم ويحمل المفتاح العام الجديد داخل `src-tauri/tauri.conf.json`، ثم بدّل `TAURI_SIGNING_PRIVATE_KEY` في GitHub Secrets بدءاً من الإصدار الذي يليه.
