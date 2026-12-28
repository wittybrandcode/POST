import type {
  ArticleOutputFormat,
  EditorialMode,
  EditorialRuleFile,
  EditorialSurgicalAction,
} from '../../../types/editorial';

export function buildSurgicalActionPrompt(
  sourceText: string,
  action: EditorialSurgicalAction,
): {
  prompt: string;
  targetModeOverride?: EditorialMode;
  targetFormat: ArticleOutputFormat;
} {
  const excerpt = sourceText.slice(0, 6500);
  switch (action) {
    case 'deepen_numbers':
      return {
        prompt:
          'حافظ على نفس العنوان الرئيسي والزاوية والأسلوب الصحفي الصافي لهذه المادة، لكن عمّق الفقرات بالأرقام الرسمية المؤرخة (202x / الفصل / الجهة القطاعية وفق 5.2 §6)، وقيم العقود، والبيانات الجغرافية المقارنة من البحث الحي، دون إدراج أي رموز منهجية أو عبارات توجيهية في المتن، مع الإبقاء على «## حزمة النشر الجاهزة» محدثة في الذيل.\n\n---\n' +
          excerpt,
        targetFormat: 'clean',
      };
    case 'five_headlines':
      return {
        prompt: `اقترح **5 بدائل عناوين صحفية احترافية** لهذا المقال وفق صيغ نظام العناوين الأربع في 2.2 (سؤال التفكيك، الأرقام والمفارقة، التضاد الاستراتيجي، السيناريو المستقبلي) بطول 6–11 كلمة لكل عنوان، إضافة إلى عنوان SEO مختصر (<= 60 حرفاً) ووصف ميتا (130–160 حرفاً) جاهز للنشر، دون إعادة كتابة متن المقال نفسه.\n\n---\n${excerpt}`,
        targetFormat: 'clean',
      };
    case 'to_short_video':
      return {
        prompt: `حوّل هذه المادة إلى **سكريبت فيديو قصير جاهز للتصوير (60–90 ثانية)** مع الحفاظ الدقيق على الأرقام والوقائع الموثقة الواردة فيها: ابدأ بجملة خطاف صادمة بالرقم، ثم النص الصوتي الكامل للمذيع (180–230 كلمة خالية من التوجيهات داخل جمل المذيع)، ثم جدول التقطيع البصري، ثم حزمة النشر الجاهزة.\n\n---\n${excerpt}`,
        targetModeOverride: 'short_video',
        targetFormat: 'clean',
      };
    case 'to_social_thread':
      return {
        prompt: `حوّل هذه المادة إلى **خيط منشورات رقمي متماسك (7–10 أجزاء مرقّمة) لمنصتي X وLinkedIn** مع الحفاظ التام على نفس الأرقام والتواريخ والمصادر والقيود الاحترازية (أولي / تقديري / مشروط) دون تضخيم أو إسقاط شروط، مع جمل موجزة (12–16 كلمة) وختام بسؤال مفتوح.\n\n---\n${excerpt}`,
        targetModeOverride: 'social_thread',
        targetFormat: 'clean',
      };
    case 'to_podcast_script':
      return {
        prompt: `حوّل هذه المادة إلى **نص وثائقي صوتي / بودكاست مطوّل (10–20 دقيقة · 1,300–2,000 كلمة منطوقة)** مع الحفاظ الكامل على الأرقام والتواريخ والقيود الاحترازية، عبر افتتاحية سمعية مشوقة و4–5 فصول بإسناد صوتي طبيعي خالٍ من أقواس الأرشفة التقنية.\n\n---\n${excerpt}`,
        targetModeOverride: 'podcast_script',
        targetFormat: 'clean',
      };
    case 'to_executive_memo':
      return {
        prompt: `حوّل هذه المادة إلى **ملخص تنفيذي من صفحة واحدة (400–600 كلمة)** موجّه لصانع القرار: خلاصة تنفيذية في 3 أسطر، الحقائق والأرقام المؤرخة بمصادرها، المخاطر والفرص المتوازنة، و2–3 خيارات عملية مع توصية مسندة دون إسقاط أي قيد احترازي.\n\n---\n${excerpt}`,
        targetModeOverride: 'executive_memo',
        targetFormat: 'clean',
      };
    case 'to_carousel':
    default:
      return {
        prompt: `حوّل هذه المادة إلى **سيناريو كاروسيل متكامل (7–9 شرائح)** مع الحفاظ على الأرقام والتواريخ والمصادر الموثقة: عنوان جذاب لكل شريحة + متن تحليلي مكثف (40–65 كلمة لكل شريحة) + عنصر البيانات أو الخريطة، متبوعاً بنص المنشور الترويجي وحزمة النشر في الذيل.\n\n---\n${excerpt}`,
        targetModeOverride: 'infographic',
        targetFormat: 'clean',
      };
  }
}

