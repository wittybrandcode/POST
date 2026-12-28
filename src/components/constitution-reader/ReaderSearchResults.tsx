import { ArrowLeft, SearchX } from 'lucide-react';
import type { EditorialRuleFile } from '../../types/editorial';
import type { ReaderSearchHit } from '../../utils/constitutionReader';

interface ReaderSearchResultsProps {
  query: string;
  hits: ReaderSearchHit[];
  onSelectRule: (rule: EditorialRuleFile) => void;
  onClearSearch: () => void;
}

export function ReaderSearchResults({
  query,
  hits,
  onSelectRule,
  onClearSearch,
}: ReaderSearchResultsProps) {
  return (
    <section
      className="w-full max-w-[780px] mx-auto px-5 sm:px-10 py-10"
      data-testid="reader-search-results"
    >
      <div className="flex items-baseline justify-between gap-4 pb-4 border-b border-[#EAEAE6] dark:border-[#26262C]">
        <h1 className="text-[20px] font-extrabold text-[#18181B] dark:text-white">
          نتائج البحث عن «{query}»
        </h1>
        <span className="text-[12px] text-[#71717A] dark:text-[#9CA3AF] tabular-nums shrink-0">
          {hits.length} نتيجة
        </span>
      </div>

      {hits.length === 0 ? (
        <div className="py-16 text-center space-y-3">
          <SearchX
            className="w-8 h-8 text-[#A1A1AA] mx-auto"
            strokeWidth={1.5}
            aria-hidden="true"
          />
          <p className="text-[14px] text-[#52525B] dark:text-[#A1A1AA]">
            لا توجد مطابقة في وثائق الدستور أو المعاجم لهذه العبارة.
          </p>
          <button
            type="button"
            onClick={onClearSearch}
            className="mt-2 px-4 py-1.5 text-[12.5px] font-semibold bg-[#F0F0EE] dark:bg-[#24242A] text-[#18181B] dark:text-white hover:bg-[#E4E4E2] dark:hover:bg-[#313138] border-0 rounded-none cursor-pointer"
          >
            العودة إلى الفهرس
          </button>
        </div>
      ) : (
        <ul className="divide-y divide-[#EAEAE6] dark:divide-[#26262C]">
          {hits.map((hit) => (
            <li key={hit.rule.id} className="py-5">
              <button
                type="button"
                onClick={() => onSelectRule(hit.rule)}
                className="w-full text-right bg-transparent border-0 p-0 cursor-pointer group"
              >
                <div className="flex items-center gap-2 text-[11.5px] text-[#71717A] dark:text-[#9CA3AF]">
                  <span>{hit.rule.layerLabel}</span>
                  {hit.docCode && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span dir="ltr" className="font-mono tabular-nums">
                        {hit.docCode}
                      </span>
                    </>
                  )}
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">{hit.matchCount} مطابقة</span>
                </div>

                <div className="mt-1 flex items-center justify-between gap-3">
                  <h2 className="text-[16.5px] font-bold text-[#18181B] dark:text-white group-hover:text-[#F40009] dark:group-hover:text-[#FF6B6F] transition-colors">
                    {hit.cleanTitle}
                  </h2>
                  <ArrowLeft
                    className="w-4 h-4 text-[#D4D4D8] dark:text-[#3F3F46] group-hover:text-[#F40009] dark:group-hover:text-[#FF6B6F] shrink-0"
                    aria-hidden="true"
                  />
                </div>

                {hit.snippet && (
                  <p className="mt-2 text-[13.5px] leading-[1.8] text-[#52525B] dark:text-[#B4B4BC]">
                    {hit.snippet.before}
                    <mark className="bg-[#FEF3C7] dark:bg-[#4A3B12] text-[#18181B] dark:text-white px-0.5 font-semibold">
                      {hit.snippet.match}
                    </mark>
                    {hit.snippet.after}
                  </p>
                )}
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
