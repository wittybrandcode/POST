import type {
  EditorialAngle,
  EditorialMode,
} from "../../types/editorial";

export type EditorialModeCategoryId =
  | 'daily_routing'
  | 'analysis_investigation'
  | 'documents_opinion_speech'
  | 'distribution_audio_service';

export interface EditorialModeOption {
  value: EditorialMode;
  label: string;
  shortDesc: string;
  docHint: string;
  placeholder: string;
  keywords: string[];
  autoFetchImages: boolean;
  suggestAttachments?: boolean;
  categoryId: EditorialModeCategoryId;
}

export interface EditorialModeGroup {
  id: EditorialModeCategoryId;
  label: string;
  shortLabel: string;
  options: EditorialModeOption[];
}

export const DEFAULT_PINNED_MODES: EditorialMode[] = [
  'auto',
  'article',
  'explainer',
  'daily_briefing',
  'social_thread',
];

export const EDITORIAL_MODE_GROUPS: EditorialModeGroup[] = [
  {
    id: 'daily_routing',
    label: 'التوجيه والإخبار اليومي',
    shortLabel: 'الإخبار اليومي',
    options: [
      {
        value: 'auto',
        label: 'تلقائي (تحديد المسار والزاوية)',
        shortDesc: 'يختار الأنسب تلقائياً حسب نص الطلب',
        docHint: '00 + 2.0 + 2.19 + 2.4 + 2.21 + 5.1',
        placeholder:
          'أدخل الحدث أو النص أو السؤال، وسيحدد المكتب تلقائياً المسار والزاوية الأنسب من الدستور التحريري…',
        keywords: ['auto', 'تلقائي', 'توجيه', 'ذكي', 'افتراضي'],
        autoFetchImages: false,
        categoryId: 'daily_routing',
      },
      {
        value: 'article',
        label: 'مقال تحليلي معمّق',
        shortDesc: 'تقرير طويل ببنية 5W+3 والسيناريوهات',
        docHint: '2.0 + 2.19 + 2.4 (القسم 2) + 2.14',
        placeholder:
          'أدخل الحدث أو المعطيات لكتابة مقال تحليلي معمق وفق بنية 5W+3 والزاوية المختارة…',
        keywords: ['article', 'مقال', 'تحليل', 'معمق', 'تقرير', 'deep dive'],
        autoFetchImages: true,
        categoryId: 'daily_routing',
      },
      {
        value: 'daily_briefing',
        label: 'الموجز الصباحي / النشرة اليومية',
        shortDesc: 'نشرة مكثّفة تفصل المؤكّد عن المعلّق',
        docHint: '2.21 + 2.4 (القسم 16) + 2.3 (§8)',
        placeholder:
          'أدخل أبرز ملفات اليوم أو أخبار الصباح لتوليد نشرة يومية مكثّفة جاهزة للإرسال والمتابعة…',
        keywords: ['daily', 'briefing', 'موجز', 'صباحي', 'نشرة', 'يومية', 'newsletter'],
        autoFetchImages: false,
        categoryId: 'daily_routing',
      },
      {
        value: 'quick_post',
        label: 'بوست تحليلي سريع',
        shortDesc: 'منشور رقمي مركز يربط الخبر بالجغرافيا',
        docHint: '2.4 (القسم 4) + 1.2',
        placeholder:
          'أدخل الخبر لصياغة منشور سريع يربط الحدث بالجغرافيا ويثير التفكير الاستراتيجي…',
        keywords: ['quick', 'post', 'بوست', 'منشور', 'سريع', 'facebook', 'linkedin'],
        autoFetchImages: true,
        categoryId: 'daily_routing',
      },
      {
        value: 'crisis_response',
        label: 'إدارة أزمة أو تصحيح وسحب',
        shortDesc: 'بروتوكول استجابة وتنويه رسمي موثّق',
        docHint: '3.5 + 5.3 + 2.11',
        placeholder:
          'صف الهجوم الرقمي أو الخطأ المرصود للحصول على بروتوكول الاستجابة وقالب التصحيح أو السحب…',
        keywords: ['crisis', 'أزمة', 'تصحيح', 'سحب', 'هجوم', 'رد', 'correction'],
        autoFetchImages: false,
        categoryId: 'daily_routing',
      },
      {
        value: 'explainer',
        label: 'مادة شارحة مبسّطة (سؤال وجواب)',
        shortDesc: 'تفكيك الملفات المعقدة بأسلوب Q&A واضح',
        docHint: '2.21 + 2.4 (القسم 13) + 2.3 (§8)',
        placeholder:
          'أدخل ملفاً تقنياً أو قانونياً أو اقتصادياً لتبسيطه بصيغة سؤال وجواب دون تسطيح أو إسقاط استثناءات…',
        keywords: ['explainer', 'شارحة', 'تبسيط', 'سؤال', 'جواب', 'qa', 'شرح'],
        autoFetchImages: true,
        categoryId: 'daily_routing',
      },
    ],
  },
  {
    id: 'analysis_investigation',
    label: 'التحليل والاستقصاء المتخصص',
    shortLabel: 'التحليل والاستقصاء',
    options: [
      {
        value: 'data_investigation',
        label: 'التقرير الميداني / تحقيق البيانات',
        shortDesc: 'استقصاء بالأرقام والجداول وسنة الأساس',
        docHint: '2.21 + 2.4 (القسم 17) + 5.2 (§7)',
        placeholder:
          'أدخل الموضوع أو الأرقام المرجعية لإنتاج تحقيق بيانات موثّق بجداول وسنة أساس وصندوق منهجية…',
        keywords: ['data', 'investigation', 'تحقيق', 'بيانات', 'أرقام', 'إحصاء', 'ميداني', 'ons'],
        autoFetchImages: true,
        categoryId: 'analysis_investigation',
      },
      {
        value: 'foresight',
        label: 'استشراف وتقييم حدث',
        shortDesc: 'مصفوفة قرار من 10 و3 سيناريوهات',
        docHint: '3.3 + 2.17 + 2.19',
        placeholder:
          'أدخل الحدث الخام لتقييمه رقمياً من 10 نقاط وتحديد المسار (A/B/C) واقتراح 3 زوايا تغطية…',
        keywords: ['foresight', 'استشراف', 'سيناريو', 'تقييم', 'مصفوفة'],
        autoFetchImages: false,
        categoryId: 'analysis_investigation',
      },
      {
        value: 'strategic_inference',
        label: 'استنتاج عند الصمت الرسمي',
        shortDesc: 'قراءة العقيدة والسوابق دون استباق رسمي',
        docHint: '2.13 + 2.19 + 3.3',
        placeholder:
          'أدخل أزمة إقليمية لم يصدر بشأنها بيان رسمي لتحليلها وفق العقيدة التاريخية دون استباق…',
        keywords: ['inference', 'صمت', 'استنتاج', 'استراتيجي', 'عقيدة'],
        autoFetchImages: false,
        categoryId: 'analysis_investigation',
      },
      {
        value: 'grey_zone',
        label: 'تفكيك منطقة رمادية',
        shortDesc: 'تحليل قرار حساس لشريك دون تصعيد',
        docHint: '2.15 (الفرصة البديلة / اقتصادي / جغرافي)',
        placeholder:
          'أدخل قراراً من دولة حليفة أو صديقة يؤثر على المصالح لتفكيكه رقمياً دون تصعيد…',
        keywords: ['grey', 'zone', 'رمادية', 'حليف', 'دبلوماسي', 'شريك'],
        autoFetchImages: false,
        categoryId: 'analysis_investigation',
      },
      {
        value: 'comparative_brief',
        label: 'مراجعة مقارنة بالأرقام والجداول',
        shortDesc: 'مقارنة متجانسة بنفس سنة الأساس والوحدة',
        docHint: '2.21 + 2.4 (القسم 25) + 5.2 (§7)',
        placeholder:
          'اذكر الدول أو المشاريع أو النماذج المراد مقارنتها بالأرقام والجداول الموحّدة مع إبراز حدود المقارنة…',
        keywords: ['comparative', 'compare', 'مقارنة', 'جدول', 'جداول', 'ترتيب', 'مراجعة'],
        autoFetchImages: true,
        categoryId: 'analysis_investigation',
      },
      {
        value: 'debunk',
        label: 'تفكيك دعاية وسرديات',
        shortDesc: 'دحض المغالطات بالأدلة والتوقيت والأرقام',
        docHint: '2.16 + 2.19 (ALG-SHIELD) + 2.4 (القسم 5) + 5.2',
        placeholder:
          'ألصق الادعاء أو النص الدعائي المعادي لتفكيكه بهدوء وكشف مغالطاته ودوافعه بالأرقام…',
        keywords: ['debunk', 'تفكيك', 'دعاية', 'شائعة', 'تضليل', 'سردية', 'مغالطة'],
        autoFetchImages: true,
        categoryId: 'analysis_investigation',
      },
      {
        value: 'qa_audit',
        label: 'فحص الجودة والتدقيق',
        shortDesc: 'تدقيق الامتثال والدرجات قبل النشر',
        docHint: 'Gate-0 (5.1) + 2.10 + 2.12 + 2.19',
        placeholder:
          'ألصق مسودة أو فرضية لإخضاعها لفحص الامتثال السيادي وبطاقة الجودة (QA) والفحص المضاد…',
        keywords: ['qa', 'audit', 'فحص', 'تدقيق', 'جودة', 'فحص مضاد', 'red team'],
        autoFetchImages: false,
        categoryId: 'analysis_investigation',
      },
    ],
  },
  {
    id: 'documents_opinion_speech',
    label: 'الوثائق والرأي والخطاب',
    shortLabel: 'الوثائق والرأي',
    options: [
      {
        value: 'document_digest',
        label: 'قراءة في وثيقة أو قانون',
        shortDesc: 'تحليل المراسيم وPDF/DOCX بالمواد والأثر',
        docHint: '2.21 + 2.4 (القسم 14) + 5.6 + JORADP',
        placeholder:
          'أرفق ملف PDF/DOCX أو ألصق نص المرسوم أو الاتفاقية لتفكيك مواده حرفياً وبيان ما يتغير عملياً…',
        keywords: ['document', 'digest', 'قانون', 'مرسوم', 'وثيقة', 'pdf', 'docx', 'joradp', 'جريدة رسمية'],
        autoFetchImages: false,
        suggestAttachments: true,
        categoryId: 'documents_opinion_speech',
      },
      {
        value: 'editorial_opinion',
        label: 'الافتتاحية / مقال الموقف',
        shortDesc: 'موقف برهاني رصين وحجة مقابلة بصمت POST',
        docHint: '2.21 + 2.4 (القسم 20) + 5.6',
        placeholder:
          'اطرح القضية أو الفرضية لكتابة افتتاحية برهانية تعالج الحجة المقابلة بصمت تام تحت هوية POST…',
        keywords: ['editorial', 'opinion', 'افتتاحية', 'موقف', 'رأي', 'مقال رأي'],
        autoFetchImages: true,
        categoryId: 'documents_opinion_speech',
      },
      {
        value: 'speech_analysis',
        label: 'تغطية وتحليل خطاب رسمي أو قمة',
        shortDesc: 'الاقتباس الحرفي، الدلالة، والمسكوت عنه',
        docHint: '2.21 + 2.4 (القسم 21) + 2.3 (§6)',
        placeholder:
          'ألصق نص الخطاب الرسمي أو البيان الختامي للقمة لتفكيك الاقتباسات والرسائل المبطنة وما أُغفل…',
        keywords: ['speech', 'خطاب', 'كلمة', 'قمة', 'بيان', 'رسمي', 'تحليل خطاب'],
        autoFetchImages: true,
        categoryId: 'documents_opinion_speech',
      },
      {
        value: 'timeline',
        label: 'الخط الزمني التفاعلي الموثّق',
        shortDesc: 'تسلسل محطات يفرّق بين التزامن والسببية',
        docHint: '2.21 + 2.4 (القسم 18) + 2.4 (القسم 8)',
        placeholder:
          'أدخل الأزمة أو المشروع أو المفاوضات لبناء خط زمني موثّق بالمحطات والتواريخ وحالة التحقق…',
        keywords: ['timeline', 'خط زمني', 'تسلسل', 'محطات', 'تاريخ', 'توثيق'],
        autoFetchImages: false,
        categoryId: 'documents_opinion_speech',
      },
      {
        value: 'profile',
        label: 'بروفايل شخصية أو مؤسسة',
        shortDesc: 'فصل السيرة الموثّقة عن التقييم مع قرينة البراءة',
        docHint: '2.21 + 2.4 (القسم 19) + 5.5',
        placeholder:
          'اذكر اسم الشخصية أو المؤسسة لإعداد ملف تعريفي متزن يفصل السجل الرسمي عن التقييم التحليلي…',
        keywords: ['profile', 'بروفايل', 'سيرة', 'شخصية', 'مؤسسة', 'ملف تعريفي'],
        autoFetchImages: true,
        categoryId: 'documents_opinion_speech',
      },
      {
        value: 'interview',
        label: 'إعداد وإدارة مقابلة استقصائية',
        shortDesc: 'أسئلة محكمة ومتابعة لكشف التناقضات',
        docHint: '2.18 + 2.4 (القسم 10)',
        placeholder:
          'اذكر الشخصية والموضوع المطلوب للمقابلة، أو أضف إجاباتها لتوليد أسئلة المتابعة…',
        keywords: ['interview', 'مقابلة', 'حوار', 'استقصائية', 'أسئلة', 'ضيف'],
        autoFetchImages: false,
        categoryId: 'documents_opinion_speech',
      },
    ],
  },
  {
    id: 'distribution_audio_service',
    label: 'التوزيع والصوت والخدمة العامة',
    shortLabel: 'التوزيع والخدمة',
    options: [
      {
        value: 'social_thread',
        label: 'خيط منشورات X / LinkedIn',
        shortDesc: 'سلسلة 7–10 أجزاء تحفظ الأرقام والشروط',
        docHint: '2.21 + 2.4 (القسم 15) + 2.3 (§8)',
        placeholder:
          'أدخل الفكرة أو ألصق المقال الموثّق لتحويله إلى خيط من 7–10 أجزاء متماسكة دون إسقاط القيود…',
        keywords: ['thread', 'social', 'خيط', 'تغريدات', 'ثريد', 'linkedin', 'x', 'twitter'],
        autoFetchImages: false,
        categoryId: 'distribution_audio_service',
      },
      {
        value: 'podcast_script',
        label: 'وثائقي صوتي / بودكاست مطوّل',
        shortDesc: 'سكريبت 10–20 دقيقة بإسناد مسموع سلس',
        docHint: '2.21 + 2.4 (القسم 22) + 2.18',
        placeholder:
          'أدخل الملف أو التحقيق لكتابة حلقة بودكاست وثائقية مطوّلة (10–20 دقيقة) بإسناد صوتي طبيعي…',
        keywords: ['podcast', 'audio', 'بودكاست', 'صوتي', 'وثائقي', 'حلقة', 'إذاعة'],
        autoFetchImages: false,
        categoryId: 'distribution_audio_service',
      },
      {
        value: 'short_video',
        label: 'سكريبت فيديو قصير',
        shortDesc: 'إلقاء كامل 60–90 ثانية وجدول تقطيع بصري',
        docHint: '2.4 (القسم 1) + 1.2 + 7.2',
        placeholder:
          'أدخل الحدث لإنتاج سكريبت فيديو قصير (60–90 ثانية): الخطاف، الوقائع، العمق الخفي، والخاتمة…',
        keywords: ['video', 'shorts', 'reels', 'tiktok', 'فيديو', 'سكريبت', 'قصير'],
        autoFetchImages: true,
        categoryId: 'distribution_audio_service',
      },
      {
        value: 'infographic',
        label: 'كاروسيل وخرائط تحليلية',
        shortDesc: 'حزمة 7–9 شرائح بصرية وبيانات موثقة',
        docHint: '2.4 (القسم 3) + 4.1 + 7.1',
        placeholder:
          'أدخل الحدث لتصميم شرائح كاروسيل وخريطة تحليلية متسلسلة وفق الهوية البصرية…',
        keywords: ['infographic', 'carousel', 'كاروسيل', 'خريطة', 'خرائط', 'انفوجرافيك', 'شرائح'],
        autoFetchImages: true,
        categoryId: 'distribution_audio_service',
      },
      {
        value: 'executive_memo',
        label: 'بيان صحفي أو ملخص تنفيذي',
        shortDesc: 'صفحة واحدة لصانع القرار والخيارات المسندة',
        docHint: '2.21 + 2.4 (القسم 23) + 2.3 (§8)',
        placeholder:
          'أدخل المعطيات لصياغة ملخص تنفيذي أو بيان صحفي في صفحة واحدة: الخلاصة، المخاطر، والتوصية…',
        keywords: ['memo', 'executive', 'بيان صحفي', 'ملخص تنفيذي', 'قرار', 'one pager'],
        autoFetchImages: false,
        categoryId: 'distribution_audio_service',
      },
      {
        value: 'service_accountability',
        label: 'رصد محلي بنمط المساءلة البنّاءة',
        shortDesc: 'تغطية قطاعية برقم وردّ رسمي وحل عملي',
        docHint: '2.20 + 2.21 + 2.4 (القسم 24)',
        placeholder:
          'صف الإشكال المحلي أو القطاعي الموثّق لإعداده بنمط المساءلة البنّاءة: واقعة، أثر، رد رسمي، وحل…',
        keywords: ['service', 'accountability', 'مساءلة', 'محلي', 'خدمة عامة', 'قطاعي', 'بناءة', 'ولاية'],
        autoFetchImages: true,
        categoryId: 'distribution_audio_service',
      },
    ],
  },
];

