# الدليل الجامع لمنصة **POST** — (`APP_GUIDE.md`)

> **الغرض من هذه الوثيقة:** مرجع واحد شامل ومكتفٍ ذاتياً يصف منصة **POST** بالكامل (المنتج، المعمارية، الخادم، الواجهة، الدستور التحريري، الأمان، التخزين، التحقق، والنشر). عند تزويد أي نموذج ذكاء اصطناعي أو مهندس بهذه الوثيقة وحدها، سيفهم بنية المشروع وقواعده وحدوده التشغيلية فوراً ودون تخمين.

---

## 1. تعريف المنصة والمبادئ غير القابلة للتفاوض

**POST** هي غرفة تحرير صحفي عربية (`RTL`) مفتوحة المصدر، تعمل بنمط **التخزين المحلي أولاً (`Local-First`)** دون إلزام بتسجيل الدخول، وبنظام **«أحضر مفتاحك» (`BYOK`)**، ومحرك **بحث حي مجاني في الويب**، ومحرك **حوكمة وتحقق دستوري آلي** مبني على `ALGERIA_EDITORIAL_LINE/` و`editorial-lexicon/`.

### القواعد الصارمة (لا تُنتهَك أبداً)
1. **عدم الإفصاح عن المرجعية التحريرية داخل المخرجات:** تظهر المنصة للقارئ باسم **POST** فقط. يُحظر كتابة أو التلميح في المقالات أو العناوين أو الميتاداتا إلى «الخط التحريري الجزائري» أو «توجه الدولة الجزائرية»؛ تُطبَّق الضوابط تلقائياً داخل السرد الصحفي الموضوعي.
2. **صفر تخزين للمفاتيح على الخادم (`Stateless BYOK`):** مفاتيح المستخدمين (`Gemini` / `Anthropic` / `OpenAI` / `OpenRouter` / `DeepSeek` / `Groq` / `xAI` / `Ollama`) تُحفَظ في المتصفح فقط (مع خيار تشفير `AES-GCM + PBKDF2-SHA256`)، وتُرسَل لكل طلب عبر ترويسات `x-byok-*` دون حفظها على القرص أو في السجلات أو النسخ الاحتياطية.
3. **لا مفاتيح OAuth في `localStorage` أو `sessionStorage`:** رمز دخول Google Drive (`drive.appdata`) يعيش حصراً في ذاكرة JavaScript (`inMemoryDriveToken`) ويُمسَح عند تسجيل الخروج.
4. **متغيرات البيئة الاختيارية لا تُضاف إلى `.env.example`:** تُضبط القيم الافتراضية الآمنة داخل كود الخادم (`ALLOW_LOCAL_LLM=false`، بينما `GDELT` وخلاصات `Tier-A` مفعّلة افتراضياً `true`).
5. **أمان الحماية والتشغيل داخل `iframe`:**
   - لا تُستخدم `window.alert` أو `window.confirm` أو `window.open` لتدفقات التأكيد؛ تُستخدم عناصر تأكيد مضمّنة (`role="alertdialog"`).
   - حماية `SSRF` إلزامية عبر `isSafePublicHttpUrl`، وتفعيل `COOP: same-origin-allow-popups` (دون `X-Frame-Options: DENY`).
   - يُبنَى `systemInstruction` **حصراً على الخادم** (حد أمان سلطوي؛ لا يُقبَل من العميل).
6. **تعديل الدستور يدوي ومُحوكَم:** الدستور لا يولّد تعديلات ذاتية تلقائياً؛ أي تعديل يتم يدوياً في Markdown و`editorial-lexicon/` ثم يُجمَّع ويُفحَص بـ `npm run compile:policy && npm run validate:constitution && npm run eval:constitution`.

---

## 2. التقنية والمكوّنات الأساسية

| الطبقة | التقنية |
| :--- | :--- |
| **الواجهة الأمامية** | `React 19`, `TypeScript`, `Vite 8` (تقسيم حزم Rolldown), `Tailwind CSS v4` |
| **الأيقونات والهوية** | `lucide-react`, ثلاثية ألوان: خلفية فاتحة `#F6F6F5`، داكنة `#18181B`، أحمر مميّز `#F40009`، أزرار بدون حدود (`0px stroke`) |
| **الخادم الخلفي** | `Express` (يعمل مع `vite.middlewares` في التطوير، ويُجمَّع بـ `esbuild` إلى `dist-server/server.js` للإنتاج على المنفذ `3000`) |
| **الذكاء الاصطناعي** | `@google/genai` (Gemini) + `Anthropic Messages API` + موصّل موحّد متوافق مع OpenAI (`OpenAI`, `OpenRouter`, `DeepSeek`, `Groq`, `xAI`, `Ollama`/`vLLM`) |
| **التخزين المحلي** | `IndexedDB` (`v3` بما في ذلك مخزن `fact_ledger`) + `localStorage` (`post_sessions_v1` + تفضيلات الواجهة) |
| **المزامنة الاختيارية** | Google Drive `appDataFolder` (بصمة `SHA-256` ودمج بـ `updatedAt`) + دعم مؤسسي اختياري لـ `Firebase / Firestore` |
| **استخراج الوثائق والتصدير** | `unpdf` (PDF)، `mammoth` (DOCX)، `docx` (توليد ملفات Word `RTL` بكسل-كسول `lazyDocx`)، JSON-LD، HTML مستقل، NewsML-G2 XML |
| **التشغيل بدون اتصال (PWA)** | `public/manifest.webmanifest` + `public/sw.js` + `OfflineBanner` + صف إعادة محاولة `offlineQueue.ts` |

---

## 3. دورة حياة الطلب الكاملة (End-to-End Pipeline)

