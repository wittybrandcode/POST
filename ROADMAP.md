# ROADMAP.md — خارطة طريق POST لنظام التخزين الموحّد وتطبيق سطح المكتب (Tauri v2) والتحديث الآلي

> **النطاق:** تحويل **POST (`V1.0`)** من تطبيق ويب محلي-أولاً إلى منصة تحرير مكتبية متكاملة تعمل على **المتصفح** أو كملف تنفيذي **`.exe`** (Windows عبر **Tauri v2**)، مع **تخزين احترافي قابل للاختيار** (المتصفح ⇄ ملف محلي على الجهاز)، ونشر تلقائي عبر **GitHub Releases**، ونظام **تحديث آلي موقّع رقمياً**.
>
> **المبدأ الحاكم:** صفر كسر لتجربة الويب الحالية، وصفر تسريب لمفاتيح API، وبقاء العمل المحلي-أولاً والامتثال الدستوري متاحَين بدون تسجيل دخول.

---

## 0. الوضع الراهن في المستودع (نقطة الانطلاق)

| المكوّن | الحالة الحالية | الملفات المرجعية |
| :--- | :--- | :--- |
| تخزين الجلسات | `IndexedDB` (`post_workspace_db_v1`, v3) + احتياطي `localStorage` (`post_sessions_v1`) | `src/utils/indexedDbStorage.ts`، `src/utils/storage.ts` |
| مخطط النسخ الاحتياطي | `post-workspace-backup/v1` + مُغلف سلامة `SHA-256` منزوع الأسرار | `src/utils/backupIntegrity.ts` (`createSignedBackupEnvelope`, `validateBackupEnvelope`) |
| ملفات الامتثال المخصّصة | `localStorage` + تصدير/استيراد `JSON` + مزامنة اختيارية في Google Drive (`appDataFolder`) | `src/utils/complianceProfilesStorage.ts`، `src/components/engine-control/DriveSyncCard.tsx` |
| ملاحظات التحرير | `localStorage` (`post_review_comments_v1`) | `src/utils/reviewComments.ts` |
| الخادم الخلفي | Express + SSE + استخراج PDF/DOCX + بحث مجاني (`dist-server/server.js`) | `server.ts`، `package.json` (`build:server`) |
| فحوصات الجودة | `npm run check:prod` + `npm test` (**`258/258`** اختباراً ناجحاً) | `.github/workflows/ci.yml` |
| الدستور والمعجم | ملفات تشغيلية مضمّنة (يُحظر تعديلها أو حذفها) | `ALGERIA_EDITORIAL_LINE/`، `editorial-lexicon/` |

---

## 1. الثوابت الأمنية والمعمارية غير القابلة للتفاوض

1. **لا تُكتب أي مفاتيح API أو توكنات OAuth في ملف العمل المحلي أبداً** — يمر كل حفظ لملف عبر `createSignedBackupEnvelope` في `src/utils/backupIntegrity.ts` (نزع عميق لحقول `apiKey`, `byok`, `accessToken`, `refreshToken` + بصمة `SHA-256`).
2. **الحفظ الذرّي (Atomic Write):** كل كتابة على القرص في Tauri تُجرى على ملف مؤقت (`.tmp`) ثم تُستبدل ذرّياً (`rename`) لمنع تلف الأرشيف عند انقطاع الكهرباء أو إغلاق التطبيق فجأة.
3. **لا استخدام لـ `window.alert` أو `window.confirm` أو `window.open`** — جميع التأكيدات (تبديل وجهة الحفظ، الكتابة فوق ملف، استعادة نسخة، تثبيت تحديث) تستخدم حوارات مضمّنة بـ `role="alertdialog"`.
4. **مفاتيح توقيع التحديثات لا تدخل المستودع أبداً:**
   - المفتاح الخاص (`TAURI_SIGNING_PRIVATE_KEY`) وكلمة مروره يُخزَّنان حصراً في **GitHub Secrets**.
   - المفتاح العام فقط يوضع داخل `src-tauri/tauri.conf.json`.
5. **عزل الخادم المحلي (Sidecar):** يستمع `dist-server/server.js` على `127.0.0.1` فقط (ليس `0.0.0.0`) ومنفذ حر عشوائي، مع تمرير هذا المنفذ ديناميكياً للواجهة.
6. **أقل صلاحيات ممكنة في Tauri Capabilities:** السماح بالوصول إلى الملفات التي يختارها المستخدم عبر مربع الحوار أو مجلد بيانات التطبيق فقط، ومنع تشغيل أي أمر عشوائي خارج الـ Sidecar المحدّد.

