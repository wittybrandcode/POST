export type CorrectionSeverity53 = 'minor' | 'material' | 'critical';

export interface CorrectionNoticeInput {
  severity: CorrectionSeverity53;
  originalHeadline: string;
  whatChanged: string;
  verifiedSource: string;
  dateIso?: string;
}

export interface GeneratedCorrectionNotice {
  severity: CorrectionSeverity53;
  severityLabelAr: string;
  actionProtocolAr: string;
  articleCalloutMarkdown: string;
  socialPostText: string;
}

const SEVERITY_META: Record<
  CorrectionSeverity53,
  { label: string; protocol: string; title: string }
> = {
  minor: {
    label: 'Minor — خطأ لغوي/طباعي طفيف',
    protocol: 'تعديل مباشر داخل المادة دون إخلال بالمعنى أو الأرقام (5.3 §1).',
    title: 'تحديث تحريري',
  },
  material: {
    label: 'Material — خطأ رقمي أو اسمي أو إسنادي',
    protocol: 'تصحيح معلن ومؤرّخ في أعلى/ذيل المادة مع بيان المصدر الرسمي المعتمد (5.3 §2).',
    title: 'تنويه وتصحيح معلن',
  },
  critical: {
    label: 'Critical — خرق Gate-0 أو تعريض قانوني جسيم (5.3 + 5.5)',
    protocol: 'احتواء وتجميد فوري (≤ 15 دقيقة) مع سحب/تعديل كامل وحفظ السجل الأرشيفي (5.3 §3).',
    title: 'بيان تصحيح وسحب عاجل',
  },
};

export function buildCorrectionNotice53(
  input: CorrectionNoticeInput,
): GeneratedCorrectionNotice {
  const meta = SEVERITY_META[input.severity];
  const dateTag = input.dateIso?.trim() || new Date().toISOString().slice(0, 10);
  const headline = input.originalHeadline.trim() || 'المادة المنشورة';
  const changed =
    input.whatChanged.trim() ||
    'تم تحديث المعطى المشار إليه ومواءمته مع الوثائق الرسمية المعتمدة.';
  const source =
    input.verifiedSource.trim() || 'البيان الرسمي والوثائق القطاعية الموثقة (Tier-A)';

  const articleCalloutMarkdown = [
    `> **${meta.title} (${dateTag}):**`,
    `> في إطار التزام منصة POST بسياسة الشفافية والتصحيح (5.3)، جرى تحديث هذه المادة («${headline}») كما يلي: ${changed}`,
    `> **المرجع المعتمد:** ${source}.`,
  ].join('\n');

  const socialPostText =
    input.severity === 'minor'
      ? `تحديث تحريري (${dateTag}): تم تنقيح الصياغة في مادة «${headline}» التزاماً بالدقة اللغوية والتحريرية.`
      : `${meta.title} (${dateTag}) حول مادة «${headline}»: ${changed} استناداً إلى ${source}. الشفافية والتوثيق التزام مستمر في الخط التحريري المعتمد.`;

  return {
    severity: input.severity,
    severityLabelAr: meta.label,
    actionProtocolAr: meta.protocol,
    articleCalloutMarkdown,
    socialPostText,
  };
}
