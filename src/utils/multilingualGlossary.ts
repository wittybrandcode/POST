export interface MultilingualGlossaryEntry {
  id: string;
  ar: string;
  fr: string;
  en: string;
  avoidVariants?: string[];
  noteAr?: string;
}

export interface GlossaryViolation {
  entryId: string;
  preferredTerm: string;
  matchedVariant: string;
  count: number;
  noteAr?: string;
}

/** Starter unified editorial terminology glossary (AR / FR / EN). */
export const DEFAULT_MULTILINGUAL_GLOSSARY: MultilingualGlossaryEntry[] = [
  {
    id: 'un',
    ar: 'الأمم المتحدة',
    fr: 'Nations Unies',
    en: 'United Nations',
    avoidVariants: ['هيئة الأمم', 'الأمم المتحده'],
    noteAr: 'استخدم الصيغة الرسمية المعتمدة «الأمم المتحدة».',
  },
  {
    id: 'imf',
    ar: 'صندوق النقد الدولي',
    fr: 'Fonds monétaire international',
    en: 'International Monetary Fund',
    avoidVariants: ['صندوق النقد الدولى', 'صندوق النقد العالمي'],
    noteAr: 'الصيغة الرسمية الموحّدة هي «صندوق النقد الدولي».',
  },
  {
    id: 'wb',
    ar: 'البنك الدولي',
    fr: 'Banque mondiale',
    en: 'World Bank',
    avoidVariants: ['البنك العالمي', 'المصرف الدولي للإنشاء'],
    noteAr: 'اعتمد «البنك الدولي» عند الإشارة العامة للمؤسسة.',
  },
  {
    id: 'gdp',
    ar: 'الناتج المحلي الإجمالي',
    fr: 'produit intérieur brut',
    en: 'gross domestic product',
    avoidVariants: ['الدخل المحلي الإجمالي', 'الناتج الداخلي الإجمالي'],
    noteAr: 'المصطلح الإحصائي الموحّد هو «الناتج المحلي الإجمالي».',
  },
  {
    id: 'ai',
    ar: 'الذكاء الاصطناعي',
    fr: 'intelligence artificielle',
    en: 'artificial intelligence',
    avoidVariants: ['الذكاء الصناعي', 'الذكاء الإصطناعي'],
    noteAr: 'اعتمد الصياغة القياسية «الذكاء الاصطناعي».',
  },
];

function countOccurrences(text: string, needle: string): number {
  const escaped = needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const matches = text.match(new RegExp(escaped, 'gi'));
  return matches ? matches.length : 0;
}

/** Checks a draft for non-preferred terminology variants across AR / FR / EN. */
export function checkMultilingualGlossary(
  text: string,
  glossary: MultilingualGlossaryEntry[] = DEFAULT_MULTILINGUAL_GLOSSARY,
  targetLang: 'ar' | 'fr' | 'en' = 'ar',
): GlossaryViolation[] {
  if (!text.trim()) return [];
  const violations: GlossaryViolation[] = [];

  for (const entry of glossary) {
    const preferred = entry[targetLang];
    for (const variant of entry.avoidVariants ?? []) {
      const trimmedVariant = variant.trim();
      if (!trimmedVariant) continue;
      const count = countOccurrences(text, trimmedVariant);
      if (count > 0) {
        violations.push({
          entryId: entry.id,
          preferredTerm: preferred,
          matchedVariant: trimmedVariant,
          count,
          noteAr: entry.noteAr,
        });
      }
    }
  }

  return violations;
}