```text
[طلب الصحفي + وضع التحرير + مرفقات/روابط]
        │
        ▼
1. POST /api/editorial/chat  (server/routes/editorialRoutes.ts)
        ├─ استخلاص وتنظيف المرفقات والروابط (documentExtractor.ts)
        ├─ بناء استعلام بحث ثلاثي اللغة (AR/FR/EN) + Second-Hop check (trilingualQuery.ts)
        ├─ بحث حي متوازٍ بلا مفتاح: GDELT + Google/Bing RSS + Tier-A RSS + Wikipedia + SearXNG (اختياري)
        │   └─ بث حدث SSE من نوع `evidence` بملف أدلة مرقّم [S1]..[S10] وتعارضات المصادر
        ├─ بناء التعليمات السلطوية على الخادم: buildEditorialSystemInstructionParts(...)
        │   ├─ staticPrefix (بادئة ثابتة متطابقة حرفياً لكل وضع لتعظيم الكاش: 86%–96%)
        │   └─ dynamicSuffix (زاوية الطلب + الملف الجيوسياسي + شريحة المعجم + مقتطف 2.20/5.6 عند الحاجة + الأدلة)
        ├─ بث الاستجابة SSE عبر المزوّد المختار مع كاش فعلي:
        │   ├─ Anthropic: cache_control: { type: 'ephemeral' } على staticPrefix
        │   ├─ OpenAI: prompt_cache_key حسب الوضع
        │   └─ Gemini: Implicit Prefix Caching + تسجيل cachedContentTokenCount
        ▼
2. ما بعد التوليد على المتصفح (0 توكن إضافي)
        ├─ المحرك الحتمي (policyGuardrails.ts): فحص 56 حاجز LEX + 37 تنبيه ADV + حداثة الأرقام + تعارض المصالح
        ├─ مدقق الأرقام والتواريخ (factVerifier.ts) مقابل مقتطفات [S1]..[S10]
        ├─ كاشف التشابه والاقتباس الحرفي (overlapGuard.ts)
        ├─ محلل الحِرَفية العربية (arabicCraftAnalyzer.ts): كليشيهات، افتتاحيات، إيقاع الجمل، مبني للمجهول، تكرار
        ├─ بطاقة الجودة (QA Scorecard): Gate-0 + 5 معايير من 100
        ├─ دفتر الحقائق الحي (livingFactLedger.ts): حفظ الحقائق بتاريخ صلاحية وبصمة SHA-256
        ▼
3. الإصلاح الجراحي والتصدير
        ├─ إصلاح فوري حتمي (safe_swap) أو تعديل فقرة واحدة فقط عبر /api/editorial/rewrite-segment
        ├─ معاينة حية (PublishPreviewModal) + فرق المراجعات (RevisionDiffModal)
        └─ تصدير إلى DOCX / HTML / SEO JSON-LD / WordPress / Ghost / Webhook / NewsML-G2
```

---

## 4. الأوضاع التحريرية الـ12 (`EditorialMode`)

1. `auto` — توجيه تلقائي كامل حسب طبيعة الطلب.
2. `article` — مقال تحليلي معمق (`clean` صافي للنشر أو `audited` مفصّل بتدقيق الوثائق).
3. `debunk` — تفكيك دعاية وسرديات وتضليل رقمي وبصري (`2.16` + `4.5`).
4. `short_video` — سكريبت فيديو قصير / ريلز (`7.2` + `4.5`).
5. `infographic` — كاروسيل وخرائط وبيانات بصرية (`4.1` + `4.4` + `4.5` + `7.1` + `7.2`).
6. `quick_post` — بوست تحليلي سريع فائق الخفة.
7. `interview` — مقابلة استقصائية / بودكاست (`2.18`).
8. `foresight` — استشراف ومصفوفة قرار وسيناريوهات (`2.17`).
9. `strategic_inference` — استنتاج استراتيجي عند الصمت الرسمي (`2.13`).
10. `grey_zone` — تفكيك منطقة رمادية دبلوماسية أو اقتصادية (`2.15`).
11. `qa_audit` — فحص جودة شامل ومحامي الشيطان (`2.10` + `2.12` + كامل الطبقات الإدارية والقانونية).
12. `crisis_response` — إدارة أزمة / تصحيح أو سحب بعد النشر (`3.5` + `5.3`).

---

## 5. الدستور التحريري (الإصدار V6.0) وتحسين التوكنز

تعيش المصادر الحاكمة في مجلدين أساسيين (**لا يُحذفان ولا يُعاد تسميتهما**):
- **`ALGERIA_EDITORIAL_LINE/`**: 8 طبقات مرقّمة (`00_` إلى `07_`)، بإجمالي **55 وثيقة تشغيلية** محمّلة وقت التشغيل و**56 ملف حوكمة مفحوص** بصفر أخطاء.
- **`editorial-lexicon/`**: شظايا معيارية تُجمَّع آلياً عبر `scripts/compile-ai-policy.mjs` إلى `2.3A_Sovereign_Lexicon_Guardrails.json` (`v6.0`) و`00_AI_Policy_Pack.json` (`v1.6`).

### الأرقام المعتمدة للدستور V6.0
| المقياس | القيمة الموثّقة |
| :--- | :---: |
| الملفات الاستراتيجية (`2.19`) | **5** (`ALG-SAHEL`، `ALG-CORRIDOR`، `ALG-ECON`، `ALG-DIPLO`، `ALG-SHIELD`) |
| البروتوكول الجامع للموضوع المجهول والنبرة (`2.20`) | `META-FALLBACK` (5 محاور) + النقد البنّاء (4 أركان) + **6** سجلات نبرة |
| مصفوفة المرجعيات التشريعية (`5.6`) | **7+** ركائز قانونية موثّقة (منها `18-07` و`JORADP` ومنع الارتجال القانوني) |
| المعاجم القطاعية (`editorial-lexicon/domains/`) | **19** معجماً (منها `SOCIAL-LABOR`, `DISASTER-CRISIS`, `EDUCATION-YOUTH`, `CULTURE-SPORT-MEMORY`) |
| مصفوفة التكافؤ ثلاثية اللغة (`AR / FR / EN`) | **110** مصطلحات (`TRI-001..110`) |
| الحواجز الحتمية / التنبيهات الاستشارية | **56** حاجزاً (`LEX-001..056`) / **37** تنبيهاً (`ADV-001..037`) |
| أمثلة التباين الحاد (`contrast_pairs.json`) | **40** مثالاً (`مرفوض ← معتمد`) |
| الاختبارات الذهبية (`scripts/eval-constitution.mjs`) | **45/45** ناجحة |
| اختبارات الوحدة (`npm test`) | **208/208** ناجحة |

