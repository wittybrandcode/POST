import type { DetectedDossierMatch, EditorialRuleFile } from "../../types/editorial";

interface BuiltinDossierSpec {
  code: string;
  name: string;
  keywords: string[];
  tierASources: string;
  preferredAngles: string;
  prohibitedTraps: string;
  invariant: string;
}

const DOSSIER_KEYWORD_SIGNATURES: BuiltinDossierSpec[] = [
  {
    code: 'ALG-SAHEL',
    name: 'الأمن الإقليمي والساحل والجوار',
    keywords: [
      'الساحل', 'مالي', 'النيجر', 'بوركينا', 'ليبيا', 'تونس', 'موريتانيا',
      'أزواد', 'كيدال', 'باماكو', 'نيامي', 'تمنراست', 'تندوف', 'تنمية حدودية',
      'الحدود الجنوبية', 'مرتزقة', 'فاغنر', 'تنظيمات مسلحة', 'sahel', 'mali', 'niger',
    ],
    tierASources: 'رئاسة الجمهورية، وزارة الدفاع الوطني، وزارة الخارجية، APS، الاتحاد الإفريقي.',
    preferredAngles: 'جغرافيا الحدث (geo) + أثر الفراشة (ripple)',
    prohibitedTraps: 'تخمين تحركات أمنية غير معلنة أو الانجرار لسجالات إقليمية عابرة (5.1 §2.4).',
    invariant: 'الحلول السياسية التوافقية، رفض التدخل العسكري الأجنبي، وربط الاستقرار بالتنمية الحدودية.',
  },
  {
    code: 'ALG-CORRIDOR',
    name: 'الطاقة والممرات القارية والربط الإفريقي',
    keywords: [
      'سوناطراك', 'سونلغاز', 'الغاز', 'الأنبوب', 'العابر للصحراء', 'الهيدروجين',
      'ميناء', 'موانئ', 'سكة حديد', 'سكك', 'غارا جبيلات', 'ألياف بصرية',
      'لاغوس', 'الزويرات', 'zlecaf', 'afcfta', 'tsgp', 'medgaz', 'transmed', 'sonatrach',
      'SoutH2', 'كهرباء', 'النفط', 'الطاقة',
    ],
    tierASources: 'وزارة الطاقة والمناجم، سوناطراك، سونلغاز، وزارة الأشغال العمومية، APS.',
    preferredAngles: 'صراع المصالح والأرقام (money) + جغرافيا الحدث (geo)',
    prohibitedTraps: 'الخلط بين الطاقة الاسمية والتدفق الفعلي، أو الإخلال بميثاق الرعايات (5.4).',
    invariant: 'تعزيز موثوقية الإمداد الأورومتوسطي ومشاريع التكامل والربط اللوجستي الإفريقي.',
  },
  {
    code: 'ALG-ECON',
    name: 'الاقتصاد الوطني والمشاريع الكبرى والتحول الهيكلي',
    keywords: [
      'بنك الجزائر', 'الديوان الوطني للإحصائيات', 'ons', 'التضخم', 'سعر الصرف',
      'احتياطات الصرف', 'الميزان التجاري', 'الجمارك', 'خارج المحروقات', 'الفوسفات',
      'تحلية المياه', 'الأمن الغذائي', 'القمح', 'الزراعة الصحراوية', 'المالية', 'قانون الاستثمار',
      'النمو الاقتصادي', 'المديونية', 'البنوك', 'الحبوب',
    ],
    tierASources: 'ONS، بنك الجزائر، المديرية العامة للجمارك، وزارة المالية، وزارة التجارة، وزارة الري والفلاحة.',
    preferredAngles: 'صراع المصالح والأرقام (money) + تفكيك التوقيت (timing)',
    prohibitedTraps: 'نشر تقديرات أجنبية غير مقاطعة مع الأرقام الوطنية أو إطلاق وعود بلا مؤشرات إنجاز.',
    invariant: 'السيادة الاقتصادية، تنويع الصادرات، ومقاطعة البيانات بالأرقام القطاعية المؤرخة.',
  },
  {
    code: 'ALG-DIPLO',
    name: 'العقيدة الدبلوماسية والشرعية الدولية',
    keywords: [
      'مجلس الأمن', 'الأمم المتحدة', 'الاتحاد الإفريقي', 'الصحراء الغربية', 'فلسطين',
      'غزة', 'تصفية الاستعمار', 'عدم الانحياز', 'حق تقرير المصير', 'وزارة الخارجية',
      'البعثة الدائمة', 'اتفاقية', 'مذكرة تفاهم', 'عقوبات', 'التحكيم الدولي', 'uncitral',
      'بريكس', 'الشراكة الاستراتيجية', 'أوروبا', 'واشنطن', 'موسكو', 'بكين', 'باريس', 'مدريد',
    ],
    tierASources: 'وزارة الخارجية، البعثة الدائمة بالأمم المتحدة، بيانات مجلس الأمن والاتحاد الإفريقي، APS.',
    preferredAngles: 'تفكيك الخطاب (discourse) + تفكيك التوقيت (timing)',
    prohibitedTraps: 'استباق المواقف الرسمية أثناء الصمت الدبلوماسي (2.13) أو استبدال الحجة القانونية بالانفعال.',
    invariant: 'الندية، عدم الانحياز الإيجابي، والالتزام بالشرعية الدولية وتصفية الاستعمار.',
  },
  {
    code: 'ALG-SHIELD',
    name: 'مكافحة الدعاية والحروب الإدراكية',
    keywords: [
      'تضليل', 'دعاية', 'إشاعة', 'فبركة', 'حملة إعلامية', 'حرب إدراكية',
      'تفكيك سردية', 'ادعاء', 'ذباب إلكتروني', 'أمن سيبراني', 'قرصنة', 'تسريب',
      'فيديو متداول', 'osint', 'مغالطة', 'ابتزاز إعلامي', 'تشويه', 'تشهير',
    ],
    tierASources: 'APS، البيانات الوزارية القطاعية، الإحصاءات الرسمية، الفحص العكسي OSINT.',
    preferredAngles: 'تفكيك السردية (debunk_fallacies / debunk_timing / debunk_numbers)',
    prohibitedTraps: 'ترويج أسماء منصات القائمة السوداء (5.2 §3) أو الانفعال الدفاعي.',
    invariant: 'التفكيك الهادئ بالمغالطة والتوقيت والرقم الرسمي المؤرخ دون تضخيم دعائي.',
  },
];