export const ALL_EDITORIAL_MODES: EditorialMode[] = EDITORIAL_MODE_GROUPS.flatMap(
  (group) => group.options.map((opt) => opt.value),
);

export const ALL_EDITORIAL_ANGLES: EditorialAngle[] = [
  'auto',
  'geo',
  'timing',
  'money',
  'discourse',
  'ripple',
  'citizen_impact',
  'legal_mechanism',
  'baseline_data',
  'regional_benchmark',
  'steelman_counter',
  'doc_changes',
  'doc_obligations',
  'doc_gaps',
  'speech_unsaid',
  'speech_commitments',
  'speech_audiences',
  'timeline_turning_points',
  'timeline_causality',
  'profile_track_record',
  'profile_network',
  'profile_context',
  'service_bottleneck',
  'service_response_gap',
  'service_solution',
  'gz_opportunity',
  'gz_economic',
  'gz_geographic',
  'debunk_fallacies',
  'debunk_timing',
  'debunk_numbers',
  'red_team_only',
  'gate0_only',
  'crisis_digital',
  'crisis_correction',
  'custom',
];

export function filterModeOptions(
  query: string,
  categoryId: EditorialModeCategoryId | 'all' = 'all',
): EditorialModeOption[] {
  const normalized = query.trim().toLowerCase();
  const sourceGroups =
    categoryId === 'all'
      ? EDITORIAL_MODE_GROUPS
      : EDITORIAL_MODE_GROUPS.filter((g) => g.id === categoryId);
  const allOptions = sourceGroups.flatMap((g) => g.options);
  if (!normalized) return allOptions;

  return allOptions.filter((opt) => {
    const hay = [
      opt.value,
      opt.label,
      opt.shortDesc,
      opt.docHint,
      ...opt.keywords,
    ]
      .join(' ')
      .toLowerCase();
    return hay.includes(normalized);
  });
}