### هندسة تقليص التوكنز والكاش (القياس الفعلي)
يُبقي النظام ملفات Markdown كاملة للمراجعة البشرية، لكنه يُقطِّرها وقت التشغيل حسب الوضع (`distillRuleForAI` + `distillRuleForMode` + `shouldSkipDocInPrompt` + `buildConditionalDynamicRuleAddendum`):

| الوضع | قبل (حرف) | بعد (حرف) | الوفر | التوكنز المقدّرة | حصة البادئة الثابتة |
| :--- | :---: | :---: | :---: | :---: | :---: |
| `quick_post` | 108,311 | **28,459** | **-74%** | ~8,131 | 86% |
| `short_video` | 123,401 | **36,240** | **-71%** | ~10,354 | 87% |
| `article` | 138,277 | **58,888** | **-57%** | ~16,825 | 92% |
| `debunk` | 140,548 | **67,735** | **-52%** | ~19,353 | 93% |
| `qa_audit` | 150,753 | **117,873** | **-22%** | ~33,678 | 96% |

> تُحقَن النصوص التفصيلية لكل من `2.20` (عند غياب تطابق استراتيجي أو وجود أزمة/مساءلة محلية) و`5.6` (عند رصد مؤشرات قانونية أو قضائية أو خصوصية) داخل `dynamicSuffix` فقط حتى تبقى البادئة الثابتة متطابقة حرفياً (`byte-identical`).

---

## 6. خريطة المستودع الكاملة

```text
/
├── APP_GUIDE.md                    # هذه الوثيقة (الدليل الجامع لكل التطبيق والذكاء الاصطناعي)
├── AGENTS.md                       # ملخص تسليم سريع لمطوّري البرمجيات ووكلاء التطوير
├── README.md                       # واجهة المشروع والتشغيل السريع
├── SECURITY.md / security_spec.md  # سياسة الأمان ومواصفات قواعد Firestore
├── CONTRIBUTING.md / LICENSE       # إرشادات المساهمة ورخصة MIT
├── server.ts                       # نقطة دخول Express + Vite dev / static prod (PORT 3000)
├── server/
│   ├── aiProvider.ts               # تنسيق المزوّدين المتعددين والـ BYOK والـ failover
│   ├── byok.ts                     # تحليل ترويسات x-byok-* وحماية SSRF/Localhost
│   ├── constitutionLoader.ts       # تحميل الدستور التحريري وأصول السياسات عند الإقلاع
│   ├── documentExtractor.ts        # استخلاص PDF (unpdf) وDOCX (mammoth)
│   ├── imageSearch.ts              # بحث صور تحريرية آمن
│   ├── observability.ts            # X-Request-Id وسجلات JSON محجوبة الأسرار
│   ├── requestValidation.ts        # التحقق الصارم من حمولات الطلبات
│   ├── security.ts                 # ترويسات الأمان، SSRF، ومحدد المعدل (rate limiter)
│   ├── ttlCache.ts                 # ذاكرة مؤقتة TTL للبحث الحي (15 دقيقة)
│   ├── webResearch.ts              # خط البحث الموازي ومصفوفة الأدلة [S1]..[S10]
│   ├── providers/                  # gemini.ts, anthropic.ts, openaiCompatible.ts, config.ts, types.ts, utils.ts
│   ├── research/                   # articleExtractor.ts, freeSearchEngines.ts, tierAFeeds.ts, trilingualQuery.ts
│   └── routes/                     # systemRoutes.ts, editorialRoutes.ts, documentRoutes.ts
├── src/
│   ├── main.tsx                    # ErrorBoundary + FirebaseProvider + App + OfflineBanner + SW
│   ├── App.tsx                     # صدفة مساحة العمل مع تحميل كسول (lazy) للنوافذ الثقيلة
│   ├── index.css                   # Tailwind v4 + توكنز الهوية + Editorial Motion + light-sweep border
│   ├── firebase.ts                 # تهيئة Firebase واحدة + drive.appdata OAuth
│   ├── types/editorial.ts          # الأنواع المركزية الموحدة
│   ├── context/                    # WorkspaceUIContext, RulesContext, SessionsContext (+ actions/derivations)
│   ├── features/                   # تصديرات barrel: audio, constitution, editor, export, sync, workspace
│   ├── hooks/                      # useEditorialStream, usePartialEditorialActions, useLivingFactLedger, useCloud*, usePWAInstall, ...
│   ├── components/
│   │   ├── WorkspaceHeader.tsx     # الشريط العلوي المتجاوب (قائمة MoreVertical للهاتف < sm + تبديل ثيم عالي التباين)
│   │   ├── EditorialSidebar.tsx    # اللوحة الجانبية (296px): الجلسات، الدستور، المرفقات، وحدة التحكم، دفتر الحقائق
│   │   ├── ChatComposer.tsx        # صندوق الكتابة بإطار light-sweep (أبيض في الداكن / أحمر في الفاتح)، مرفقات، روابط
│   │   ├── ChatThread.tsx          # بطاقات المقال، شريط القراءة RTL، IntegrityStrip، GuardrailAudit، QA، Craft، التصدير
│   │   ├── ResearchOverlay.tsx     # غطاء البحث الحي بخط المسح البصري
│   │   ├── EngineControlModal.tsx  # لوحة المزوّدين، خزنة BYOK، مزامنة Drive، ودليل البيئة
│   │   ├── RulesDrawer.tsx         # إدارة الدستور، التعارضات، معاينة المعجم، واختبار الأثر
│   │   ├── PublishPreviewModal.tsx # معاينة وتحرير حي منقسم وحزمة النشر
│   │   ├── RevisionDiffModal.tsx   # مقارنة التعديلات سطراً بسطر وكلمة بكلمة بالعربية
│   │   ├── RuleDocumentModal.tsx   # عارض الوثيقة الدستورية
│   │   ├── OnboardingModal.tsx / AboutProjectModal.tsx / OfflineBanner.tsx / PWAInstallButton.tsx
│   │   └── ui/RollingNumber.tsx    # عدّاد أرقام متدحرج (tabular-nums) يحترم prefers-reduced-motion
│   └── utils/
│       ├── editorial-rules/        # layers, modes, documents, auditPartition, promptOptimizer, prompts, prompt-parts/*
│       ├── policy-guardrails/      # types, lexicon, checks, dossiers, quantitative, qaScore
│       ├── word-export/            # constants, docxBlocks, docxBuilder, htmlBuilder, lazyDocx, plainText
│       ├── factVerifier.ts         # تحقق الأرقام والتواريخ من المصادر
│       ├── arabicCraftAnalyzer.ts  # محلل الرصانة والأسلوب العربي (بلا استدعاء API)
│       ├── livingFactLedger.ts     # دفتر الحقائق الحي مع TTL وبصمة SHA-256
│       ├── evidenceBlueprint.ts    # مخطط الأدلة قبل الكتابة
│       ├── overlapGuard.ts         # كاشف التشابه والاقتباس الحرفي
│       ├── repairPlanner.ts        # تخطيط الإصلاح الدفعي بدون تداخل
│       ├── inlineLinter.ts         # تلوين الخروقات داخل الفقرات
│       ├── constitutionDownload.ts # تنزيل ملف واحد أو أرشيف ZIP UTF-8 كامل للدستور
│       ├── byokStorage.ts / byokCrypto.ts
│       ├── driveAppDataSync.ts / backupIntegrity.ts / evidenceHash.ts
│       ├── editorialWorkflow.ts / cmsConnectors.ts / policyPack.ts
│       ├── publishToolkit.ts / tokenMeter.ts / offlineQueue.ts
│       └── storage.ts / indexedDbStorage.ts / preferencesStorage.ts / search.ts / textDiff.ts
├── scripts/
│   ├── compile-ai-policy.mjs       # يجمّع editorial-lexicon/ + ALGERIA_EDITORIAL_LINE/ → 00_AI_Policy_Pack.json
│   ├── lib/lexiconCompiler.mjs     # تجميع والتحقق من تطابق شظايا المعجم
│   ├── validate-constitution.mjs   # فحص سلامة وتزامن جميع ملفات الحوكمة (56 ملفاً)
│   ├── eval-constitution.mjs       # 45 اختباراً ذهنياً للتحقق من صمود الدستور
│   └── check-bundle-budget.mjs     # بوابة ميزانية حجم الحزمة للواجهة والخادم
├── ALGERIA_EDITORIAL_LINE/         # الدستور التحريري الكامل (55 ملفاً تشغيلياً)
├── editorial-lexicon/              # شظايا المعجم (meta, guards, advisories, trilingual, contrast_pairs, domains/*)
├── policy-pack/manifest.example.json
├── deploy/searxng/settings.yml     # إعداد البحث الذاتي الاختياري SearXNG
├── public/                         # manifest.webmanifest, sw.js, icon.svg, أيقونات PWA
├── Dockerfile & docker-compose.yml # بناء إنتاجي متعدد المراحل + ملف تعريف اختياري with-search
├── .github/workflows/ci.yml        # فحص check:prod + npm test
└── firestore.rules / firestore.rules.test.ts / firebase-blueprint.json
```