---

## 2. المرحلة 1 — نظام التخزين الموحّد (المتصفح ⇄ ملف محلي على الجهاز)

### الهدف
تمكين المحرّر من اختيار مكان حفظ مساحة عمله مباشرةً من الواجهة (**المتصفح** أو **ملف محلي على القرص**)، مع مزامنة هادئة، وكشف تعارضات التعديل الخارجي، ونسخ احتياطية دورية، وجاهزية كاملة لتبديل المحرّك تلقائياً داخل Tauri.

### المعمارية المقترحة

```text
src/utils/workspace-storage/
├── types.ts                  # واجهة WorkspaceStorageAdapter + أنواع الحالة والأخطاء
├── browserAdapter.ts         # المحوّل الافتراضي (IndexedDB v3 + localStorage fallback)
├── webFileAdapter.ts         # File System Access API (Chrome/Edge) + حفظ المقبض في IndexedDB
├── tauriFileAdapter.ts       # @tauri-apps/plugin-fs + plugin-dialog + كتابة ذرّية (.tmp -> rename)
├── conflictResolver.ts       # مقارنة modifiedAt / checksumSha256 ودمج الجلسات عبر updatedAt
├── autoBackupPolicy.ts       # تدوير نسخ احتياطية (آخر 7 نسخ يومية)
├── storageManager.ts         # اختيار المحوّل النشط + التبديل الآمن + حفظ مؤجّل (debounce)
└── *.test.ts                 # اختبارات وحدوية شاملة (node:test)
```

### واجهة العقد الموحّد (`WorkspaceStorageAdapter`)

- `kind`: `'browser' | 'web_file' | 'tauri_file'`
- `isSupported(): boolean`
- `getStatus(): WorkspaceStorageStatus` (الوضع، اسم/مسار الملف، آخر وقت حفظ، حالة الصلاحية، وجود تعارض)
- `selectTarget(): Promise<WorkspaceTargetResult>` (فتح نافذة اختيار/إنشاء `archive.post.json`)
- `loadWorkspace(): Promise<WorkspaceLoadResult>` (التحقق من `SHA-256` و`post-workspace-backup/v1`)
- `saveWorkspace(payload, options?): Promise<WorkspaceSaveResult>` (كتابة ذرّية + إعادة البصمة + منع التلف)
- `exportSnapshotBackup(payload): Promise<void>` (نسخة يدوية أو تدوير تلقائي)

### صيغة ملف العمل الموحد (`*.post.json`)
تُبنى على المخطط المعتمد دون كسر `post-workspace-backup/v1`:
- `schemaVersion`: `1`
- `exportedAt`: طابع زمني ISO-8601
- `checksumSha256`: بصمة `SHA-256` للتحقق من السلامة عند الفتح
- `payload`:
  - `schema`: `'post-workspace-backup/v1'`
  - `sessions` (جميع الجلسات والرسائل)
  - `activeSessionId`
  - `customRules`, `disabledRuleIds`, `editedRules`
  - `customComplianceProfiles` (ملفات الامتثال اليدوية الجديدة)
  - `reviewComments` (ملاحظات التحرير والتعديلات المقترحة)
  - `calibrationEvents`, `gate0Overrides`, `hiddenAuditByMsg`, `enginePrefs` (منزوعة الأسرار)

### تفاصيل التنفيذ حسب البيئة
1. **المتصفح الافتراضي (`browserAdapter`):**
   - يبقى الخيار الافتراضي لكل مستخدم جديد لضمان سرعة البدء وصفر عوائق.
2. **ملف محلي داخل المتصفح (`webFileAdapter`):**
   - استخدام `window.showSaveFilePicker` / `window.showOpenFilePicker` في المتصفحات الداعمة (Chrome / Edge / Brave).
   - تخزين مقبض `FileSystemFileHandle` داخل `meta_kv` في `IndexedDB` لإعادة الارتباط بعد تحديث الصفحة (مع زر «إعادة تأكيد الإذن» إذا طلب المتصفح ذلك).
   - في المتصفحات غير الداعمة (Firefox / Safari)، يعرض النظام مسار «حفظ / فتح ملف JSON» يدوياً برسالة واضحة دون أخطاء.
