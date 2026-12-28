import { ArrowLeft } from 'lucide-react';
import type { EditorialRuleFile } from '../../types/editorial';
import {
  getCleanReaderTitle,
  getReaderDocCode,
  type ReaderLayerGroup,
} from '../../utils/constitutionReader';

interface ReaderHomeViewProps {
  groups: ReaderLayerGroup[];
  summary: {
    totalDocs: number;
    domainCount: number;
    trilingualCount: number;
    guardCount: number;
    contrastCount: number;
  };
  onSelectRule: (rule: EditorialRuleFile) => void;
}

export function ReaderHomeView({
  groups,
  summary,
  onSelectRule,
}: ReaderHomeViewProps) {
  return (
    <article
      className="w-full max-w-[820px] mx-auto px-5 sm:px-10 py-10 sm:py-14"
      data-testid="reader-home-view"
    >
      <header className="pb-8 border-b border-[#EAEAE6] dark:border-[#26262C]">
        <p className="text-[12px] font-semibold text-[#F40009] dark:text-[#FF6B6F] mb-2">
          المرجع التحريري الموحّد
        </p>
        <h1 className="text-[30px] sm:text-[38px] font-extrabold text-[#18181B] dark:text-white tracking-tight leading-[1.2] text-balance">
          دستور التحرير
        </h1>
        <p className="mt-3 max-w-[60ch] text-[15.5px] sm:text-[16.5px] leading-[1.85] text-[#52525B] dark:text-[#B4B4BC]">
          موسوعة هادئة لقراءة قواعد العمل الصحفي، السياسات القانونية، المعاجم
          القطاعية، وبروتوكولات التحليل بتمعّن ودون أي أدوات إدارية أو ازدحام.
        </p>

        <div className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-2 text-[12.5px] text-[#71717A] dark:text-[#9CA3AF] tabular-nums">
          <span>
            <strong className="text-[#18181B] dark:text-white font-bold">
              {summary.totalDocs}
            </strong>{' '}
            وثيقة مرجعية
          </span>
          <span aria-hidden="true">·</span>
          <span>
            <strong className="text-[#18181B] dark:text-white font-bold">
              {summary.domainCount}
            </strong>{' '}
            معجماً قطاعياً
          </span>
          <span aria-hidden="true">·</span>
          <span>
            <strong className="text-[#18181B] dark:text-white font-bold">
              {summary.trilingualCount}
            </strong>{' '}
            مصطلحاً ثلاثي اللغة
          </span>
          <span aria-hidden="true">·</span>
          <span>
            <strong className="text-[#18181B] dark:text-white font-bold">
              {summary.guardCount}
            </strong>{' '}
            قاعدة لغوية
          </span>
        </div>
      </header>

      <div className="mt-10 grid grid-cols-1 md:grid-cols-2 gap-x-10 gap-y-10">
        {groups.map((group) => (
          <section key={group.id} className="space-y-3">
            <div className="pb-2 border-b border-[#EAEAE6] dark:border-[#26262C]">
              <h2 className="text-[16px] font-extrabold text-[#18181B] dark:text-white">
                {group.label}
              </h2>
              {group.description && (
                <p className="mt-1 text-[12.5px] leading-relaxed text-[#71717A] dark:text-[#9CA3AF]">
                  {group.description}
                </p>
              )}
            </div>

            <ul className="space-y-1">
              {group.docs.slice(0, 6).map((rule) => {
                const code = getReaderDocCode(rule);
                return (
                  <li key={rule.id}>
                    <button
                      type="button"
                      onClick={() => onSelectRule(rule)}
                      className="w-full py-1.5 flex items-baseline justify-between gap-3 text-right bg-transparent border-0 cursor-pointer group"
                    >
                      <span className="flex items-baseline gap-2 min-w-0">
                        {code && (
                          <span
                            dir="ltr"
                            className="text-[11px] font-mono tabular-nums text-[#A1A1AA] dark:text-[#71717A] shrink-0"
                          >
                            {code}
                          </span>
                        )}
                        <span className="text-[13.5px] text-[#27272A] dark:text-[#E4E4E7] group-hover:text-[#F40009] dark:group-hover:text-[#FF6B6F] transition-colors truncate">
                          {getCleanReaderTitle(rule)}
                        </span>
                      </span>
                      <ArrowLeft
                        className="w-3.5 h-3.5 text-[#D4D4D8] dark:text-[#3F3F46] group-hover:text-[#F40009] dark:group-hover:text-[#FF6B6F] transition-colors shrink-0 self-center"
                        aria-hidden="true"
                      />
                    </button>
                  </li>
                );
              })}
              {group.docs.length > 6 && (
                <li className="pt-1">
                  <button
                    type="button"
                    onClick={() => onSelectRule(group.docs[6])}
                    className="text-[12px] font-semibold text-[#71717A] dark:text-[#9CA3AF] hover:text-[#18181B] dark:hover:text-white bg-transparent border-0 p-0 cursor-pointer"
                  >
                    + {group.docs.length - 6} وثائق أخرى في الفهرس الجانبي
                  </button>
                </li>
              )}
            </ul>
          </section>
        ))}
      </div>
    </article>
  );
}