---

## 7. عقد الخادم الخلفي (`API Contract`)

| المسار | الوظيفة | حد المعدل |
| :--- | :--- | :--- |
| `GET /api/health` | فحص الحياة وإعدادات الأمان الافتراضية (`localLlmAllowed`, `gdeltEnabled`, `tierAFeedsEnabled`) | بلا حد |
| `GET /api/ready` | فحص الجاهزية | بلا حد |
| `GET /api/providers` | قائمة المزوّدين المهيئين على الخادم (بلا أي مفاتيح) | بلا حد |
| `POST /api/providers/test` | اختبار حي لمفتاح BYOK أو مزوّد الخادم | `15 rpm` |
| `POST /api/providers/models` | جلب النماذج المتاحة حياً للمزوّد | `15 rpm` |
| `GET /api/editorial/rules` | بيانات وملفات الدستور المحمّلة | بلا حد |
| `GET /api/editorial/images` | بحث صور تحريرية | `RATE_LIMIT_RPM * 2` |
| `POST /api/editorial/extract-document` | رفع واستخراج ملف (مسجّل **قبل** `express.json`) | `max(10, RATE_LIMIT_RPM)` |
| `POST /api/editorial/chat` | توليد المقالات والتحويل عبر SSE | `RATE_LIMIT_RPM` |
| `POST /api/editorial/rewrite-segment` | إعادة صياغة جراحية لفقرة واحدة أو دفعة إصلاح | `RATE_LIMIT_RPM` |

### ترويسات `BYOK`
- `x-byok-provider`: `gemini | anthropic | openai | openrouter | deepseek | groq | xai | ollama`
- `x-byok-key`: مفتاح المستخدم (يُقَصّ ويُنظَّف بحد أقصى 512 حرفاً)
- `x-byok-base-url`: رابط مخصص (يمرّ عبر `isAllowedByokBaseUrl`؛ الروابط المحلية تتطلب `ALLOW_LOCAL_LLM=true`)
- `x-byok-model`: اسم نموذج اختياري (يمرّ عبر `sanitizeRequestedModelName`)

---

## 8. الواجهة، الحركة، والأداء