3. **ملف محلي داخل Tauri (`tauriFileAdapter`):**
   - كشف بيئة سطح المكتب عبر `'__TAURI_INTERNALS__' in window`.
   - نوافذ اختيار الملفات الأصلية للنظام (`*.post.json`).
   - كتابة ذرّية: كتابة `archive.post.json.tmp` ← التحقق من اكتمال الحجم ← `rename` فوق `archive.post.json`.
   - مجلد `backups/` اختياري بجانب الملف يحتفظ بآخر **7** نسخ يومية.
4. **كشف التعارض والتعافي:**
   - قبل الكتابة فوق ملف محلي، تُقارن `mtime` / `checksumSha256` مع آخر نسخة قرأها التطبيق.
   - إذا عُدّل الملف خارجياً (مثلاً عبر OneDrive/Dropbox أو نافذة أخرى)، يُعرض حوار مضمّن (`role="alertdialog"`) بـ 3 خيارات:
     - **دمج التعديلات** (يستخدم `mergeSessionsByUpdatedAt` الموجودة في `driveAppDataSync.ts`).
     - **اعتماد نسخة القرص** (إعادة تحميل).
     - **استبدال بالنسخة الحالية** (بعد إنشاء نسخة احتياطية فورية أولاً).

### واجهة المستخدم (UI/UX)
- إنشاء بطاقة **`WorkspaceStorageCard.tsx`** داخل `EngineControlModal` (بجانب `DriveSyncCard.tsx` في تبويب الإعدادات/المزامنة):
  - محدد واضح: **«حفظ في المتصفح»** ⇄ **«حفظ في ملف محلي»**.
  - عرض المسار/اسم الملف، وحجم الأرشيف، وآخر وقت حفظ ناجح، وزر **«حفظ الآن»**.
  - زر **«نقل الجلسات الحالية إلى الملف»** عند التبديل الأول (يمنع بدء المستخدم بملف فارغ بالخطأ).
  - زر **«إنشاء نسخة احتياطية الآن»** وزر **«العودة لتخزين المتصفح»**.
- شارة حالة هادئة وصغيرة أسفل الشريط الجانبي تعرض وجهة الحفظ النشطة (`المتصفح` أو اسم الملف `archive.post.json`).

### معايير قبول المرحلة 1
- [x] التبديل بين `المتصفح` و`ملف محلي` ينقل البيانات بدون فقدان جلسة أو ملف امتثال مخصّص أو ملاحظة مراجعة.
- [x] صفر تسريب لمفاتيح API في ملف `.post.json` (اختبار وحدوي يثبت التجريد).
- [x] كشف الملف التالف (فشل `SHA-256`) وكشف التعارض الخارجي يعملان بنجاح.
- [x] الحفظ المؤجّل (`debounce` 800ms) لا يجمّد الكتابة في المحرر.
- [x] نجاح `npm run check:prod` و`npm test` (**`266/266`**) + التحقق البصري في الوضعين الداكن والفاتح وعلى الهاتف (`390×844`).

---

## 3. المرحلة 2 — تغليف POST في Tauri v2 (مع الخادم المحلي Sidecar)

### لماذا Sidecar لـ `dist-server/server.js`؟
لأن `POST` يمتلك خادماً خلفياً متكاملاً (`server.ts`) مسؤولاً عن:
- بث SSE لتوليد وتحليل المقالات (`/api/editorial/chat`, `/api/editorial/rewrite-segment`).
- استخراج النصوص من PDF وDOCX (`unpdf`, `mammoth`).
- البحث الحي المجاني (`GDELT`, `Google/Bing RSS`, `Tier-A RSS`, `Wikipedia`).
- التحقق الأمني (`SSRF`, rate limiting, secret redaction) وقراءة الدستور والمعجم.

تغليف `dist-server/server.js` كـ **Sidecar** يحافظ على **100%** من المنطق والاختبارات (`258+`) بدون إعادة كتابة الخادم بلغة Rust.

### الهيكل المستهدف

```text
src-tauri/
├── Cargo.toml
├── build.rs
├── tauri.conf.json               # الإعدادات، الموارد، النوافذ، الموقّع، Updater endpoint
├── capabilities/
│   └── default.json              # أقل صلاحيات (fs, dialog, shell للـ sidecar فقط, updater, process)
├── binaries/
│   └── post-server-x86_64-pc-windows-msvc.exe   # ناتج البناء الموحّد (Sidecar)
├── icons/                        # أيقونات Windows (.ico) + PNG
└── src/
    ├── main.rs
    └── lib.rs                    # اختيار منفذ حر + تشغيل Sidecar + إيقافه النظيف عند إغلاق التطبيق
```