export function sanitizePinnedModes(raw: unknown): EditorialMode[] {
  if (!Array.isArray(raw)) return [...DEFAULT_PINNED_MODES];
  const validSet = new Set<string>(ALL_EDITORIAL_MODES);
  const seen = new Set<EditorialMode>();
  const result: EditorialMode[] = [];
  for (const item of raw) {
    if (typeof item === 'string' && validSet.has(item)) {
      const m = item as EditorialMode;
      if (!seen.has(m)) {
        seen.add(m);
        result.push(m);
      }
    }
  }
  return result;
}

export interface SecondaryOption {
  value: EditorialAngle;
  label: string;
  hint?: string;
}

export interface SecondaryOptionGroup {
  label: string;
  options: SecondaryOption[];
}

export interface SecondaryControlConfig {
  ariaLabel: string;
  disabled: boolean;
  options: SecondaryOption[];
  groups: SecondaryOptionGroup[];
}

function buildSecondaryConfig(
  ariaLabel: string,
  groups: SecondaryOptionGroup[],
  disabled = false,
): SecondaryControlConfig {
  return {
    ariaLabel,
    disabled,
    groups,
    options: groups.flatMap((g) => g.options),
  };
}

const CUSTOM_ANGLE_OPTION: SecondaryOption = {
  value: 'custom',
  label: 'كتابة زاوية يدوياً…',
  hint: 'صياغة عدسة تحريرية مخصصة لهذه المادة',
};

