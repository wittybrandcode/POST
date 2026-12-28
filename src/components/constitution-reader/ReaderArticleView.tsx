import React from 'react';
import { ArrowLeft, ArrowRight, ChevronDown, ChevronUp } from 'lucide-react';
import type { EditorialRuleFile } from '../../types/editorial';
import {
  extractMarkdownToc,
  extractRelatedRules,
  extractRuleMetadata,
  flattenInlineText,
  getCleanReaderTitle,
  getReaderDocCode,
  isDocMetadataParagraph,
  isLeadingDuplicateTitle,
  slugifyHeading,
  type ReaderFontSize,
} from '../../utils/constitutionReader';
import { parseMarkdownBlocksWithSpans } from '../../utils/markdownParser';
import { renderInlineNodes } from '../markdown-renderer/inlineFormatters';
import { ReaderStructuredJsonView } from './ReaderStructuredJsonView';
import { ReaderTocRail } from './ReaderTocRail';

interface ReaderArticleViewProps {
  rule: EditorialRuleFile;
  allRules: EditorialRuleFile[];
  prevRule: EditorialRuleFile | null;
  nextRule: EditorialRuleFile | null;
  fontSize: ReaderFontSize;
  onSelectRule: (rule: EditorialRuleFile) => void;
  onOpenDocRef: (ref: string) => void;
  scrollContainerRef: React.RefObject<HTMLDivElement | null>;
}

const FONT_SIZE_CLASS: Record<ReaderFontSize, string> = {
  sm: 'text-[14.5px]',
  md: 'text-[16px]',
  lg: 'text-[18px]',
};