### خيارات تغليف `dist-server/server.js` إلى Sidecar مستقل
| الخيار | المزايا | الاعتبارات |
| :--- | :--- | :--- |
| **موصى به: Bun `--compile`** أو **Node.js SEA** | ملف تنفيذي واحد لا يحتاج تثبيت Node.js على جهاز المستخدم | التأكد من توافق `unpdf` و`mammoth` أثناء التجميع واختباره على Windows نظيف |
| **بديل: تضمين Node Runtime مصغّر + `dist-server/server.js`** | توافق 100% مضمون مع كل حزم npm بدون مشاكل bundling | حجم حزمة أكبر قليلاً (~30–40 MB إضافية) لكنه الأقل مخاطرة |

> **قرار عملي:** تجربة `dist-server/server.js` مع حزم `unpdf`/`mammoth` أولاً على `windows-latest`؛ إذا ظهر أي تعارض مع التنفيذ المدمج الواحد، يُعتمد الخيار البديل (Node runtime مضمّن + `resources`) لضمان استقرار الإطلاق الأول.

### ربط المنفذ الديناميكي والإغلاق الآمن
1. يختار Rust منفذاً حراً على `127.0.0.1:0` قبل إطلاق الـ Sidecar.
2. يمرّر متغيرات البيئة الآمنة للـ Sidecar:
   - `NODE_ENV=production`
   - `HOST=127.0.0.1`
   - `PORT=<EPHEMERAL_PORT>`
   - `POST_RESOURCES_DIR=<PATH_TO_BUNDLED_RESOURCES>` (ليقرأ `ALGERIA_EDITORIAL_LINE/` و`editorial-lexicon/` بثبات)
   - `ALLOW_LOCAL_LLM=true` (اختيارياً لتسهيل عمل `Ollama`/`vLLM` على جهاز المكتب)
3. تنتظر الواجهة `/api/health` (مهلة قصيرة مع شاشة ترحيب هادئة)، ثم توجّه طلبات `/api/*` إلى `http://127.0.0.1:<PORT>` عبر مساعد واحد في الواجهة (`resolveApiUrl`).
4. عند إغلاق النافذة (`on_window_event::Destroyed`)، يُنهي Rust عملية الـ Sidecar تماماً حتى لا تبقى معلّقة في مدير المهام.

### موارد الحزمة (`bundle.resources`)
- `dist/` (تُقدّم محلياً عبر `frontendDist`)
- `ALGERIA_EDITORIAL_LINE/`
- `editorial-lexicon/`
- `policy-pack/` (إن لزم)

### تحديث `src/firebase.ts` وتكامل الويب
- التأكد من أن التطبيق يعمل بسلاسة في وضع `localhost` / `tauri://localhost` بدون حاجة لـ Firebase أو Google Sign-In.
- إبقاء مزامنة Google Drive وBYOK اختيارية تماماً.

### معايير قبول المرحلة 2
- [ ] تشغيل التطبيق المكتبي على Windows نظيف (دون Node.js مثبّت).
- [ ] فتح الدستور (`58` وثيقة) وفحص الامتثال المحلي يعملان بدون اتصال إنترنت.
- [ ] رفع ملف PDF وDOCX يستخرج النص بنجاح عبر الـ Sidecar.
- [ ] إغلاق التطبيق ينهي عملية `post-server` بالكامل من Task Manager.
- [ ] حفظ الجلسات في ملف محلي حقيقي (`.post.json`) يبقى سليماً بعد إغلاق التطبيق وإعادة فتحه.

---

## 4. المرحلة 3 — خط البناء والنشر التلقائي لملف `.exe` عبر GitHub Releases

### الهدف
بمجرد دفع وسم إصدار جديد مثل **`git tag v1.1.0 && git push --tags`**، يبني GitHub Actions ملف التثبيت **`POST_1.1.0_x64-setup.exe`** ويوقّعه وينشره تلقائياً في صفحة **GitHub Releases** مع ملف التحديث **`latest.json`**.

### سير العمل المقترح (`.github/workflows/release-desktop.yml`)