const CORE_GEOPOLITICAL_ANGLES: SecondaryOption[] = [
  { value: 'geo', label: 'جغرافيا الحدث', hint: 'الممرات والموانئ والحدود والموارد' },
  { value: 'timing', label: 'تفكيك التوقيت', hint: 'لماذا الآن بالذات وما التزامنات؟' },
  { value: 'money', label: 'صراع المصالح والأرقام', hint: 'العقود والميزانيات والمستفيد الفعلي' },
  { value: 'discourse', label: 'تفكيك الخطاب', hint: 'الفجوة بين التصريحات والواقع الميداني' },
  { value: 'ripple', label: 'أثر الفراشة', hint: 'ارتدادات الحدث على الإمداد والأسعار والجوار' },
];

const DEEPENING_PUBLIC_ANGLES: SecondaryOption[] = [
  { value: 'citizen_impact', label: 'أثر المواطن والخدمة العامة', hint: 'انعكاس القرار على الحياة اليومية والأسعار' },
  { value: 'legal_mechanism', label: 'الأثر القانوني والتنظيمي', hint: 'المواد السارية والصلاحيات والاستثناءات' },
  { value: 'baseline_data', label: 'القراءة الرقمية وسنة الأساس', hint: 'فصل الفعلي عن الاسمي وتجانس المؤشرات' },
  { value: 'regional_benchmark', label: 'المقارنة الإقليمية والدولية', hint: 'تموضع الأداء أمام الجوار والمعايير المرجعية' },
  { value: 'steelman_counter', label: 'فحص الحجة المقابلة', hint: 'مناقشة أقوى اعتراض منطقي قبل الخلاصة' },
];

