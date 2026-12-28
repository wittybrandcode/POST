# بنية الميزات (Feature-Sliced Architecture) — منصة POST

تنظّم هذه الطبقة الواجهة الأمامية إلى **6 شرائح مجال واضحة** تمثّل الواجهة العامة الرسمية (Public API) لكل ميزة، بحيث تعتمد نقطة التجميع (`src/App.tsx`) والشاشات الجديدة على حدود الميزة بدل الاستيراد العميق من ملفات متفرقة.

## الشرائح الست وحدود المسؤولية

| الشريحة | المسار | المسؤولية الرئيسية |
| --- | --- | --- |
| **constitution** | `src/features/constitution/` | الدستور التحريري، الحراس، القواعد المخصصة، التدقيق الدلالي والرقمي، `RulesDrawer`، `RuleDocumentModal`، و`RulesContext`. |
| **editor** | `src/features/editor/` | المحادثة، الملحن، التحرير الجزئي، البحث، سجل النسخ والفروقات (`diff`)، `ChatThread`، `ChatComposer`، `MarkdownRenderer`، و`SessionsContext`. |
| **export** | `src/features/export/` | تصدير Markdown وWord/DOCX وHTML المنسق للمحرر، حزمة الأدلة، بيان التصحيح، ومعاينة النشر. |
| **audio** | `src/features/audio/` | القارئ الصوتي المحلي (`articleSpeech`) وشريط التحكم (`ArticleAudioPlayerBar`). |
| **sync** | `src/features/sync/` | مصادقة Firebase، مزامنة الأرشيف والقواعد سحابياً، IndexedDB، وتفضيلات المتصفح الموحّدة. |
| **workspace** | `src/features/workspace/` | التخطيط العام، الشريط الجانبي، الهيدر، اللافتات، لوحة تحكم المحرك، و`WorkspaceUIContext`. |

## قواعد الاعتماد (Dependency Rules)

1. **نقطة التجميع (`src/App.tsx`)** تستورد المكونات والسياقات ومساعدي التدفق حصرياً من `@/src/features/*` (أو `./features/*`).
2. **الطبقة المشتركة للخادم والعميل:** تبقى المسارات `src/types/editorial.ts` و`src/utils/editorialRules.ts` و`src/utils/sourceShield.ts` مستقرة في مكانها لأن خادم Express (`server/`) يستوردها مباشرة بامتداد `.ts`.
3. **ترتيب مزوّدات السياق في الجذر:** `WorkspaceUIProvider` ← `RulesProvider` ← `SessionsProvider` لأن سياق القواعد يستهلك واجهة المساحة، وسياق الجلسات يستهلك السياقين معاً.
4. **صفر `any`:** تحافظ جميع واجهات التصدير العامة على أنواع TypeScript صارمة بالكامل.