```text
push tag (v*.*.*)
   │
   ├─ 1. Verify Job (ubuntu-latest أو windows-latest)
   │     ├── npm ci --no-audit --no-fund
   │     ├── npm run check:prod
   │     └── npm test
   │
   └─ 2. Release Windows Job (windows-latest)
         ├── Setup Node.js 22 + Rust stable (x86_64-pc-windows-msvc) + Cache Cargo
         ├── npm ci
         ├── npm run build             # -> dist/
         ├── npm run build:server      # -> dist-server/server.js
         ├── Build/Stage Sidecar       # -> src-tauri/binaries/post-server-x86_64-pc-windows-msvc.exe
         └── tauri-apps/tauri-action@v0
               ├── Uses Secrets: GITHUB_TOKEN, TAURI_SIGNING_PRIVATE_KEY, TAURI_SIGNING_PRIVATE_KEY_PASSWORD
               ├── Builds NSIS Installer (.exe)
               ├── Signs artifact (.sig)
               ├── Generates & uploads latest.json
               └── Publishes Draft/Release on GitHub Releases
```

### المتطلبات السرية في GitHub Repository Settings
| Secret | الغرض |
| :--- | :--- |
| `TAURI_SIGNING_PRIVATE_KEY` | المفتاح الخاص لتوقيع حزم التحديث (تتحقق منه `tauri-plugin-updater`) |
| `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` | كلمة مرور المفتاح الخاص |
| `GITHUB_TOKEN` | تلقائي من GitHub Actions مع صلاحية `contents: write` |

### قواعد الإصدارات (Semantic Versioning)
- توحيد رقم الإصدار بين:
  - `package.json` (`version`)
  - `src-tauri/tauri.conf.json` (`version`)
  - `src-tauri/Cargo.toml` (`[package].version`)
  - وسم Git (`vX.Y.Z`)
- إضافة سكربت تحقق صغير (`scripts/check-version-sync.mjs`) يُشغَّل في بداية الـ Release Workflow لمنع نشر إصدار بأرقام متضاربة.

### معايير قبول المرحلة 3
- [ ] وسم تجريبي (`v1.0.1-beta.1` أو `v1.1.0`) ينجح كاملاً في GitHub Actions بدون تدخل يدوي.
- [ ] صفحة Releases تحتوي على:
  - `POST_<version>_x64-setup.exe`
  - `POST_<version>_x64-setup.exe.sig`
  - `latest.json` (يحتوي على رابط التنزيل والتوقيع وملاحظات الإصدار).

---

## 5. المرحلة 4 — نظام التحديث الآلي داخل التطبيق (`tauri-plugin-updater`)

### الإعداد لمرة واحدة (توليد المفاتيح)
- توليد زوج مفاتيح التوقيع بأمر Tauri CLI (`npx tauri signer generate -w ~/.tauri/post.key`).
- حفظ النسخة الاحتياطية من المفتاح الخاص وكلمة مروره خارج المستودع في مكان آمن (فقدان المفتاح يمنع التحديث السلس للإصدارات المثبّتة مسبقاً).
- وضع المفتاح العام داخل `src-tauri/tauri.conf.json` مع تفعيل `"createUpdaterArtifacts": true`.

### نقطة التحديث (`endpoints`)
```text
https://github.com/<OWNER>/<REPO>/releases/latest/download/latest.json
```

### تجربة المستخدم في الواجهة (`UpdateCheckerCard.tsx` + `useAppUpdater.ts`)
- في بيئة الويب: يُخفى تلقائياً أو لا يستدعي أي واجهة Tauri.
- في بيئة المكتب (`Tauri`):
  1. **فحص صامت عند التشغيل** (بعد 5 ثوانٍ من جاهزية الواجهة، ولا يزعج المستخدم عند عدم الاتصال بالإنترنت).
  2. إذا وُجد إصدار أحدث: يظهر شريط إشعار هادئ داخل الواجهة (أو شارة صغيرة قرب زر الإعدادات) يعرض: رقم الإصدار الجديد + زر **«عرض التفاصيل»**.
  3. **نافذة تحديث آمنة بموافقة المستخدم الصريحة (`role="alertdialog"`):**
     - ملخص التغييرات (`notes` من `latest.json`).
     - شريط تقدّم التحميل (`progress`) بدون تجميد العمل.
     - زر **«تثبيت وإعادة التشغيل الآن»** وزر **«لاحقاً»**.
  4. زر يدوي **«التحقق من التحديثات»** داخل `AboutProjectModal` و`EngineControlModal`.
  5. **حماية البيانات قبل التحديث:** استدعاء `storageManager.flushPendingSave()` لضمان حفظ أي تعديل في الجلسة أو ملف `.post.json` قبل `relaunch()`.