const STANDARD_ANGLE_GROUPS: SecondaryOptionGroup[] = [
  {
    label: 'التوجيه التلقائي',
    options: [
      { value: 'auto', label: 'زاوية تلقائية', hint: 'اختيار أقوى زاوية متوافقة مع النص والوضع' },
    ],
  },
  { label: 'زوايا الحدث والسياسة (2.1)', options: CORE_GEOPOLITICAL_ANGLES },
  { label: 'زوايا التعميق والخدمة العامة', options: DEEPENING_PUBLIC_ANGLES },
  { label: 'تخصيص يدوي', options: [CUSTOM_ANGLE_OPTION] },
];

const STRATEGIC_INFERENCE_GROUPS: SecondaryOptionGroup[] = [
  {
    label: 'التوجيه التلقائي',
    options: [
      { value: 'auto', label: 'زاوية تلقائية (2.13)', hint: 'قراءة العقيدة والسوابق دون استباق رسمي' },
    ],
  },
  {
    label: 'عدسات الاستنتاج الآمن',
    options: [
      { value: 'geo', label: 'جغرافيا الحدث', hint: 'حسابات الحدود والممرات والأمن الإقليمي' },
      { value: 'timing', label: 'تفكيك التوقيت', hint: 'قراءة التزامنات في غياب بيان رسمي' },
      { value: 'money', label: 'صراع المصالح والأرقام', hint: 'أثر القرار على العقود والتبادل والإمداد' },
      { value: 'discourse', label: 'تفكيك الخطاب', hint: 'سوابق البيانات الرسمية وتطور النبرة' },
      { value: 'ripple', label: 'أثر الفراشة', hint: 'التداعيات المتوقعة على الجوار والأسواق' },
      { value: 'legal_mechanism', label: 'المرجعية القانونية والدولية', hint: 'القرارات الأممية والالتزامات التعاقدية' },
      { value: 'regional_benchmark', label: 'المقارنة الإقليمية', hint: 'سوابق مشابهة في المحيط الإقليمي' },
    ],
  },
  { label: 'تخصيص يدوي', options: [CUSTOM_ANGLE_OPTION] },
];

const GREY_ZONE_GROUPS: SecondaryOptionGroup[] = [
  {
    label: 'زوايا المناطق الرمادية المعتمدة (2.15)',
    options: [
      { value: 'auto', label: 'تلقائي (زوايا 2.15)', hint: 'أنسب زاوية من الثلاث المعتمدة حصراً' },
      { value: 'gz_opportunity', label: 'الفرصة البديلة', hint: 'البدائل اللوجستية والشراكات الموازية' },
      { value: 'gz_economic', label: 'التحليل الاقتصادي البحت', hint: 'الكلفة والرسوم والأرقام دون تصعيد' },
      { value: 'gz_geographic', label: 'الحتمية الجغرافية', hint: 'ضرورات الموقع والمسار بموضوعية رياضية' },
      CUSTOM_ANGLE_OPTION,
    ],
  },
];

const DEBUNK_GROUPS: SecondaryOptionGroup[] = [
  {
    label: 'محاور تفكيك السردية (2.16)',
    options: [
      { value: 'auto', label: 'تفكيك شامل (2.16)', hint: 'المغالطة + التوقيت + الدحض الرقمي معاً' },
      { value: 'debunk_fallacies', label: 'كشف المغالطات المنطقية', hint: 'الانتقائية ورجل القش والخلط السببي' },
      { value: 'debunk_timing', label: 'تفكيك التوقيت والمستفيد', hint: 'لماذا أُثيرت الحملة في هذا التوقيت؟' },
      { value: 'debunk_numbers', label: 'الدحض بالأرقام والمصادر', hint: 'مقابلة الادعاء ببيانات Tier-A المؤرخة' },
      CUSTOM_ANGLE_OPTION,
    ],
  },
];

const QA_GROUPS: SecondaryOptionGroup[] = [
  {
    label: 'نطاق الفحص والتدقيق',
    options: [
      { value: 'auto', label: 'فحص شامل (QA + 2.12)', hint: 'Gate-0 وبطاقة الجودة والفحص المضاد' },
      { value: 'red_team_only', label: 'الفحص المضاد فقط', hint: 'اختبار القارئ الخارجي المتشكك (2.12)' },
      { value: 'gate0_only', label: 'الامتثال السيادي فقط', hint: 'فحص بوابة 5.1 والتحقق من المصادر' },
      CUSTOM_ANGLE_OPTION,
    ],
  },
];

const CRISIS_GROUPS: SecondaryOptionGroup[] = [
  {
    label: 'نوع الأزمة أو التصحيح',
    options: [
      { value: 'auto', label: 'تشخيص تلقائي للحالة', hint: 'تحديد المسار الأنسب بين الرد أو التصحيح' },
      { value: 'crisis_digital', label: 'هجوم رقمي وتعليقات', hint: 'احتواء صامت ونماذج ردود رصينة (3.5)' },
      { value: 'crisis_correction', label: 'تصحيح أو سحب محتوى', hint: 'تصنيف الخطأ وصياغة بيان الشفافية (5.3)' },
      CUSTOM_ANGLE_OPTION,
    ],
  },
];