- **الهوية البصرية:** 3 ألوان فقط (`#F6F6F5` نهاراً، `#18181B` ليلاً، `#F40009` أحمر مميّز) + دعم `RTL` أصيل.
- **نظام الحركة التحريري (`Editorial Motion System`):** CSS نقي بدون مكتبات خارجية ويحترم `prefers-reduced-motion`:
  - `RollingNumber` لأرقام الجودة والمؤشرات.
  - خطوط نشطة منزلقة (`sliding rails`) في تبويبات اللوحة الجانبية ومبدّل وضع العرض.
  - شريط تقدّم القراءة العلوي `RTL` يعمل بـ `requestAnimationFrame`.
  - خط مسح بصري على `ResearchOverlay`، وختم `SHA-256` داخل `ArticleIntegrityStrip`، وميض `post-diff-sweep` بعد التعديل، ودخول هادئ لصندوق الكتابة، ودوران ناعم لأيقونة الثيم.
  - **تأثير `light-sweep` على إطار صندوق الكتابة (`.post-prompt-sweep`):** لمعان أبيض في الوضع الداكن ولمعان أحمر (`#F40009`) في الوضع الفاتح عند التحويم والتركيز، مع الحفاظ على الحد الزمردي عند سحب الملفات.
- **التجربة على الهاتف (`390px`):** شريط علوي مبسّط مع قائمة تجاوز (`MoreVertical`) وتباين واضح لأيقونة الثيم.
- **تقسيم الحزمة (Rolldown Code Splitting):** فصل `vendor-firebase`, `vendor-react`, `vendor-icons` وتحميل كسول لـ `WorkspaceHeader`, `EditorialSidebar`, `ChatThread`, والنوافذ الثقيلة، مما خفّض حجم نقطة الدخول `index-*.js` من `~1.65 MB` إلى **`~289 kB` (~81 kB gzip)**.

---

## 9. الأوامر الأساسية ودورة التحقق

```bash
# التطوير المحلي على المنفذ 3000
npm run dev

# الحزمة الكاملة للتحقق قبل الإنتاج
# (compile:policy + validate:constitution + eval:constitution + tsc + eslint rules + vite build + esbuild server + check:bundle)
npm run check:prod

# جميع اختبارات الوحدة (208 اختباراً via node:test + tsx)
npm test

# أوامر الدستور منفصلة
npm run compile:policy
npm run validate:constitution
npm run eval:constitution

# بناء وتشغيل Docker
docker compose up -d --build
docker compose --profile with-search up -d --build   # مع SearXNG
```

### ملاحظات سريعة عند التعديل أو الاختبار الآلي
1. عند استخدام `Playwright`، لا تنتظر `networkidle` (لأن اتصال Vite/Firestore يبقى مفتوحاً)؛ انتظر العناصر المرئية مباشرةً (`domcontentloaded` + locators).
2. أي تعديل في `ALGERIA_EDITORIAL_LINE/` أو `editorial-lexicon/` أو `scripts/` يتطلب إعادة تشغيل `npm run compile:policy && npm run validate:constitution && npm run eval:constitution`.
3. أي تعديل في `firestore.rules` يجب أن يُزامَن مع `security_spec.md` و`firestore.rules.test.ts` ويُفحَص بـ `npm run lint:rules`.
4. البنود الاختيارية المستقبلية (خارج نطاق المستودع الحالي): اختبارات E2E متكاملة في CI، تعليقات المسارات المتعددة المستخدمين (`Track Changes`)، تدقيق `WCAG 2.1 AA` الكامل، وتكاملات البنية المؤسسية (`SSO / OIDC`, `Air-Gapped On-Prem`, وموصلات الوكالات المدفوعة).

---

## 10. عقود البيانات والأنواع والتخزين وبروتوكول SSE (`Data Contracts & Protocols`)

هذا القسم يثبّت الأنواع الفعلية والمفاتيح الدقيقة كما هي في الكود المصدري لتجنّب أي تخمين عند التطوير أو إصلاح الأعطال.

### 10.1 الأنواع الجوهرية (`src/types/editorial.ts`)

```ts
export type EditorialMode =
  | 'auto' | 'article' | 'debunk' | 'short_video' | 'infographic'
  | 'quick_post' | 'interview' | 'foresight' | 'strategic_inference'
  | 'grey_zone' | 'qa_audit' | 'crisis_response'; // 12 وضعاً

export type ArticleOutputFormat = 'clean' | 'audited';

export type EditorialAngle =
  | 'auto' | 'geo' | 'timing' | 'money' | 'discourse' | 'ripple'
  | 'gz_opportunity' | 'gz_economic' | 'gz_geographic'
  | 'debunk_fallacies' | 'debunk_timing' | 'debunk_numbers'
  | 'red_team_only' | 'gate0_only'
  | 'crisis_digital' | 'crisis_correction' | 'custom'; // 17 قيمة (16 + custom)

export type GovernanceLayerId =
  | '05_legal' | '02_editorial' | '03_operational' | '01_strategic'
  | '00_governance' | '07_brand' | '04_visual' | '06_analytical' | 'custom';

export interface EditorialRuleFile {
  id: string; filename: string; relativePath: string;
  layerId: GovernanceLayerId; layerLabel: string; priority: number;
  title: string; content: string; enabled: boolean; isDefault: boolean; updatedAt: string;
}

export interface ChatSession {
  id: string; title: string; mode: EditorialMode;
  angle?: EditorialAngle; customAngle?: string; articleFormat?: ArticleOutputFormat;
  messages: ChatMessage[]; createdAt: number; updatedAt: number;
}

export interface ChatMessage {
  id: string; role: 'user' | 'model'; text: string;
  mode?: EditorialMode; angle?: EditorialAngle; customAngle?: string; articleFormat?: ArticleOutputFormat;
  attachments?: EditorialAttachment[]; provider?: string; model?: string;
  sources?: WebGroundingSource[]; evidenceTelemetry?: EvidenceTelemetry;
  webSearchEnabled?: boolean; revisions?: MessageRevision[];
  createdAt: number; error?: string;
}

export interface WebGroundingSource {
  title: string; url: string; tier?: 'A' | 'B' | 'BG'; snippet?: string;
  pubDate?: string; sourceLabel?: string;
  freshness?: 'breaking' | 'recent' | 'aging' | 'archive' | 'undated';
  retractedOrCorrected?: boolean; lang?: 'ar' | 'fr' | 'en';
}

export interface EvidenceTelemetry {
  corroborated: CorroboratedFigure[]; contradictions: SourceContradiction[];
  activeEngines: string[]; durationMs: number; cacheHit?: boolean;
  retractedCount?: number; secondHopTriggered?: boolean; languagesUsed?: string[];
}

export type PartialRewriteAction =
  | 'deepen_numbers' | 'simplify' | 'diplomatic'
  | 'apply_guidance' | 'humanize_newsroom' | 'silent_chief_editor';

export type RevisionSourceAction =
  | 'initial' | 'auto_fix' | 'inline_lint' | 'partial_rewrite'
  | 'batch_repair' | 'manual_edit' | 'headline_swap' | 'correction_53' | 'restore';

export type CalibrationEventType =
  | 'guardrail_autofix' | 'partial_rewrite' | 'inline_lint_fix'
  | 'gate0_override' | 'source_shield_redact' | 'correction_53_generated';

export interface EnginePreferences {
  provider: AiProviderSelection;
  openaiPreset?: 'openai' | 'deepseek' | 'groq' | 'xai';
  modelOverrides: Partial<Record<string, string>>;
  defaultArticleFormat: ArticleOutputFormat;
  defaultWebSearch: boolean;
  defaultIncludeImages: boolean;
}
```