export function detectStrategicDossiers(
  text: string,
  rules?: EditorialRuleFile[],
  maxDossiers = 2,
): DetectedDossierMatch[] {
  const normalized = text.toLowerCase();
  if (!normalized.trim()) return [];

  // Merge any metadata enriched from 00_AI_Policy_Pack.json strategic_dossiers if present
  const packDossiers = new Map<
    string,
    { tier_a_sources?: string; preferred_angles?: string; prohibited_traps?: string; invariant?: string; name?: string }
  >();
  const packRule = rules?.find((r) => r.filename === '00_AI_Policy_Pack.json');
  if (packRule && packRule.enabled) {
    try {
      const parsed = JSON.parse(packRule.content) as {
        strategic_dossiers?: Array<{
          code?: string;
          name?: string;
          tier_a_sources?: string;
          preferred_angles?: string;
          prohibited_traps?: string;
          invariant?: string;
        }>;
      };
      if (Array.isArray(parsed?.strategic_dossiers)) {
        for (const d of parsed.strategic_dossiers) {
          if (d.code) packDossiers.set(d.code, d);
        }
      }
    } catch {
      // Ignore parse failures and use static baseline
    }
  }

  const matches: DetectedDossierMatch[] = [];
  for (const spec of DOSSIER_KEYWORD_SIGNATURES) {
    const matchedKeywords = spec.keywords.filter((kw) =>
      normalized.includes(kw.toLowerCase()),
    );
    if (matchedKeywords.length === 0) continue;

    const live = packDossiers.get(spec.code);
    matches.push({
      code: spec.code,
      name: live?.name?.replace(/^\d+\.\s*/, '') || spec.name,
      score: matchedKeywords.length,
      matchedKeywords: matchedKeywords.slice(0, 5),
      tierASources: live?.tier_a_sources || spec.tierASources,
      preferredAngles: live?.preferred_angles || spec.preferredAngles,
      prohibitedTraps: live?.prohibited_traps || spec.prohibitedTraps,
      invariant: live?.invariant || spec.invariant,
    });
  }

  matches.sort((a, b) => b.score - a.score);
  return matches.slice(0, Math.max(1, maxDossiers));
}