const DOCUMENT_DIGEST_GROUPS: SecondaryOptionGroup[] = [
  {
    label: 'عدسات قراءة الوثيقة والمراسيم',
    options: [
      { value: 'auto', label: 'قراءة شاملة للوثيقة', hint: 'البطاقة + النص الحرفي + الأثر والحدود' },
      { value: 'doc_changes', label: 'ما تغيّر عملياً؟', hint: 'مقارنة النص الجديد بالوضع القانوني السابق' },
      { value: 'doc_obligations', label: 'الالتزامات والاستثناءات', hint: 'من الخاضع، من المستفيد، وما الاستثناء؟' },
      { value: 'doc_gaps', label: 'الثغرات والنصوص التطبيقية', hint: 'ما ينتظر مراسيم لاحقة أو آجالاً انتقالية' },
    ],
  },
  {
    label: 'زوايا مساندة',
    options: [
      { value: 'legal_mechanism', label: 'الأثر القانوني والتنظيمي', hint: 'الصلاحيات والتدرج التشريعي (5.6)' },
      { value: 'citizen_impact', label: 'أثر المواطن والخدمة العامة', hint: 'كيف يلمس النص الحياة اليومية؟' },
      CUSTOM_ANGLE_OPTION,
    ],
  },
];

const DATA_INVESTIGATION_GROUPS: SecondaryOptionGroup[] = [
  {
    label: 'عدسات تحقيق البيانات',
    options: [
      { value: 'auto', label: 'تحقيق بيانات متوازن', hint: 'الجداول المرجعية + المنهجية + القراءة الميدانية' },
      { value: 'baseline_data', label: 'سنة الأساس والمنهجية', hint: 'الفعلي مقابل الاسمي و(%) مقابل (pp)' },
      { value: 'money', label: 'الأرقام والعقود والميزانيات', hint: 'التدفقات المالية والكلفة والمستفيدون' },
      { value: 'regional_benchmark', label: 'المقارنة الإقليمية المتجانسة', hint: 'نفس سنة الأساس والوحدة عبر الجوار' },
    ],
  },
  {
    label: 'زوايا الأثر',
    options: [
      { value: 'citizen_impact', label: 'الأثر الميداني اليومي', hint: 'ترجمة المؤشر الكلي إلى أثر ملموس' },
      { value: 'ripple', label: 'أثر الفراشة', hint: 'تداعيات المؤشر على القطاعات المرتبطة' },
      CUSTOM_ANGLE_OPTION,
    ],
  },
];

const COMPARATIVE_BRIEF_GROUPS: SecondaryOptionGroup[] = [
  {
    label: 'عدسات المراجعة المقارنة',
    options: [
      { value: 'auto', label: 'مقارنة متوازنة وشاملة', hint: 'جدول موحّد + الفوارق + حدود المقارنة' },
      { value: 'regional_benchmark', label: 'المقارنة الإقليمية والمتوسطية', hint: 'تموضع الأداء أمام دول الجوار والشركاء' },
      { value: 'baseline_data', label: 'توحيد سنة الأساس والمؤشرات', hint: 'ضبط التعريف والوحدة قبل أي ترتيب' },
      { value: 'money', label: 'الكلفة والعائد والجدوى', hint: 'مقارنة الاستثمار والتنافسية السعرية' },
      { value: 'geo', label: 'مزايا الجغرافيا والممرات', hint: 'أثر الموقع والبنية التحتية في النتيجة' },
      CUSTOM_ANGLE_OPTION,
    ],
  },
];

const EDITORIAL_OPINION_GROUPS: SecondaryOptionGroup[] = [
  {
    label: 'عدسات الافتتاحية (صمت POST)',
    options: [
      { value: 'auto', label: 'افتتاحية برهانية متوازنة', hint: 'أطروحة + 3 ركائز + تفنيد الحجة المقابلة' },
      { value: 'steelman_counter', label: 'مواجهة أقوى حجة مقابلة', hint: 'تفكيك أقوى اعتراض منطقي بهدوء (Steelman)' },
      { value: 'geo', label: 'ثقل الجغرافيا والسيادة', hint: 'تأسيس الموقف على معادلات المكان والممرات' },
      { value: 'money', label: 'معادلة المصلحة والأرقام', hint: 'إقناع برهاني بالكلفة والعائد والمصالح' },
      { value: 'citizen_impact', label: 'الأثر الوطني والمجتمعي', hint: 'ربط الرأي بمصلحة المواطن والخدمة العامة' },
      { value: 'timing', label: 'رهان التوقيت والفرصة', hint: 'لماذا يكتسب هذا الموقف أهميته الآن؟' },
      CUSTOM_ANGLE_OPTION,
    ],
  },
];

const SPEECH_ANALYSIS_GROUPS: SecondaryOptionGroup[] = [
  {
    label: 'عدسات تحليل الخطاب والقمة',
    options: [
      { value: 'auto', label: 'تفكيك شامل للخطاب', hint: 'الاقتباسات + الدلالة + المسكوت عنه' },
      { value: 'speech_unsaid', label: 'المسكوت عنه وما أُغفل', hint: 'الملفات الغائبة دون تخمين في النوايا' },
      { value: 'speech_commitments', label: 'الالتزامات مقابل الشعارات', hint: 'تمييز التعهد الملزم عن الإشارة الإطارية' },
      { value: 'speech_audiences', label: 'الرسائل للداخل والخارج', hint: 'تعدد المخاطبين والمصطلحات الدبلوماسية' },
    ],
  },
  {
    label: 'زوايا مساندة',
    options: [
      { value: 'discourse', label: 'تفكيك الخطاب والمقارنة', hint: 'مقابلة القول بالسجلات والوقائع المنفذة' },
      { value: 'timing', label: 'تفكيك التوقيت', hint: 'علاقة الكلمة بالاستحقاقات الجارية' },
      CUSTOM_ANGLE_OPTION,
    ],
  },
];