export function ReaderArticleView({
  rule,
  allRules,
  prevRule,
  nextRule,
  fontSize,
  onSelectRule,
  onOpenDocRef,
  scrollContainerRef,
}: ReaderArticleViewProps) {
  const isJson = rule.filename.toLowerCase().endsWith('.json');
  const cleanTitle = getCleanReaderTitle(rule);
  const docCode = getReaderDocCode(rule);
  const meta = React.useMemo(() => extractRuleMetadata(rule), [rule]);
  const toc = React.useMemo(
    () => (isJson ? [] : extractMarkdownToc(rule.content, cleanTitle)),
    [cleanTitle, isJson, rule.content],
  );
  const related = React.useMemo(
    () => extractRelatedRules(rule, allRules, 6),
    [allRules, rule],
  );
  const blocks = React.useMemo(
    () => (isJson ? [] : parseMarkdownBlocksWithSpans(rule.content)),
    [isJson, rule.content],
  );

  const [mobileTocOpen, setMobileTocOpen] = React.useState(false);
  const [activeTocId, setActiveTocId] = React.useState<string | null>(
    toc[0]?.id ?? null,
  );

  React.useEffect(() => {
    setMobileTocOpen(false);
    setActiveTocId(toc[0]?.id ?? null);
  }, [rule.id, toc]);

  // Scroll-spy for left TOC rail
  React.useEffect(() => {
    const root = scrollContainerRef.current;
    if (!root || toc.length === 0) return;

    const handleScroll = () => {
      const rootTop = root.getBoundingClientRect().top;
      let current = toc[0]?.id ?? null;
      for (const item of toc) {
        const el = root.querySelector<HTMLElement>(`#${CSS.escape(item.id)}`);
        if (!el) continue;
        if (el.getBoundingClientRect().top - rootTop <= 130) {
          current = item.id;
        } else {
          break;
        }
      }
      setActiveTocId(current);
    };

    root.addEventListener('scroll', handleScroll, { passive: true });
    return () => root.removeEventListener('scroll', handleScroll);
  }, [scrollContainerRef, toc]);

  const jumpToHeading = (id: string) => {
    const root = scrollContainerRef.current;
    if (!root) return;
    const target = root.querySelector<HTMLElement>(`#${CSS.escape(id)}`);
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      setActiveTocId(id);
      setMobileTocOpen(false);
    }
  };

  const fontClass = FONT_SIZE_CLASS[fontSize];
  const hasTocRail = toc.length > 0;
  let hasRenderedContent = false;

  return (
    <div
      className={`w-full mx-auto px-5 sm:px-10 py-8 sm:py-12 ${
        hasTocRail
          ? 'max-w-[1060px] flex items-start gap-10'
          : isJson
            ? 'max-w-[960px]'
            : 'max-w-[820px]'
      }`}
    >
      <article
        className={`min-w-0 ${
          hasTocRail ? 'flex-1 max-w-[760px]' : 'w-full'
        }`}
        data-testid="reader-article-view"
      >
        <header className="pb-6 border-b border-[#EAEAE6] dark:border-[#26262C]">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-[#71717A] dark:text-[#9CA3AF]">
            <span>{rule.layerLabel}</span>
            {docCode && (
              <>
                <span aria-hidden="true">·</span>
                <span dir="ltr" className="font-mono tabular-nums">
                  {docCode}
                </span>
              </>
            )}
            {meta.version && (
              <>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">الإصدار {meta.version}</span>
              </>
            )}
            {meta.lastReviewed && (
              <>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">
                  مراجعة <span dir="ltr">{meta.lastReviewed}</span>
                </span>
              </>
            )}
            {!isJson && (
              <>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">قراءة {meta.readingMinutes} د</span>
              </>
            )}
          </div>

          <h1 className="mt-2.5 text-right text-[26px] sm:text-[32px] font-extrabold text-[#18181B] dark:text-white leading-[1.35]">
            {cleanTitle}
          </h1>

          {meta.purpose && (
            <p className="mt-3 text-right text-[15px] leading-[1.85] text-[#52525B] dark:text-[#B4B4BC]">
              {meta.purpose}
            </p>
          )}
        </header>

        {/* Inline collapsible TOC on smaller screens */}
        {toc.length > 0 && (
          <div className="xl:hidden mt-6 border border-[#EAEAE6] dark:border-[#26262C] bg-[#FAFAF9] dark:bg-[#1C1C21]">
            <button
              type="button"
              onClick={() => setMobileTocOpen((p) => !p)}
              aria-expanded={mobileTocOpen}
              className="w-full px-4 py-2.5 flex items-center justify-between text-[13px] font-bold text-[#18181B] dark:text-white bg-transparent border-0 cursor-pointer"
            >
              <span>محتويات الوثيقة ({toc.length})</span>
              {mobileTocOpen ? (
                <ChevronUp className="w-4 h-4 text-[#71717A]" aria-hidden="true" />
              ) : (
                <ChevronDown className="w-4 h-4 text-[#71717A]" aria-hidden="true" />
              )}
            </button>
            {mobileTocOpen && (
              <ul className="px-4 pb-3.5 pt-1 space-y-1.5 border-t border-[#EAEAE6] dark:border-[#26262C]">
                {toc.map((item) => (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => jumpToHeading(item.id)}
                      className={`w-full text-right bg-transparent border-0 p-0 text-[13px] leading-snug text-[#52525B] dark:text-[#B4B4BC] hover:text-[#F40009] dark:hover:text-[#FF6B6F] cursor-pointer ${
                        item.level === 3 ? 'pr-4 text-[12.5px]' : 'font-semibold'
                      }`}
                    >
                      {item.text}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {/* Body Content */}
        <div className={`mt-8 ${fontClass} leading-[1.95] text-[#27272A] dark:text-[#E4E4E7]`}>
          {isJson ? (
            <ReaderStructuredJsonView rule={rule} fontClass={fontClass} />
          ) : (
            <div className="space-y-4">
              {blocks.map(({ block }, idx) => {
                if (block.type === 'heading') {
                  const text = flattenInlineText(block.children).trim();
                  const anchorId = slugifyHeading(text, idx);
                  if (block.level === 1) {
                    if (idx <= 2) return null;
                    hasRenderedContent = true;
                    return (
                      <h2
                        key={idx}
                        id={anchorId}
                        className="scroll-mt-6 pt-6 pb-1.5 text-[1.45em] font-extrabold text-[#18181B] dark:text-white border-b border-[#EAEAE6] dark:border-[#26262C]"
                      >
                        {renderInlineNodes(block.children, `h1-${idx}`, onOpenDocRef)}
                      </h2>
                    );
                  }
                  if (block.level === 2) {
                    if (idx <= 2 && isLeadingDuplicateTitle(text, cleanTitle)) {
                      return null;
                    }
                    hasRenderedContent = true;
                    return (
                      <h2
                        key={idx}
                        id={anchorId}
                        className="scroll-mt-6 pt-6 pb-1.5 text-[1.32em] font-extrabold text-[#18181B] dark:text-white border-b border-[#EAEAE6] dark:border-[#26262C]"
                      >
                        {renderInlineNodes(block.children, `h2-${idx}`, onOpenDocRef)}
                      </h2>
                    );
                  }
                  if (block.level === 3) {
                    hasRenderedContent = true;
                    return (
                      <h3
                        key={idx}
                        id={anchorId}
                        className="scroll-mt-6 pt-4 text-[1.12em] font-bold text-[#18181B] dark:text-white"
                      >
                        {renderInlineNodes(block.children, `h3-${idx}`, onOpenDocRef)}
                      </h3>
                    );
                  }
                  hasRenderedContent = true;
                  return (
                    <h4
                      key={idx}
                      className="pt-2 text-[1em] font-bold text-[#3F3F46] dark:text-[#D4D4D8]"
                    >
                      {renderInlineNodes(block.children, `h4-${idx}`, onOpenDocRef)}
                    </h4>
                  );
                }

                if (block.type === 'paragraph') {
                  if (idx <= 5) {
                    const plain = flattenInlineText(block.children);
                    if (isDocMetadataParagraph(plain)) return null;
                  }
                  hasRenderedContent = true;
                  return (
                    <p key={idx} className="leading-[1.95]">
                      {renderInlineNodes(block.children, `p-${idx}`, onOpenDocRef)}
                    </p>
                  );
                }

                if (block.type === 'hr' && !hasRenderedContent) {
                  return null;
                }
                hasRenderedContent = true;

                if (block.type === 'ul') {
                  return (
                    <ul key={idx} className="list-disc pr-6 space-y-2">
                      {block.items.map((item, li) => (
                        <li key={li} className="leading-[1.9]">
                          {renderInlineNodes(item, `ul-${idx}-${li}`, onOpenDocRef)}
                        </li>
                      ))}
                    </ul>
                  );
                }

                if (block.type === 'ol') {
                  return (
                    <ol
                      key={idx}
                      start={block.start}
                      className="list-decimal pr-6 space-y-2"
                    >
                      {block.items.map((item, li) => (
                        <li key={li} className="leading-[1.9]">
                          {renderInlineNodes(item, `ol-${idx}-${li}`, onOpenDocRef)}
                        </li>
                      ))}
                    </ol>
                  );
                }

                if (block.type === 'blockquote') {
                  return (
                    <blockquote
                      key={idx}
                      className="my-5 px-5 py-3.5 bg-[#F8F8F6] dark:bg-[#1E1E24] border border-[#EAEAE6] dark:border-[#2C2C34] text-[#3F3F46] dark:text-[#D4D4D8] space-y-2"
                    >
                      {block.children.map((line, bi) => (
                        <p key={bi} className="leading-[1.85]">
                          {renderInlineNodes(line, `bq-${idx}-${bi}`, onOpenDocRef)}
                        </p>
                      ))}
                    </blockquote>
                  );
                }

                if (block.type === 'table') {
                  return (
                    <div key={idx} className="my-6 overflow-x-auto">
                      <table className="w-full text-right border-collapse text-[0.9em]">
                        <thead>
                          <tr className="border-b border-[#D4D4D2] dark:border-[#34343C] bg-[#FAFAF9] dark:bg-[#1D1D23]">
                            {block.headers.map((header, hi) => (
                              <th
                                key={hi}
                                className="py-2.5 px-3 font-bold text-[#18181B] dark:text-white align-top"
                              >
                                {renderInlineNodes(header, `th-${idx}-${hi}`, onOpenDocRef)}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#EAEAE6] dark:divide-[#26262C]">
                          {block.rows.map((row, ri) => (
                            <tr key={ri}>
                              {row.map((cell, ci) => (
                                <td
                                  key={ci}
                                  className="py-2.5 px-3 leading-[1.75] text-[#3F3F46] dark:text-[#D4D4D8] align-top"
                                >
                                  {renderInlineNodes(cell, `td-${idx}-${ri}-${ci}`, onOpenDocRef)}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  );
                }

                if (block.type === 'code') {
                  return (
                    <pre
                      key={idx}
                      dir="ltr"
                      className="my-5 p-4 bg-[#F6F6F5] dark:bg-[#1E1E24] border border-[#EAEAE6] dark:border-[#26262C] overflow-x-auto text-[0.82em] font-mono leading-relaxed text-[#18181B] dark:text-[#E4E4E7]"
                    >
                      <code>{block.code}</code>
                    </pre>
                  );
                }

                if (block.type === 'hr') {
                  return (
                    <hr
                      key={idx}
                      className="my-8 border-0 border-t border-[#EAEAE6] dark:border-[#26262C]"
                    />
                  );
                }

                return null;
              })}
            </div>
          )}
        </div>

        {/* Related cross-referenced docs */}
        {related.length > 0 && (
          <section className="mt-12 pt-6 border-t border-[#EAEAE6] dark:border-[#26262C]">
            <h2 className="text-[13px] font-bold text-[#71717A] dark:text-[#9CA3AF] mb-3">
              وثائق ذات صلة
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2">
              {related.map((rel) => {
                const code = getReaderDocCode(rel);
                return (
                  <button
                    key={rel.id}
                    type="button"
                    onClick={() => onSelectRule(rel)}
                    className="flex items-baseline gap-2 py-1 text-right bg-transparent border-0 cursor-pointer group"
                  >
                    {code && (
                      <span dir="ltr" className="text-[11px] font-mono text-[#A1A1AA] shrink-0">
                        {code}
                      </span>
                    )}
                    <span className="text-[13.5px] text-[#27272A] dark:text-[#E4E4E7] group-hover:text-[#F40009] dark:group-hover:text-[#FF6B6F] underline-offset-4 group-hover:underline truncate">
                      {getCleanReaderTitle(rel)}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {/* Previous / Next chapter navigation */}
        {(prevRule || nextRule) && (
          <nav
            aria-label="التنقل بين الوثائق"
            className="mt-10 pt-6 border-t border-[#EAEAE6] dark:border-[#26262C] flex flex-wrap items-center justify-between gap-4"
          >
            {prevRule ? (
              <button
                type="button"
                onClick={() => onSelectRule(prevRule)}
                className="flex items-center gap-2 text-right bg-transparent border-0 p-0 cursor-pointer group max-w-[46%]"
              >
                <ArrowRight
                  className="w-4 h-4 text-[#A1A1AA] group-hover:text-[#F40009] shrink-0"
                  aria-hidden="true"
                />
                <span className="min-w-0">
                  <span className="block text-[11px] text-[#9CA3AF]">السابقة</span>
                  <span className="block text-[13.5px] font-bold text-[#18181B] dark:text-white group-hover:text-[#F40009] dark:group-hover:text-[#FF6B6F] truncate">
                    {getCleanReaderTitle(prevRule)}
                  </span>
                </span>
              </button>
            ) : (
              <span />
            )}

            {nextRule ? (
              <button
                type="button"
                onClick={() => onSelectRule(nextRule)}
                className="flex items-center gap-2 text-left bg-transparent border-0 p-0 cursor-pointer group max-w-[46%] mr-auto"
              >
                <span className="min-w-0">
                  <span className="block text-[11px] text-[#9CA3AF]">التالية</span>
                  <span className="block text-[13.5px] font-bold text-[#18181B] dark:text-white group-hover:text-[#F40009] dark:group-hover:text-[#FF6B6F] truncate">
                    {getCleanReaderTitle(nextRule)}
                  </span>
                </span>
                <ArrowLeft
                  className="w-4 h-4 text-[#A1A1AA] group-hover:text-[#F40009] shrink-0"
                  aria-hidden="true"
                />
              </button>
            ) : (
              <span />
            )}
          </nav>
        )}
      </article>

      <ReaderTocRail
        items={toc}
        activeId={activeTocId}
        onJumpTo={jumpToHeading}
      />
    </div>
  );
}
