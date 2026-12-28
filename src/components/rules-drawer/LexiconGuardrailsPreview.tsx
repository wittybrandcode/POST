import React from 'react';
import { APP_VERSION } from '../../constants/version';
import type { EditorialRuleFile } from '../../types/editorial';
import {
  extractDomainGlossaries,
  extractFewShotContrastPairs,
  extractTrilingualMatrix,
} from '../../utils/policyGuardrails';

interface LexiconGuardrailsPreviewProps {
  rule: EditorialRuleFile;
}

export function LexiconGuardrailsPreview({
  rule,
}: LexiconGuardrailsPreviewProps) {
  const [lexiconTab, setLexiconTab] = React.useState<
    'glossaries' | 'trilingual' | 'contrast'
  >('glossaries');

  const glossaries = React.useMemo(
    () => extractDomainGlossaries([rule]),
    [rule],
  );
  const trilingualTerms = React.useMemo(
    () => extractTrilingualMatrix([rule]),
    [rule],
  );
  const contrastPairs = React.useMemo(
    () => extractFewShotContrastPairs([rule]),
    [rule],
  );

  if (glossaries.length === 0) return null;

  return (
    <div
      data-testid="domain-glossaries-preview"
      className="p-2.5 bg-[#F6F6F5] dark:bg-[#27272C] space-y-2"
    >
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <div className="text-[11px] font-bold text-[#18181B] dark:text-white">
          المعجم السيادي التخصصي V{APP_VERSION} ({glossaries.length} مجالاً ·{' '}
          {trilingualTerms.length} ثلاثي اللغة · {contrastPairs.length} نموذجاً)
        </div>
        <div className="flex flex-wrap items-center gap-1">
          <button
            type="button"
            onClick={() => setLexiconTab('glossaries')}
            className={`border-0 h-6 px-2 text-[10.5px] font-semibold transition-colors whitespace-nowrap ${
              lexiconTab === 'glossaries'
                ? 'bg-[#18181B] text-white dark:bg-white dark:text-[#18181B]'
                : 'bg-[#EBEBEA] dark:bg-[#313138] text-[#18181B] dark:text-white hover:bg-[#DCDCD9] dark:hover:bg-[#3D3D46]'
            }`}
          >
            المجالات ({glossaries.length})
          </button>
          <button
            type="button"
            onClick={() => setLexiconTab('trilingual')}
            className={`border-0 h-6 px-2 text-[10.5px] font-semibold transition-colors whitespace-nowrap ${
              lexiconTab === 'trilingual'
                ? 'bg-[#18181B] text-white dark:bg-white dark:text-[#18181B]'
                : 'bg-[#EBEBEA] dark:bg-[#313138] text-[#18181B] dark:text-white hover:bg-[#DCDCD9] dark:hover:bg-[#3D3D46]'
            }`}
          >
            التكافؤ الثلاثي ({trilingualTerms.length})
          </button>
          <button
            type="button"
            onClick={() => setLexiconTab('contrast')}
            className={`border-0 h-6 px-2 text-[10.5px] font-semibold transition-colors whitespace-nowrap ${
              lexiconTab === 'contrast'
                ? 'bg-[#18181B] text-white dark:bg-white dark:text-[#18181B]'
                : 'bg-[#EBEBEA] dark:bg-[#313138] text-[#18181B] dark:text-white hover:bg-[#DCDCD9] dark:hover:bg-[#3D3D46]'
            }`}
          >
            قبل / بعد ({contrastPairs.length})
          </button>
        </div>
      </div>

      {lexiconTab === 'glossaries' && (
        <div className="grid grid-cols-1 gap-1.5 max-h-64 overflow-y-auto pr-0.5">
          {glossaries.map((dom) => (
            <div
              key={dom.domain_id}
              className="p-2 bg-white dark:bg-[#202024] text-[10.5px] space-y-1"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E4E4E2] dark:border-[#2C2C33] pb-1.5">
                <span className="font-bold text-[#F40009]">{dom.title}</span>
                <span
                  dir="ltr"
                  className="text-[10px] font-mono text-[#52525B] dark:text-[#A1A1AA]"
                >
                  {dom.dossier} · {dom.ref}
                </span>
              </div>
              <div className="space-y-1.5">
                {dom.entries.map((entry) => (
                  <div key={entry.concept} className="leading-relaxed">
                    <div className="font-bold text-[#18181B] dark:text-white">
                      {entry.concept}
                    </div>
                    <div className="text-[#18181B] dark:text-white">
                      <span className="font-semibold">المعتمد: </span>
                      {entry.approved_term}
                    </div>
                    <div className="text-[#F40009]">
                      <span className="font-semibold">الممنوع/غير الدقيق: </span>
                      {entry.avoid_terms.join(' · ')}
                    </div>
                    <div className="text-[#52525B] dark:text-[#D4D4D8]">
                      <span className="font-semibold">السياق: </span>
                      {entry.context_rule}
                    </div>
                    <div className="text-[#71717A] dark:text-[#A1A1AA]">
                      <span className="font-semibold">الاستثناء: </span>
                      {entry.exception_rule}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {lexiconTab === 'trilingual' && (
        <div
          data-testid="trilingual-matrix-preview"
          className="grid grid-cols-1 gap-2 max-h-72 overflow-y-auto pr-0.5"
        >
          {trilingualTerms.map((term) => (
            <div
              key={term.id}
              className="p-3 bg-white dark:bg-[#202024] text-[11px] space-y-1 leading-relaxed"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E4E4E2] dark:border-[#2C2C33] pb-1">
                <span className="font-bold text-[#18181B] dark:text-white">
                  {term.ar}
                </span>
                <span
                  dir="ltr"
                  className="text-[10px] font-mono text-[#52525B] dark:text-[#A1A1AA]"
                >
                  {term.id} · {term.domain} · {term.ref}
                </span>
              </div>
              <div
                dir="ltr"
                className="text-left text-[#18181B] dark:text-white font-mono text-[10.5px]"
              >
                <div>FR: {term.fr}</div>
                <div>EN: {term.en}</div>
                {term.forbidden_fr_en && (
                  <div className="text-[#F40009]">
                    Avoid: {term.forbidden_fr_en}
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {lexiconTab === 'contrast' && (
        <div
          data-testid="contrast-pairs-preview"
          className="grid grid-cols-1 gap-2 max-h-72 overflow-y-auto pr-0.5"
        >
          {contrastPairs.map((pair, idx) => (
            <div
              key={`${pair.mode}-${idx}`}
              className="p-3 bg-white dark:bg-[#202024] text-[11px] space-y-1.5 leading-relaxed"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E4E4E2] dark:border-[#2C2C33] pb-1">
                <span className="font-bold text-[#18181B] dark:text-white">
                  {pair.topic}
                </span>
                <span
                  dir="ltr"
                  className="text-[10px] font-mono text-[#52525B] dark:text-[#A1A1AA]"
                >
                  {pair.mode}
                </span>
              </div>
              <div className="text-[#F40009]">
                <span className="font-bold">مرفوض: </span>
                {pair.rejected_pattern}
              </div>
              <div className="text-[#18181B] dark:text-white">
                <span className="font-bold">معتمد: </span>
                {pair.approved_pattern}
              </div>
              <div className="text-[#52525B] dark:text-[#A1A1AA]">
                <span className="font-semibold">التعليل: </span>
                {pair.why}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