const TIMELINE_GROUPS: SecondaryOptionGroup[] = [
  {
    label: 'عدسات الخط الزمني الموثّق',
    options: [
      { value: 'auto', label: 'خط زمني شامل', hint: 'تسلسل المحطات الموثّقة وحالة التحقق' },
      { value: 'timeline_turning_points', label: 'نقاط الانعطاف والتحول', hint: 'إبراز المحطات التي غيّرت مسار الملف' },
      { value: 'timeline_causality', label: 'التزامن مقابل السببية', hint: 'منع افتراض سببية غير مثبتة بالدليل' },
      { value: 'timing', label: 'تفكيك التوقيت', hint: 'ربط التسلسل الزمني بسؤال: لماذا الآن؟' },
      { value: 'ripple', label: 'أثر الفراشة', hint: 'تتبع الأثر التراكمي من محطة إلى أخرى' },
      CUSTOM_ANGLE_OPTION,
    ],
  },
];

const PROFILE_GROUPS: SecondaryOptionGroup[] = [
  {
    label: 'عدسات البروفايل المتزن',
    options: [
      { value: 'auto', label: 'بروفايل متزن وشامل', hint: 'السجل الرسمي + التقييم + قرينة البراءة' },
      { value: 'profile_track_record', label: 'السجل والمؤشرات الموثّقة', hint: 'الإنجازات والأرقام القابلة للتحقق فقط' },
      { value: 'profile_network', label: 'الدور المؤسسي وشبكة التأثير', hint: 'التموضع الهيكلي والعلاقات المهنية المعلنة' },
      { value: 'profile_context', label: 'السياق والرد الرسمي', hint: 'عرض الملفات الخلافية بتوازن وحق الرد (5.5)' },
    ],
  },
  {
    label: 'زوايا مساندة',
    options: [
      { value: 'money', label: 'المصالح والنتائج المالية', hint: 'الميزانيات أو الأثر الاقتصادي الموثّق' },
      { value: 'discourse', label: 'تطور الخطاب والمواقف', hint: 'مقارنة التصريحات المؤرخة بسجل الأفعال' },
      CUSTOM_ANGLE_OPTION,
    ],
  },
];

const SERVICE_ACCOUNTABILITY_GROUPS: SecondaryOptionGroup[] = [
  {
    label: 'عدسات المساءلة البنّاءة (2.20)',
    options: [
      { value: 'auto', label: 'مساءلة بنّاءة شاملة', hint: 'الواقعة + الأثر + الرد الرسمي + الحل' },
      { value: 'service_bottleneck', label: 'تشخيص الاختناق والتعثر', hint: 'تحديد العقدة التقنية أو التمويلية مكاناً وزماناً' },
      { value: 'service_response_gap', label: 'الرد الرسمي ومهلة التسليم', hint: 'مراجعة الوعود والآجال وردّ الجهة الوصية' },
      { value: 'service_solution', label: 'خارطة الحل والإصلاح العملي', hint: 'التركيز على مسارات المعالجة ومؤشرات المتابعة' },
    ],
  },
  {
    label: 'زوايا مساندة',
    options: [
      { value: 'citizen_impact', label: 'أثر المواطن اليومي', hint: 'قياس الكلفة الفعلية على السكان والمرتفقين' },
      { value: 'money', label: 'الكلفة والتمويل العمومي', hint: 'الأغلفة المرصودة مقابل نسب الإنجاز الفعلي' },
      CUSTOM_ANGLE_OPTION,
    ],
  },
];

const DAILY_BRIEFING_GROUPS: SecondaryOptionGroup[] = [
  {
    label: 'أولوية النشرة اليومية',
    options: [
      { value: 'auto', label: 'نشرة يومية متوازنة', hint: 'أهم 3 ملفات + رادار سريع + قيد المتابعة' },
      { value: 'citizen_impact', label: 'ملفات تمس المواطن اليوم', hint: 'تقديم الأسعار والخدمات والمراسيم اليومية' },
      { value: 'geo', label: 'أولوية الجوار والجيوسياسة', hint: 'إبراز التحركات الإقليمية والممرات والحدود' },
      { value: 'money', label: 'الأسواق والطاقة والمؤشرات', hint: 'تركيز النشرة على الاقتصاد والتجارة والطاقة' },
      { value: 'timing', label: 'استحقاقات وتزامنات اليوم', hint: 'مواعيد القمم والقرارات والتقارير الحاسمة' },
      CUSTOM_ANGLE_OPTION,
    ],
  },
];

const EXPLAINER_GROUPS: SecondaryOptionGroup[] = [
  {
    label: 'عدسات التبسيط (سؤال وجواب)',
    options: [
      { value: 'auto', label: 'تبسيط شامل ومتدرج', hint: '5–7 أسئلة من الأساسيات حتى الآفاق' },
      { value: 'citizen_impact', label: 'كيف يؤثر على حياتك؟', hint: 'أمثلة عملية مباشرة للمواطن والقارئ العام' },
      { value: 'legal_mechanism', label: 'القاعدة والاستثناء قانونياً', hint: 'تفكيك النصوص والشروط والإجراءات ببساطة' },
      { value: 'baseline_data', label: 'فهم الأرقام والنسب ببساطة', hint: 'شرح المؤشرات وطريقة احتسابها دون تعقيد' },
      { value: 'geo', label: 'الخريطة والسياق الجغرافي', hint: 'تبسيط الأبعاد المكانية والممرات والدول' },
      CUSTOM_ANGLE_OPTION,
    ],
  },
];

const INTERVIEW_GROUPS: SecondaryOptionGroup[] = [
  {
    label: 'عدسات المقابلة الاستقصائية (2.18)',
    options: [
      { value: 'auto', label: 'محاور استقصائية متكاملة', hint: 'الوقائع + العمق الرقمي + التضييق + الآفاق' },
      { value: 'speech_commitments', label: 'مراجعة الوعود والتناقضات', hint: 'مقابلة تصريحات سابقة بالنتائج الحالية' },
      { value: 'money', label: 'الأرقام والصفقات والميزانيات', hint: 'أسئلة محكمة حول الجدوى والكلفة والتمويل' },
      { value: 'citizen_impact', label: 'أسئلة المواطن والخدمة العامة', hint: 'نقل أثر القرار إلى أسئلة ملموسة ومباشرة' },
      { value: 'steelman_counter', label: 'أسئلة التضييق والحجة المقابلة', hint: 'اختبار موقف الضيف بأقوى اعتراض موثّق' },
      CUSTOM_ANGLE_OPTION,
    ],
  },
];

