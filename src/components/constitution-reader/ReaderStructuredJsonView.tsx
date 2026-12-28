import React from 'react';
import { ChevronDown, ChevronUp, Search } from 'lucide-react';
import type { EditorialRuleFile } from '../../types/editorial';
import {
  parseDesignTokensForReader,
  parseLexiconForReader,
} from '../../utils/constitutionReader';
import { findHighlightRanges } from '../../utils/search';

interface ReaderStructuredJsonViewProps {
  rule: EditorialRuleFile;
  fontClass: string;
}

type LexiconTab = 'domains' | 'trilingual' | 'guards' | 'contrast';

export function ReaderStructuredJsonView({
  rule,
  fontClass,
}: ReaderStructuredJsonViewProps) {
  const [rawOpen, setRawOpen] = React.useState(false);

  const lowerName = rule.filename.toLowerCase();
  const lexiconData = React.useMemo(
    () =>
      lowerName === '2.3a_sovereign_lexicon_guardrails.json'
        ? parseLexiconForReader(rule.content)
        : null,
    [lowerName, rule.content],
  );
  const tokensData = React.useMemo(
    () =>
      lowerName === '7.3_design_tokens.json'
        ? parseDesignTokensForReader(rule.content)
        : null,
    [lowerName, rule.content],
  );
  const policyPack = React.useMemo(() => {
    if (lowerName !== '00_ai_policy_pack.json') return null;
    try {
      return JSON.parse(rule.content) as Record<string, unknown>;
    } catch {
      return null;
    }
  }, [lowerName, rule.content]);

  if (lexiconData) {
    return (
      <div className="space-y-6">
        <LexiconEncyclopediaView data={lexiconData} fontClass={fontClass} />
        <RawJsonToggle raw={rule.content} open={rawOpen} onToggle={() => setRawOpen((p) => !p)} />
      </div>
    );
  }

  if (tokensData) {
    return (
      <div className="space-y-10">
        {tokensData.swatches.length > 0 && (
          <section className="space-y-4">
            <h2 className="text-[19px] font-extrabold text-[#18181B] dark:text-white pb-2 border-b border-[#EAEAE6] dark:border-[#26262C]">
              لوحة الألوان المعتمدة
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
              {tokensData.swatches.map((s) => (
                <div
                  key={s.token}
                  className="flex items-start gap-3 p-3 border border-[#EAEAE6] dark:border-[#26262C] bg-[#FAFAF9] dark:bg-[#1E1E24]"
                >
                  <span
                    aria-hidden="true"
                    className="w-10 h-10 shrink-0 border border-black/10 dark:border-white/15"
                    style={{ backgroundColor: s.value }}
                  />
                  <div className="min-w-0">
                    <div dir="ltr" className="text-[12px] font-mono font-bold text-[#18181B] dark:text-white truncate text-right">
                      {s.value}
                    </div>
                    <div dir="ltr" className="text-[11px] font-mono text-[#71717A] dark:text-[#9CA3AF] truncate text-right">
                      {s.token}
                    </div>
                    {s.usage && (
                      <p className="mt-1 text-[11.5px] leading-snug text-[#52525B] dark:text-[#B4B4BC]">
                        {s.usage}
                      </p>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {tokensData.rows.length > 0 && (
          <section className="space-y-3">
            <h2 className="text-[19px] font-extrabold text-[#18181B] dark:text-white pb-2 border-b border-[#EAEAE6] dark:border-[#26262C]">
              القيم البصرية والهندسية
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full text-right border-collapse text-[13.5px]">
                <thead>
                  <tr className="border-b border-[#D4D4D2] dark:border-[#34343C] text-[12px] text-[#71717A] dark:text-[#9CA3AF]">
                    <th className="py-2.5 pl-4 font-bold">المعرّف</th>
                    <th className="py-2.5 px-3 font-bold">القيمة</th>
                    <th className="py-2.5 pr-3 font-bold">الاستخدام</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EAEAE6] dark:divide-[#26262C]">
                  {tokensData.rows.map((r) => (
                    <tr key={r.token}>
                      <td dir="ltr" className="py-2.5 pl-4 font-mono text-[12px] text-[#18181B] dark:text-white text-right">
                        {r.token}
                      </td>
                      <td dir="ltr" className="py-2.5 px-3 font-mono text-[12px] text-[#52525B] dark:text-[#D4D4D8] text-right">
                        {r.value}
                      </td>
                      <td className="py-2.5 pr-3 text-[#52525B] dark:text-[#B4B4BC]">
                        {r.usage}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        <RawJsonToggle raw={rule.content} open={rawOpen} onToggle={() => setRawOpen((p) => !p)} />
      </div>
    );
  }

  if (policyPack) {
    return (
      <div className="space-y-8">
        <PolicyPackEncyclopediaView pack={policyPack} fontClass={fontClass} />
        <RawJsonToggle raw={rule.content} open={rawOpen} onToggle={() => setRawOpen((p) => !p)} />
      </div>
    );
  }

  return (
    <pre
      dir="ltr"
      className="p-4 bg-[#F6F6F5] dark:bg-[#1E1E24] border border-[#EAEAE6] dark:border-[#26262C] overflow-x-auto text-[12.5px] font-mono leading-relaxed text-[#18181B] dark:text-[#E4E4E7]"
    >
      <code>{rule.content}</code>
    </pre>
  );
}

function LexiconEncyclopediaView({
  data,
  fontClass,
}: {
  data: NonNullable<ReturnType<typeof parseLexiconForReader>>;
  fontClass: string;
}) {
  const [tab, setTab] = React.useState<LexiconTab>('domains');
  const [filter, setFilter] = React.useState('');

  const matches = React.useCallback(
    (text: string) => !filter.trim() || findHighlightRanges(text, filter, 1).length > 0,
    [filter],
  );

  const filteredDomains = React.useMemo(
    () =>
      data.domains.filter(
        (d) =>
          matches(d.title) ||
          matches(d.dossier) ||
          d.entries.some(
            (e) =>
              matches(e.concept) ||
              matches(e.approved_term) ||
              e.avoid_terms.some(matches),
          ),
      ),
    [data.domains, matches],
  );

  const filteredTrilingual = React.useMemo(
    () =>
      data.trilingual.filter(
        (t) =>
          matches(t.ar) ||
          matches(t.fr) ||
          matches(t.en) ||
          matches(t.domain),
      ),
    [data.trilingual, matches],
  );

  const filteredGuards = React.useMemo(
    () =>
      data.guards.filter(
        (g) =>
          matches(g.id) ||
          matches(g.pattern) ||
          matches(g.safe_swap ?? '') ||
          matches(g.reason ?? ''),
      ),
    [data.guards, matches],
  );

  const filteredPairs = React.useMemo(
    () =>
      data.contrastPairs.filter(
        (p) =>
          matches(p.topic) ||
          matches(p.rejected_pattern) ||
          matches(p.approved_pattern) ||
          matches(p.why ?? ''),
      ),
    [data.contrastPairs, matches],
  );

  const tabs: Array<{ id: LexiconTab; label: string; count: number }> = [
    { id: 'domains', label: 'المعاجم القطاعية', count: data.domains.length },
    { id: 'trilingual', label: 'المصطلحات الثلاثية', count: data.trilingual.length },
    { id: 'guards', label: 'القواعد اللغوية', count: data.guards.length },
    { id: 'contrast', label: 'أمثلة المقارنة', count: data.contrastPairs.length },
  ];

  return (
    <div className={`space-y-6 ${fontClass}`}>
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-[#EAEAE6] dark:border-[#26262C] pb-3">
        <div
          role="tablist"
          aria-label="أقسام المعجم السيادي"
          className="flex items-center gap-1 overflow-x-auto no-scrollbar"
        >
          {tabs.map((t) => {
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setTab(t.id)}
                className={`px-2.5 py-1.5 text-[12px] font-semibold border-0 rounded-none transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-[#18181B] dark:bg-white text-white dark:text-[#18181B]'
                    : 'bg-transparent text-[#52525B] dark:text-[#A1A1AA] hover:bg-[#F4F4F2] dark:hover:bg-[#24242A] hover:text-[#18181B] dark:hover:text-white'
                }`}
              >
                {t.label}{' '}
                <span className="opacity-70 tabular-nums font-normal">({t.count})</span>
              </button>
            );
          })}
        </div>

        <label className="relative flex items-center shrink-0">
          <Search className="w-3.5 h-3.5 text-[#9CA3AF] absolute right-2.5 pointer-events-none" aria-hidden="true" />
          <input
            type="search"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="تصفية سريعة..."
            className="h-8 pr-8 pl-3 w-full md:w-44 bg-[#F4F4F2] dark:bg-[#222228] text-[12.5px] text-[#18181B] dark:text-white placeholder:text-[#9CA3AF] border border-transparent focus:border-[#D4D4D2] dark:focus:border-[#3F3F46] outline-none rounded-none"
          />
        </label>
      </div>

      {tab === 'domains' && (
        <div className="space-y-8">
          {filteredDomains.map((dom) => (
            <section key={dom.domain_id} className="space-y-3">
              <div className="pb-2 border-b border-[#EAEAE6] dark:border-[#26262C] flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="text-[19px] font-extrabold text-[#18181B] dark:text-white">
                  {dom.title}
                </h2>
                <span className="text-[12px] text-[#71717A] dark:text-[#9CA3AF]">
                  {dom.ref}
                </span>
              </div>
              <div className="space-y-5">
                {dom.entries.map((entry, idx) => (
                  <div key={`${dom.domain_id}-${idx}`} className="space-y-1.5">
                    <h3 className="text-[15.5px] font-bold text-[#18181B] dark:text-white">
                      {entry.concept}
                    </h3>
                    <p className="leading-[1.85] text-[#27272A] dark:text-[#E4E4E7]">
                      <span className="font-bold text-[#047857] dark:text-[#34D399]">
                        المعتمد:{' '}
                      </span>
                      {entry.approved_term}
                    </p>
                    {entry.avoid_terms.length > 0 && (
                      <p className="leading-[1.8] text-[#52525B] dark:text-[#B4B4BC]">
                        <span className="font-bold text-[#B91C1C] dark:text-[#F87171]">
                          يُتجنّب:{' '}
                        </span>
                        {entry.avoid_terms.join(' · ')}
                      </p>
                    )}
                    {entry.context_rule && (
                      <p className="text-[0.92em] leading-[1.85] text-[#52525B] dark:text-[#A1A1AA]">
                        {entry.context_rule}
                      </p>
                    )}
                    {entry.exception_rule && (
                      <p className="text-[0.88em] leading-[1.8] text-[#71717A] dark:text-[#9CA3AF]">
                        استثناء: {entry.exception_rule}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}

      {tab === 'trilingual' && (
        <div className="overflow-x-auto">
          <table className="w-full text-right border-collapse text-[13.5px]">
            <thead>
              <tr className="border-b border-[#D4D4D2] dark:border-[#34343C] text-[12px] text-[#71717A] dark:text-[#9CA3AF]">
                <th className="py-2.5 pl-3 font-bold text-right">العربية</th>
                <th dir="ltr" className="py-2.5 px-3 font-bold text-left">Français</th>
                <th dir="ltr" className="py-2.5 pr-3 font-bold text-left">English</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EAEAE6] dark:divide-[#26262C]">
              {filteredTrilingual.map((t) => (
                <tr key={t.id}>
                  <td className="py-2.5 pl-3 align-top">
                    <div className="font-bold text-[#18181B] dark:text-white">{t.ar}</div>
                    <div className="text-[11px] text-[#9CA3AF] mt-0.5">{t.domain}</div>
                  </td>
                  <td dir="ltr" className="py-2.5 px-3 align-top text-left text-[#3F3F46] dark:text-[#D4D4D8]">
                    {t.fr}
                  </td>
                  <td dir="ltr" className="py-2.5 pr-3 align-top text-left text-[#52525B] dark:text-[#B4B4BC]">
                    {t.en}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'guards' && (
        <ul className="divide-y divide-[#EAEAE6] dark:divide-[#26262C]">
          {filteredGuards.map((g) => (
            <li key={g.id} className="py-4 space-y-1.5">
              <div className="flex flex-wrap items-center gap-2 text-[12px] text-[#71717A] dark:text-[#9CA3AF]">
                <span dir="ltr" className="font-mono font-bold text-[#18181B] dark:text-white">
                  {g.id}
                </span>
                <span aria-hidden="true">·</span>
                <span>{g.severity === 'error' ? 'خط أحمر إلزامي' : 'تنبيه تحريري'}</span>
                <span aria-hidden="true">·</span>
                <span>{g.ref}</span>
              </div>
              {g.safe_swap && (
                <p className="leading-[1.8] text-[#27272A] dark:text-[#E4E4E7]">
                  <span className="font-bold text-[#047857] dark:text-[#34D399]">
                    البديل المعتمد:{' '}
                  </span>
                  {g.safe_swap}
                </p>
              )}
              {g.reason && (
                <p className="text-[0.92em] leading-[1.8] text-[#52525B] dark:text-[#B4B4BC]">
                  {g.reason}
                </p>
              )}
            </li>
          ))}
        </ul>
      )}

      {tab === 'contrast' && (
        <div className="space-y-6">
          {filteredPairs.map((p, idx) => (
            <div
              key={`${p.mode}-${idx}`}
              className="pb-6 border-b border-[#EAEAE6] dark:border-[#26262C] last:border-b-0 space-y-3"
            >
              <div className="text-[14.5px] font-bold text-[#18181B] dark:text-white">
                {p.topic}
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="p-3.5 bg-[#FEF2F2]/70 dark:bg-[#271819] border border-[#FECACA] dark:border-[#4B2629]">
                  <div className="text-[11px] font-bold text-[#B91C1C] dark:text-[#F87171] mb-1">
                    صياغة غير معتمدة
                  </div>
                  <p className="text-[0.92em] leading-[1.8] text-[#27272A] dark:text-[#E4E4E7]">
                    {p.rejected_pattern}
                  </p>
                </div>
                <div className="p-3.5 bg-[#ECFDF5]/70 dark:bg-[#14251F] border border-[#A7F3D0] dark:border-[#234A3B]">
                  <div className="text-[11px] font-bold text-[#047857] dark:text-[#34D399] mb-1">
                    صياغة معتمدة
                  </div>
                  <p className="text-[0.92em] leading-[1.8] text-[#27272A] dark:text-[#E4E4E7]">
                    {p.approved_pattern}
                  </p>
                </div>
              </div>
              {p.why && (
                <p className="text-[0.88em] leading-[1.75] text-[#71717A] dark:text-[#9CA3AF]">
                  التعليل: {p.why}
                </p>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function PolicyPackEncyclopediaView({
  pack,
  fontClass,
}: {
  pack: Record<string, unknown>;
  fontClass: string;
}) {
  const priority = Array.isArray(pack.governance_priority)
    ? (pack.governance_priority as string[])
    : [];
  const gate0 = Array.isArray(pack.gate0_red_lines)
    ? (pack.gate0_red_lines as string[])
    : [];
  const dossiers = Array.isArray(pack.strategic_dossiers)
    ? (pack.strategic_dossiers as Array<Record<string, unknown>>)
    : [];
  const anchors = Array.isArray(pack.legislative_anchors)
    ? (pack.legislative_anchors as Array<Record<string, unknown>>)
    : [];
  const registers = Array.isArray(pack.tone_registers)
    ? (pack.tone_registers as Array<Record<string, unknown>>)
    : [];

  return (
    <div className={`space-y-9 ${fontClass}`}>
      {priority.length > 0 && (
        <section className="space-y-2.5">
          <h2 className="text-[19px] font-extrabold text-[#18181B] dark:text-white pb-2 border-b border-[#EAEAE6] dark:border-[#26262C]">
            هرم الأولوية الحاكمة
          </h2>
          <ol className="list-decimal pr-5 space-y-1.5 text-[#27272A] dark:text-[#E4E4E7] leading-[1.85]">
            {priority.map((item, idx) => (
              <li key={idx}>{item}</li>
            ))}
          </ol>
        </section>
      )}

      {gate0.length > 0 && (
        <section className="space-y-2.5">
          <h2 className="text-[19px] font-extrabold text-[#18181B] dark:text-white pb-2 border-b border-[#EAEAE6] dark:border-[#26262C]">
            الخطوط الحمراء المانعة (Gate-0)
          </h2>
          <ul className="list-disc pr-5 space-y-1.5 text-[#27272A] dark:text-[#E4E4E7] leading-[1.85]">
            {gate0.map((line, idx) => (
              <li key={idx}>{line}</li>
            ))}
          </ul>
        </section>
      )}

      {dossiers.length > 0 && (
        <section className="space-y-4">
          <h2 className="text-[19px] font-extrabold text-[#18181B] dark:text-white pb-2 border-b border-[#EAEAE6] dark:border-[#26262C]">
            الملفات الاستراتيجية الخمسة
          </h2>
          <div className="space-y-5">
            {dossiers.map((d, idx) => (
              <div key={idx} className="pb-4 border-b border-[#EAEAE6] dark:border-[#26262C] last:border-b-0 space-y-1">
                <h3 className="text-[16px] font-bold text-[#18181B] dark:text-white">
                  {String(d.name ?? d.code ?? '')}
                </h3>
                {Boolean(d.invariant) && (
                  <p className="leading-[1.85] text-[#27272A] dark:text-[#E4E4E7]">
                    {String(d.invariant)}
                  </p>
                )}
                {Boolean(d.tier_a_sources) && (
                  <p className="text-[0.9em] text-[#71717A] dark:text-[#9CA3AF]">
                    المصادر المرجعية: {String(d.tier_a_sources)}
                  </p>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {registers.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-[19px] font-extrabold text-[#18181B] dark:text-white pb-2 border-b border-[#EAEAE6] dark:border-[#26262C]">
            السجلات اللغوية والنبرة
          </h2>
          <div className="overflow-x-auto">
            <table className="w-full text-right border-collapse text-[13.5px]">
              <thead>
                <tr className="border-b border-[#D4D4D2] dark:border-[#34343C] text-[12px] text-[#71717A] dark:text-[#9CA3AF]">
                  <th className="py-2.5 pl-3 font-bold">السجل</th>
                  <th className="py-2.5 px-3 font-bold">المجالات</th>
                  <th className="py-2.5 pr-3 font-bold">ما يُتجنّب</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EAEAE6] dark:divide-[#26262C]">
                {registers.map((r, idx) => (
                  <tr key={idx}>
                    <td className="py-2.5 pl-3 font-bold text-[#18181B] dark:text-white whitespace-nowrap">
                      {String(r.register ?? '')}
                    </td>
                    <td className="py-2.5 px-3 text-[#3F3F46] dark:text-[#D4D4D8]">
                      {String(r.domains ?? '')}
                    </td>
                    <td className="py-2.5 pr-3 text-[#52525B] dark:text-[#B4B4BC]">
                      {String(r.avoid ?? '')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {anchors.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-[19px] font-extrabold text-[#18181B] dark:text-white pb-2 border-b border-[#EAEAE6] dark:border-[#26262C]">
            المرجعيات التشريعية ({anchors.length})
          </h2>
          <div className="overflow-x-auto">
            <table className="w-full text-right border-collapse text-[13.5px]">
              <thead>
                <tr className="border-b border-[#D4D4D2] dark:border-[#34343C] text-[12px] text-[#71717A] dark:text-[#9CA3AF]">
                  <th className="py-2.5 pl-3 font-bold">المجال</th>
                  <th className="py-2.5 px-3 font-bold">النص المرجعي</th>
                  <th className="py-2.5 pr-3 font-bold">القاعدة التحريرية</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EAEAE6] dark:divide-[#26262C]">
                {anchors.map((a, idx) => (
                  <tr key={idx}>
                    <td className="py-2.5 pl-3 font-bold text-[#18181B] dark:text-white align-top">
                      {String(a.topic ?? '')}
                    </td>
                    <td className="py-2.5 px-3 text-[#52525B] dark:text-[#D4D4D8] align-top">
                      {String(a.framework ?? '')}
                    </td>
                    <td className="py-2.5 pr-3 text-[#3F3F46] dark:text-[#B4B4BC] align-top leading-[1.75]">
                      {String(a.editorial_rule ?? '')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}

function RawJsonToggle({
  raw,
  open,
  onToggle,
}: {
  raw: string;
  open: boolean;
  onToggle: () => void;
}) {
  return (
    <div className="pt-4 border-t border-[#EAEAE6] dark:border-[#26262C]">
      <button
        type="button"
        onClick={onToggle}
        className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-[#71717A] dark:text-[#9CA3AF] hover:text-[#18181B] dark:hover:text-white bg-transparent border-0 p-0 cursor-pointer"
      >
        {open ? (
          <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
        ) : (
          <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
        )}
        <span>{open ? 'إخفاء النص المهيكل الخام' : 'عرض النص المهيكل الخام (JSON)'}</span>
      </button>
      {open && (
        <pre
          dir="ltr"
          className="mt-3 p-4 bg-[#F6F6F5] dark:bg-[#1E1E24] border border-[#EAEAE6] dark:border-[#26262C] overflow-x-auto text-[11.5px] font-mono leading-relaxed text-[#3F3F46] dark:text-[#D4D4D8] max-h-[420px]"
        >
          <code>{raw}</code>
        </pre>
      )}
    </div>
  );
}