### 10.2 عقود التدقيق وبطاقة الجودة (`src/utils/policy-guardrails/types.ts`)

| النوع | الحقول الأساسية | تنبيه حاسم |
| :--- | :--- | :--- |
| `GuardrailAuditResult` | `{ passed: boolean, errorCount, warningCount, findings: DeterministicGuardFinding[], advisoryFindings?: AdvisoryAuditFinding[] }` | الحقل اسمه **`passed`** وليس `gate0Passed`. |
| `ArticleQaScorecard` | `{ totalScore, gate0Passed, qa004Capped, verdict, verdictLabelAr, criteria (QA-001..QA-005), topImprovements[], guardrailAudit, metrics? }` | `verdict`: `'publish_ready' \| 'quick_review' \| 'rebuild' \| 'blocked_gate0'`. |
| `RuleReviewStatus` | `{ status, lastReviewed, reviewCycle, ageDays, maxDays, labelAr }` | `status`: `'fresh' \| 'due_soon' \| 'overdue' \| 'untracked'`. |

### 10.3 مخطط `IndexedDB v3` (`src/utils/indexedDbStorage.ts`)

- **اسم القاعدة:** `post_workspace_db_v1` — **الإصدار:** `IDB_SCHEMA_VERSION = 3`
- **صيغة النسخ الاحتياطي:** `'post-workspace-backup/v1'` (سقف التحقق `50MB`، وتنقية ضد `prototype pollution` عبر `Object.create(null)` لخرائط `editedRules` و`hiddenAuditByMsg`).

| الإصدار | الـ Object Store | المفتاح / المحتوى |
| :---: | :--- | :--- |
| `v1` | `workspace_kv` | مفاتيح `sessions_v1` و`migrated_from_local_v1` (الترحيل التلقائي للجلسات الكبيرة من `localStorage`). |
| `v2` | `meta_kv` | إصدار المخطط والبيانات الوصفية للمزامنة بدون اتصال. |
| `v3` | `fact_ledger` | `keyPath: 'id'` — بحد أقصى `500` سجل `LivingFactEntry` بتاريخ صلاحية وبصمة `SHA-256`. |

### 10.4 خريطة جميع مفاتيح `localStorage` (22 مفتاحاً)

| المجموعة | المفاتيح الدقيقة | المصدر |
| :--- | :--- | :--- |
| **الجلسات والدستور والحالة (10)** | `post_sessions_v1`, `post_active_session_v1`, `post_custom_rules_v1`, `post_disabled_rule_ids_v1`, `post_edited_rules_v1`, `post_engine_prefs_v1`, `post_hidden_audit_map_v1`, `post_calibration_log_v1`, `post_gate0_overrides_v1`, `post_rule_versions_v1` | `src/utils/storage.ts` |
| **تفضيلات الواجهة والصوت (8)** | `post_ui_theme_v1`, `post_sidebar_collapsed_v1`, `post_sidebar_width_v1`, `post_sidebar_tab_v1`, `post_composer_height_v1`, `post_composer_collapsed_v1`, `post_preview_split_pct_v1`, `post_audio_prefs_v1` | `src/utils/preferencesStorage.ts` |
| **خزنة BYOK (1 — سرّي)** | `post_byok_config_v1` (**يُحذف صراحةً** من النسخ الاحتياطية في `backupIntegrity.ts` و`byokStorage.ts`) | `src/utils/byokStorage.ts` |
| **المقاييس والعمل دون اتصال (3)** | `post_token_usage_v1`, `post_offline_queue_v1`, `post_fact_ledger_v1` (بديل احتياطي لـ IDB) | `tokenMeter.ts`, `offlineQueue.ts`, `livingFactLedger.ts` |

### 10.5 بروتوكول البث الحي `SSE` (`src/hooks/editorial-stream/sseClient.ts`)

يرجع `POST /api/editorial/chat` دفق أحداث `data: <JSON>\n\n` يقرؤها `parseSseBuffer(buffer)`:

```ts
type EditorialSseEvent =
  | { type: 'chunk'; text: string }
  | { type: 'evidence'; sources: WebGroundingSource[]; telemetry: EvidenceTelemetry }
  | { type: 'sources'; sources: WebGroundingSource[] }
  | { type: 'meta'; provider: string; model: string }
  | { type: 'error'; message?: string };
```

- أي استجابة `401` أو `403` تستدعي `notifyAccessGateRequired()` (`src/utils/accessGate.ts`) لفتح بوابة الوصول دون كسر الواجهة.