const EXECUTIVE_MEMO_GROUPS: SecondaryOptionGroup[] = [
  {
    label: 'عدسات الملخص التنفيذي',
    options: [
      { value: 'auto', label: 'مذكرة قرار متوازنة', hint: 'خلاصة 3 أسطر + مخاطر وفرص + توصية' },
      { value: 'money', label: 'الجدوى المالية والمخاطر', hint: 'الكلفة والعائد والبدائل الاقتصادية' },
      { value: 'legal_mechanism', label: 'الامتثال والأثر التنظيمي', hint: 'المتطلبات القانونية والآجال الحرجة' },
      { value: 'steelman_counter', label: 'خيارات بديلة وتوصية مسندة', hint: 'موازنة السيناريو المرجح بأقوى اعتراض' },
      { value: 'citizen_impact', label: 'الأثر المجتمعي والتشغيلي', hint: 'التداعيات المباشرة على المرتفقين والخدمات' },
      CUSTOM_ANGLE_OPTION,
    ],
  },
];

const FORESIGHT_LOCKED_GROUPS: SecondaryOptionGroup[] = [
  {
    label: 'توصية الزوايا في مصفوفة الاستشراف (2.17)',
    options: [
      { value: 'auto', label: 'يقترح 3 زوايا تلقائياً', hint: 'تُقيّم المصفوفة الحدث ثم تقترح 3 عدسات' },
    ],
  },
];

export function getSecondaryControlConfig(
  mode: EditorialMode,
): SecondaryControlConfig {
  switch (mode) {
    case 'grey_zone':
      return buildSecondaryConfig('زوايا المناطق الرمادية المعتمدة (2.15)', GREY_ZONE_GROUPS);
    case 'debunk':
      return buildSecondaryConfig('محور تفكيك السردية (2.16)', DEBUNK_GROUPS);
    case 'foresight':
      return buildSecondaryConfig(
        'توصية الزوايا في مصفوفة الاستشراف (2.17)',
        FORESIGHT_LOCKED_GROUPS,
        true,
      );
    case 'qa_audit':
      return buildSecondaryConfig('نطاق الفحص والتدقيق', QA_GROUPS);
    case 'crisis_response':
      return buildSecondaryConfig('نوع الأزمة أو التصحيح', CRISIS_GROUPS);
    case 'document_digest':
      return buildSecondaryConfig('زاوية قراءة الوثيقة أو القانون', DOCUMENT_DIGEST_GROUPS);
    case 'data_investigation':
      return buildSecondaryConfig('زاوية تحقيق البيانات', DATA_INVESTIGATION_GROUPS);
    case 'comparative_brief':
      return buildSecondaryConfig('زاوية المراجعة المقارنة', COMPARATIVE_BRIEF_GROUPS);
    case 'editorial_opinion':
      return buildSecondaryConfig('زاوية الافتتاحية ومقال الموقف', EDITORIAL_OPINION_GROUPS);
    case 'speech_analysis':
      return buildSecondaryConfig('زاوية تحليل الخطاب الرسمي', SPEECH_ANALYSIS_GROUPS);
    case 'timeline':
      return buildSecondaryConfig('زاوية الخط الزمني الموثّق', TIMELINE_GROUPS);
    case 'profile':
      return buildSecondaryConfig('زاوية البروفايل المتزن', PROFILE_GROUPS);
    case 'service_accountability':
      return buildSecondaryConfig('زاوية المساءلة البنّاءة (2.20)', SERVICE_ACCOUNTABILITY_GROUPS);
    case 'daily_briefing':
      return buildSecondaryConfig('أولوية الموجز الصباحي', DAILY_BRIEFING_GROUPS);
    case 'explainer':
      return buildSecondaryConfig('زاوية التبسيط (سؤال وجواب)', EXPLAINER_GROUPS);
    case 'interview':
      return buildSecondaryConfig('زاوية المقابلة الاستقصائية (2.18)', INTERVIEW_GROUPS);
    case 'executive_memo':
      return buildSecondaryConfig('زاوية الملخص التنفيذي', EXECUTIVE_MEMO_GROUPS);
    case 'strategic_inference':
      return buildSecondaryConfig('عدسة الاستنتاج عند الصمت الرسمي (2.13)', STRATEGIC_INFERENCE_GROUPS);
    case 'auto':
    case 'article':
    case 'quick_post':
    case 'social_thread':
    case 'podcast_script':
    case 'short_video':
    case 'infographic':
    default:
      return buildSecondaryConfig('الزاوية التحريرية (2.1 V1.0)', STANDARD_ANGLE_GROUPS);
  }
}

export function sanitizeCustomAngle(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/[\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 180);
}

export function coerceAngleForMode(
  mode: EditorialMode,
  rawAngle: unknown,
): EditorialAngle {
  const config = getSecondaryControlConfig(mode);
  if (
    typeof rawAngle === 'string' &&
    config.options.some((opt) => opt.value === rawAngle)
  ) {
    return rawAngle as EditorialAngle;
  }
  return config.options[0]?.value ?? 'auto';
}

export function getEditorialModeOption(
  mode: EditorialMode,
): EditorialModeOption {
  for (const group of EDITORIAL_MODE_GROUPS) {
    const found = group.options.find((opt) => opt.value === mode);
    if (found) return found;
  }
  return EDITORIAL_MODE_GROUPS[0].options[0];
}