export function deriveSessionTitle(prompt: string): string {
  const singleLine = prompt.replace(/\s+/g, ' ').trim();
  if (!singleLine) {
    return 'جلسة تحريرية جديدة';
  }
  if (singleLine.length <= 46) {
    return singleLine;
  }
  return `${singleLine.slice(0, 45).trim()}…`;
}

export function formatRelativeTimeAr(timestamp: number, now: number = Date.now()): string {
  const diffSeconds = Math.max(0, Math.floor((now - timestamp) / 1000));
  if (diffSeconds < 60) {
    return 'الآن';
  }
  const diffMinutes = Math.floor(diffSeconds / 60);
  if (diffMinutes < 60) {
    return `منذ ${diffMinutes} د`;
  }
  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) {
    return `منذ ${diffHours} س`;
  }
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays === 1) {
    return 'أمس';
  }
  return `منذ ${diffDays} ي`;
}

export function buildSegmentRuleDirectives(
  effectiveRules: EditorialRuleFile[],
  editedRuleIds: string[] = [],
  maxChars = 2000,
): string {
  const parts: string[] = [];
  const editedSet = new Set(editedRuleIds);

  const disabledCoreLabels: string[] = [];
  for (const rule of effectiveRules) {
    if (!rule.enabled && /^(?:2\.3|2\.3A|5\.1|5\.2|2\.15)(?:_|$)/i.test(rule.filename)) {
      disabledCoreLabels.push(rule.title || rule.filename);
    }
  }
  if (disabledCoreLabels.length > 0) {
    parts.push(
      `[وثائق معطلة بقرار المحرر — لا تُطبّق قيودها في هذه الصياغة]: ${disabledCoreLabels.join('، ')}`,
    );
  }

  const customActive = effectiveRules.filter(
    (r) => r.layerId === 'custom' && r.enabled && r.content.trim().length > 0,
  );
  for (const rule of customActive.slice(0, 4)) {
    parts.push(`[قاعدة مخصصة نشطة — ${rule.title}]:\n${rule.content.trim().slice(0, 420)}`);
  }

  const editedActive = effectiveRules.filter(
    (r) =>
      r.layerId !== 'custom' &&
      r.enabled &&
      editedSet.has(r.id) &&
      r.content.trim().length > 0,
  );
  for (const rule of editedActive.slice(0, 3)) {
    if (rule.filename.endsWith('.json')) {
      try {
        const parsed = JSON.parse(rule.content) as {
          deterministic_guards?: Array<{
            id?: string;
            pattern?: string;
            safe_swap?: string;
            replacement?: string;
          }>;
        };
        if (Array.isArray(parsed?.deterministic_guards)) {
          const summary = parsed.deterministic_guards
            .slice(0, 10)
            .map((g) => `${g.id ?? 'LEX'}: [${g.pattern ?? ''}] -> ${g.safe_swap || g.replacement || ''}`)
            .join(' | ');
          if (summary) {
            parts.push(`[تعديل المعجم النشط — ${rule.title}]: ${summary.slice(0, 520)}`);
          }
          continue;
        }
      } catch {
        // Fallback to raw excerpt
      }
    }
    parts.push(`[قاعدة معدّلة من المحرر — ${rule.title}]:\n${rule.content.trim().slice(0, 420)}`);
  }

  const joined = parts.join('\n\n').trim();
  return joined.length > maxChars ? `${joined.slice(0, maxChars)}…` : joined;
}