---

## 11. خريطة تدفق الحالة والسياقات (`State & Context Graph`)

الهرمية صارمة باتجاه واحد لتجنّب إعادة التصيير غير الضرورية:

```text
WorkspaceUIContext  (الأعلى: واجهة ونوافذ فقط، مستقل تماماً)
        │
        ▼
   RulesContext     (يغلف useEditorialRules + useCloudRulesSync)
        │
        ▼
  SessionsContext   (يستهلك WorkspaceUIContext + RulesContext ويجمع كل محركات مساحة العمل)
```

| السياق | الحالة المملوكة والعمليات الأساسية | الهوكات المدمجة |
| :--- | :--- | :--- |
| **`WorkspaceUIContext`** | النوافذ والأدراج (`rulesDrawerOpen`, `engineControlOpen`, `aboutModalOpen`, `docModalState`, `revisionDiffMessageId`)، أبعاد التخطيط (`sidebarCollapsed`, `composerHeight`, `composerCollapsed`, `mobileSidebarOpen`, `isResizingComposer`)، بحث المقال (`articleSearch*`)، الثيم (`uiTheme` وتطبيق صنف `dark` على `<html>`)، وتحذير امتلاء التخزين (`storageQuotaWarning`). | — |
| **`RulesContext`** | `baseRules`, `customRules`, `disabledRuleIds`, `editedRules`, `ruleVersions`, `effectiveRules`, `activeRulesCount`، وعمليات CRUD وإعادة الضبط والحذف المتزامن سحابياً. | `useEditorialRules`, `useCloudRulesSync` |
| **`SessionsContext`** | `sessions`, `activeSessionId`, `entryFlow`, `mode`/`angle`/`customAngle`, `enginePrefs`, `selectedProvider`, `includeImages`, `enableWebSearch`, `calibrationEvents`, `hiddenAuditByMsg`, `gate0Overrides`، واختصار `Ctrl/Cmd+F` لبحث المقال. | `useEditorialAttachments`, `useArticleSpeech`, `useWorkspacePersistence`, `useEditorialStream`, `usePartialEditorialActions`, `useCloudArchiveSync`, `useSessionActions`, `useSessionDerivations`, `useWorkspaceExports` |

### ترتيب الوسطاء (`Middleware Order`) الحرج في `server.ts`

1. `app.disable('x-powered-by')` و`app.set('trust proxy', 1)`
2. `securityHeadersMiddleware` ثم `requestLoggerMiddleware`
3. محددات المعدل (Sliding-Window): `upload = max(10, RATE_LIMIT_RPM)`, `chat = RATE_LIMIT_RPM`, `image = RATE_LIMIT_RPM * 2`, `providerTest = 15`
4. **`registerDocumentRoutes(app, uploadRateLimiter)`** — **إلزامي قبل `express.json()`** لأن رفع الملفات الخام يتلف إن مرّ عبر محلل JSON
5. `app.use(express.json({ limit: '2mb' }))`
6. `registerSystemRoutes` ثم `registerEditorialRoutes`
7. `vite.middlewares` في التطوير (يحترم `DISABLE_HMR=true`) **أو** ملفات `dist/` الثابتة مع `SPA fallback` إلى `dist/index.html` في الإنتاج
8. إغلاق آمن على `SIGTERM` / `SIGINT` بمهلة قسرية `5` ثوانٍ

---

## 12. وصفات التوسعة الجاهزة (`How-To Extension Recipes`)

اتّبع هذه القوائم بالترتيب الحرفي عند إضافة أي قدرة جديدة لضمان عدم كسر التجميع أو الاختبارات أو الكاش:

### 12.1 إضافة وضع تحريري جديد (`EditorialMode`)
1. `src/types/editorial.ts` — أضف الاسم إلى اتحاد `EditorialMode` (و`EditorialAngle` إن لزم).
2. `src/utils/editorial-rules/modes.ts` — عرّف بطاقة الوضع والاسم العربي والأيقونة والوصف.
3. `src/utils/editorial-rules/layers.ts` — اربط الطبقات ذات الأولوية بالوضع.
4. `src/utils/editorial-rules/documents.ts` — حدّد أي وثائق تُضمَّن أو تُستثنى عبر `shouldSkipDocInPrompt`.
5. `src/utils/editorial-rules/prompt-parts/directives.ts` — أضف توجيه الوضع إلى القسم الثابت (`staticPrefix`).
6. `src/utils/editorial-rules/promptOptimizer.ts` — اضبط ميزانية التقطير للحفاظ على حصة `staticPrefix` المرتفعة.
7. `scripts/eval-constitution.mjs` — أضف اختباراً ذهنياً يغطي الوضع الجديد، ثم شغّل `npm run check:prod`.

### 12.2 إضافة حاجز حتمي (`LEX-*`) أو تنبيه استشاري (`ADV-*`)
1. `editorial-lexicon/guards.json` (لـ `LEX`) أو `editorial-lexicon/advisories.json` (لـ `ADV`).
2. `npm run compile:policy` (يعيد توليد `2.3A_Sovereign_Lexicon_Guardrails.json` و`00_AI_Policy_Pack.json` عبر `scripts/compile-ai-policy.mjs`).
3. `npm run validate:constitution` ثم `npm run eval:constitution` (حدّث التوقعات العددية عند الحاجة).
4. أضف اختبارات حالة حقيقية في `src/utils/policyGuardrails.test.ts` و`src/utils/lexiconShards.test.ts`.

### 12.3 إضافة معجم قطاعي جديد (`DOM-*.json`)
1. أنشئ `editorial-lexicon/domains/DOM-<NAME>.json` مطابقاً لبنية الشظايا الحالية.
2. أضف معرّفه إلى مصفوفة `domain_order` في `editorial-lexicon/meta.json` (المُجمّع `scripts/lib/lexiconCompiler.mjs` يحترم هذا الترتيب أولاً ثم يرتب الجديد أبجدياً).
3. شغّل `npm run compile:policy && npm run validate:constitution` وتأكد من مرور `src/utils/lexiconShards.test.ts`.