### معايير قبول المرحلة 4
- [ ] التحقق من التوقيع الرقمي يرفض أي ملف محرّف أو غير موقّع.
- [ ] ترقية فعلية ناجحة من إصدار `v1.1.0` إلى `v1.1.1` عبر GitHub Releases.
- [ ] جميع الجلسات المحلية وملف العمل `.post.json` وإعدادات الامتثال تبقى سليمة 100% بعد التحديث.
- [ ] في حالة عدم توفر الإنترنت، لا تظهر أخطاء مزعجة للمستخدم.

---

## 6. مصفوفة المخاطر والحلول الاستباقية

| الخطر | الأثر | خطة المعالجة |
| :--- | :--- | :--- |
| تعارض حزم `unpdf` / `mammoth` مع التجميع في ملف تنفيذي واحد | عالٍ | اختبار مبكر على `windows-latest`؛ وخطة بديلة جاهزة بتضمين Node runtime مصغّر مع `dist-server/server.js`. |
| بقاء عملية `post-server` تعمل بعد إغلاق التطبيق | متوسط | ربط دورة حياة Sidecar بأحداث إغلاق النافذة في Rust + فحص تلقائي على منفذ حر. |
| تلف ملف `.post.json` عند انقطاع مفاجئ | عالٍ | كتابة ذرّية (`.tmp` → `rename`) + التحقق من `SHA-256` + تدوير آخر 7 نسخ احتياطية في `backups/`. |
| تضارب بين نسختين (مثلاً جهازين عبر OneDrive/Dropbox) | متوسط | كشف تغيير `mtime`/`checksum` قبل الكتابة + حوار دمج آمن بـ `mergeSessionsByUpdatedAt`. |
| فقدان مفتاح توقيع التحديثات | عالٍ | نسخ احتياطي مشفّر خارج الجهاز + توثيق إجراء التدوير (Key Rotation) في دليل الصيانة. |
| تحذيرات Windows SmartScreen | منخفض–متوسط | في البداية توقيع Updater فقط (أمن التحديث)، ويمكن مستقبلاً إضافة شهادة Windows Code Signing عند التوزيع المؤسسي الواسع. |

---

## 7. جدول التنفيذ الزمني المقترح

| المرحلة | المدة التقديرية | المخرجات الرئيسية |
| :--- | :--- | :--- |
| **المرحلة 1:** التخزين الموحّد | 1–2 أيام عمل | `src/utils/workspace-storage/*` + `WorkspaceStorageCard.tsx` + اختبارات وحدوية + تحقق بصري |
| **المرحلة 2:** تغليف Tauri v2 + Sidecar | 2–3 أيام عمل | `src-tauri/` + تشغيل محلي متكامل للخادم والموارد + اختبار PDF/DOCX/Offline |
| **المرحلة 3:** CI/CD نشر `.exe` | يوم عمل واحد | `.github/workflows/release-desktop.yml` + `scripts/check-version-sync.mjs` + أول Release تلقائي |
| **المرحلة 4:** التحديث الآلي الموقّع | يوم عمل واحد | `tauri-plugin-updater` + `useAppUpdater.ts` + `UpdateCheckerCard.tsx` + اختبار ترقية فعلية |

---

## 8. الخطوة التالية المباشرة

- [x] **تم تنفيذ المرحلة 1** داخل المستودع (`src/utils/workspace-storage/*` + `WorkspaceStorageCard.tsx` + `sidebar-storage-badge`).
- [x] **تم تجهيز المرحلة 2 داخل المستودع** (`src-tauri/` + `server/desktopEnv.ts` + `src/utils/apiBase.ts` + `tauriBridgeRuntime.ts` + `scripts/stage-desktop-sidecar.mjs` + `scripts/check-version-sync.mjs`).
- [x] **تم تجهيز المرحلة 3 داخل المستودع** (`.github/workflows/release-desktop.yml` + `scripts/bump-version.mjs` + `scripts/check-release-ready.mjs` + `RELEASE.md`). يتبقّى دفع وسم فعلي إلى GitHub لتشغيل أول بناء `windows-latest`.
- [x] **تم تنفيذ المرحلة 4 داخل المستودع** (`src-tauri/src/lib.rs` `post_check_update`/`post_install_update` + `src/utils/appUpdater.ts` + `src/hooks/useAppUpdater.tsx` + `UpdateCheckerCard.tsx` + `UpdatePromptDialog.tsx`). يتبقّى توليد مفتاح التوقيع وإضافة `TAURI_SIGNING_PRIVATE_KEY` لاختبار ترقية فعلية على Windows.