### 12.4 إضافة مزوّد ذكاء اصطناعي جديد (`AI Provider`)
1. `server/providers/types.ts` — أضف المعرّف والعقد الموحد.
2. أنشئ محوّل المزوّد داخل `server/providers/` (مع تمرير `staticPrefix` لدعم الكاش إن توفر).
3. `server/providers/config.ts` و`server/aiProvider.ts` — سجّل الإعدادات الافتراضية ومنطق `failover`.
4. `src/utils/byokStorage.ts` — أضف المعرّف في تهيئة خزنة المفاتيح وقائمة الترويسات المسموحة.
5. `src/components/engine-control/` — أضف البطاقة أو الخيار في `ProviderCard.tsx` / `ByokVaultTab.tsx` دون كشف مفاتيح في الواجهة العامة.

### 12.5 إضافة مسار `Express API` جديد
1. أنشئ أو عدّل الملف المناسب في `server/routes/` (`systemRoutes.ts`، `editorialRoutes.ts`، أو `documentRoutes.ts`).
2. `server/requestValidation.ts` — أضف دالة تحقق صارمة للمدخلات قبل أي معالجة.
3. `server.ts` — سجّل المسار مع محدد معدل مناسب، **قبل `express.json()`** إذا كان يستقبل ملفاً خاماً أو multipart، و**بعده** إذا كان JSON.

### 12.6 إضافة موصّل تصدير `CMS` جديد
1. `src/utils/cmsConnectors.ts` — نفّذ الموصّل مع إلزامية التحقق من `HTTPS` وحماية `SSRF`.
2. `src/components/publish-toolkit/WorkflowCmsPanel.tsx` — اربط واجهة الإعداد والإرسال ورسائل الخطأ المضمّنة (دون `alert`).
3. `src/utils/policyAndCms.test.ts` — غطِّ حالات النجاح ورفض الروابط غير الآمنة.

---

## 13. الأفخاخ والقرارات الخفية (`Gotchas & Hard-Won Invariants`)

هذه الأخطاء كلّفت وقتاً حقيقياً في جلسات سابقة — تجنّب تكرارها:

1. **ترتيب `registerDocumentRoutes` قبل `express.json()`:** نقلها بعده يعطّل رفع ملفات PDF/DOCX فوراً لأن الجسم الخام يُستهلك.
2. **خلط `passed` مع `gate0Passed`:** كائن `GuardrailAuditResult` يستخدم `passed` بينما `ArticleQaScorecard` يستخدم `gate0Passed`.
3. **موقع `editorial-lexicon/` خارج `ALGERIA_EDITORIAL_LINE/`:** لا تنقله إلى داخل مجلد الخط التحريري؛ `validate-constitution.mjs` و`lexiconCompiler.mjs` يعتمدان على فصلهما.
4. **ثبات البادئة الحرفي (`byte-identical staticPrefix`):** لا تضع أي نص ديناميكي (مثل تاريخ اليوم أو مقتطف `2.20`/`5.6` الشرطي أو نتائج البحث) داخل `staticPrefix` في `src/utils/editorial-rules/prompts.ts` — كل محتوى شرطي يذهب حصراً إلى `dynamicSuffix` وإلا يتكسر Prompt Caching في Anthropic وOpenAI وGemini.
5. **تنظيف المقال قبل تدقيق الوضع النظيف:** عند التعامل مع `articleFormat === 'clean'` أو بناء فرق المراجعات أو البحث، يجب تمرير النص عبر `stripAuditScaffoldingToCleanArticle` (`src/utils/editorial-rules/auditPartition.ts`) حتى لا تُحسب بطاقات التدقيق ضمن محتوى المقال.
6. **تطهير مفتاح `BYOK` من النسخ الاحتياطية:** يجب إبقاء `delete clean[BYOK_STORAGE_KEY]` داخل `src/utils/backupIntegrity.ts` و`src/utils/byokStorage.ts` لضمان عدم تسريب المفاتيح في ملفات التصدير أو مزامنة Google Drive.
7. **الحماية من `prototype pollution`:** أي خريطة مستوردة من JSON مثل `editedRules` و`hiddenAuditByMsg` في `src/utils/indexedDbStorage.ts` يجب أن تُنشأ بـ `Object.create(null)`.
8. **قيود الـ `iframe` والترويسات:** لا تستخدم `window.alert` أو `window.confirm` أو `window.open` للتأكيدات، ولا تضف `X-Frame-Options: DENY`؛ اعتمد `COOP: same-origin-allow-popups` حتى تعمل نوافذ OAuth ومعاينة المنصة.
9. **تحذيرات Playwright و`networkidle`:** لا تستخدم `waitUntil: 'networkidle'` لأن اتصالات Vite/Firestore تبقى مفتوحة؛ انتظر `domcontentloaded` ثم العناصر المرئية.
10. **قواعد CSS غير المطبّقة داخل `@layer` قد تتغلّب على Tailwind:** عند تعديل إطار صندوق الكتابة في `src/index.css` حافظ على محدد `.post-prompt-sweep:not([data-dragging='true'])` ومحدد `.post-prompt-sweep[data-dragging='true']` حتى لا يطغى تأثير `light-sweep` على الحد الزمردي أثناء سحب الملفات.
11. **صدفة `/bin/sh` في الحاوية لا تدعم `set -o pipefail`:** نفّذ الأوامر مباشرةً دون `pipefail` عند أتمتة الفحوصات.
12. **المزامنة اليدوية لإصدارات الدستور:** لا يوجد تعديل ذاتي تلقائي للدستور؛ عند تحديث أي وثيقة حاكمة يجب مزامنة رقم الإصدار وتاريخ `last_reviewed` يدوياً مع `ALGERIA_EDITORIAL_LINE/00_Governance_Master_Index.md` (القسم §7) واختبارات `eval-constitution.mjs` و`policyGuardrails.test.ts`.
