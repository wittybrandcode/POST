import React from 'react';
import { Loader2, Pencil, ShieldAlert } from 'lucide-react';
import type { PartialRewriteAction } from '../types/editorial';
import { analyzeBlockConstitutionLint } from '../utils/inlineLinter';
import { parseMarkdownBlocksWithSpans } from '../utils/markdownParser';
import { isEditableBlockType } from '../utils/partialEdit';
import type {
  AdvisoryAuditFinding,
  DeterministicGuardFinding,
} from '../utils/policyGuardrails';
import { EditorialFigure } from './markdown-renderer/EditorialFigure';
import { InlineLintPopover } from './markdown-renderer/InlineLintPopover';
import { ParagraphActionsBar } from './markdown-renderer/ParagraphActionsBar';
import {
  renderHighlightedText,
  renderInlineNodes,
} from './markdown-renderer/inlineFormatters';
import type {
  ActiveLintPopoverItem,
  InlineLintRenderContext,
  PartialRewriteSegmentTarget,
} from './markdown-renderer/types';

export type { ActiveLintPopoverItem, PartialRewriteSegmentTarget };

interface MarkdownRendererProps {
  content: string;
  onOpenDocLink?: (docRef: string) => void;
  searchQuery?: string;
  onPartialRewrite?: (
    segment: PartialRewriteSegmentTarget,
    action: PartialRewriteAction,
    guidanceContext?: string,
  ) => void;
  rewritingSegmentStart?: number | null;
  lintFindings?: DeterministicGuardFinding[];
  lintAdvisories?: AdvisoryAuditFinding[];
  checkQuantitativeLint?: boolean;
  onInstantFixLint?: (
    matchedText: string,
    replacement: string,
    findingId: string,
  ) => void;
  interactionLocked?: boolean;
  globalJobLocked?: boolean;
}

export function MarkdownRenderer({
  content,
  onOpenDocLink,
  searchQuery,
  onPartialRewrite,
  rewritingSegmentStart,
  lintFindings = [],
  lintAdvisories = [],
  checkQuantitativeLint = false,
  onInstantFixLint,
  interactionLocked = false,
  globalJobLocked = false,
}: MarkdownRendererProps) {
  const blocksWithSpans = React.useMemo(
    () => parseMarkdownBlocksWithSpans(content),
    [content],
  );
  const [activeEditIdx, setActiveEditIdx] = React.useState<number | null>(null);
  const [activeLintItem, setActiveLintItem] =
    React.useState<ActiveLintPopoverItem | null>(null);

  React.useEffect(() => {
    setActiveEditIdx(null);
    setActiveLintItem(null);
  }, [content]);

  const wrapInteractiveBlock = (
    renderedNode: React.ReactNode,
    index: number,
    span: { start: number; end: number; raw: string },
    blockType: string,
    lintResult: ReturnType<typeof analyzeBlockConstitutionLint>,
  ) => {
    const canPartialEdit = Boolean(
      onPartialRewrite && isEditableBlockType(blockType as never),
    );
    const hasLintBadges = lintResult.blockBadges.length > 0;
    const isLintOpen = activeLintItem?.blockIndex === index;

    if (!canPartialEdit && !hasLintBadges && !isLintOpen) {
      return renderedNode;
    }

    const isOpen = canPartialEdit && activeEditIdx === index;
    const isRewritingThis =
      typeof rewritingSegmentStart === 'number' &&
      rewritingSegmentStart === span.start;
    const isAnyRewriting = typeof rewritingSegmentStart === 'number';
    const isRewriteLocked =
      isAnyRewriting || interactionLocked || globalJobLocked;
    const target: PartialRewriteSegmentTarget = {
      index,
      raw: span.raw,
      start: span.start,
      end: span.end,
    };

    return (
      <div
        key={`block-wrap-${index}`}
        data-testid={canPartialEdit ? 'editable-paragraph-block' : undefined}
        className={`group relative transition-colors ${
          isOpen || isRewritingThis || isLintOpen
            ? 'bg-[#EBEBEA] dark:bg-[#242429] px-2.5 py-2 my-1.5'
            : ''
        }`}
      >
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-1 sm:gap-1.5">
          <div className="flex-1 min-w-0 order-2 sm:order-1">
            {renderedNode}
          </div>
          <div className="flex flex-wrap items-center gap-1 shrink-0 order-1 sm:order-2 self-end sm:self-auto sm:mt-1">
            {lintResult.blockBadges.slice(0, 2).map((badge) => (
              <button
                key={`${index}-badge-${badge.id}-${badge.label}`}
                type="button"
                data-testid={`inline-lint-badge-${badge.id}`}
                onClick={() =>
                  setActiveLintItem(
                    isLintOpen &&
                      activeLintItem?.id === badge.id &&
                      activeLintItem?.label === badge.label
                      ? null
                      : {
                          blockIndex: index,
                          id: badge.id,
                          ref: badge.ref,
                          severity: badge.severity,
                          label: badge.label,
                          message: badge.message,
                          replacement: badge.replacement,
                        },
                  )
                }
                title={`[${badge.ref}] ${badge.message}`}
                className={`post-press inline-flex items-center gap-0.5 h-5 px-1.5 text-[9.5px] font-bold rounded-none border-0 transition-colors cursor-pointer whitespace-nowrap ${
                  badge.severity === 'error'
                    ? 'bg-[#991B1B] text-white hover:bg-[#7F1D1D]'
                    : badge.severity === 'warn'
                      ? 'bg-[#FFFBEB] dark:bg-[#261F12] text-[#B45309] dark:text-[#FBBF24] border border-[#FDE68A] dark:border-[#4F3E1A] hover:bg-[#B45309] hover:text-white'
                      : 'bg-[#EBEBEA] dark:bg-[#2E2E35] text-[#18181B] dark:text-white hover:bg-[#18181B] hover:text-white'
                }`}
              >
                <ShieldAlert className="w-2.5 h-2.5 shrink-0" />
                <span dir="ltr" className="font-mono">
                  [{badge.ref}]
                </span>
              </button>
            ))}

            {canPartialEdit && (
              <button
                type="button"
                data-testid="paragraph-edit-trigger"
                disabled={isRewriteLocked && !isRewritingThis}
                onClick={() => setActiveEditIdx(isOpen ? null : index)}
                aria-expanded={isOpen}
                aria-label="تعديل هذه الفقرة جزئياً"
                title={
                  interactionLocked || globalJobLocked
                    ? 'تعديل الفقرات بالذكاء الاصطناعي معلّق أثناء وجود عملية تحليل جارية'
                    : 'تعديل هذه الفقرة فقط (تعميق بالأرقام / تبسيط / بديل دبلوماسي)'
                }
                className={`post-press inline-flex items-center gap-0.5 h-5 px-1.5 text-[9.5px] font-bold rounded-none border-0 transition-all shrink-0 ${
                  isOpen || isRewritingThis
                    ? 'opacity-100 bg-[#18181B] dark:bg-white text-white dark:text-[#18181B]'
                    : 'opacity-80 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 bg-[#EBEBEA] dark:bg-[#2E2E35] text-[#18181B] dark:text-white hover:bg-[#18181B] dark:hover:bg-white hover:text-white dark:hover:text-[#18181B]'
                } disabled:opacity-40 disabled:cursor-not-allowed`}
              >
                {isRewritingThis ? (
                  <Loader2 className="w-2.5 h-2.5 animate-spin" />
                ) : (
                  <Pencil className="w-2.5 h-2.5" />
                )}
                <span className="hidden sm:inline">تعديل</span>
              </button>
            )}
          </div>
        </div>

        {isLintOpen && activeLintItem && (
          <InlineLintPopover
            item={activeLintItem}
            target={target}
            interactionLocked={interactionLocked}
            isRewriteLocked={isRewriteLocked}
            onClose={() => setActiveLintItem(null)}
            onInstantFixLint={onInstantFixLint}
            onPartialRewrite={onPartialRewrite}
            onOpenDocLink={onOpenDocLink}
          />
        )}

        {(isOpen || isRewritingThis) && canPartialEdit && onPartialRewrite && (
          <ParagraphActionsBar
            target={target}
            isRewritingThis={isRewritingThis}
            isRewriteLocked={isRewriteLocked}
            onPartialRewrite={onPartialRewrite}
            onClose={() => setActiveEditIdx(null)}
          />
        )}
      </div>
    );
  };

  const hasLintingEnabled =
    lintFindings.length > 0 || lintAdvisories.length > 0 || checkQuantitativeLint;

  return (
    <div className="editorial-prose max-w-none text-[#27272A] dark:text-[#E4E4E7] select-text">
      {blocksWithSpans.map(({ block, start, end, raw }, index) => {
        const key = `block-${index}`;
        const span = { start, end, raw };
        const blockLint = hasLintingEnabled
          ? analyzeBlockConstitutionLint({
              blockText: raw,
              blockType: block.type,
              findings: lintFindings,
              advisories: lintAdvisories,
              checkQuantitative: checkQuantitativeLint,
            })
          : { spans: [], blockBadges: [], hasError: false, hasWarn: false };
        const lintCtx: InlineLintRenderContext | undefined =
          blockLint.spans.length > 0
            ? {
                blockIndex: index,
                spans: blockLint.spans,
                onSelectLint: (item) =>
                  setActiveLintItem((prev) =>
                    prev &&
                    prev.blockIndex === item.blockIndex &&
                    prev.id === item.id &&
                    prev.label === item.label
                      ? null
                      : item,
                  ),
              }
            : undefined;

        switch (block.type) {
          case 'heading': {
            if (block.level === 1) {
              return (
                <h1
                  key={key}
                  className="font-sans text-xl sm:text-2xl font-extrabold text-[#18181B] dark:text-[#FFFFFF] leading-snug mt-1 mb-3.5 first:mt-0 text-balance"
                >
                  {renderInlineNodes(
                    block.children,
                    key,
                    onOpenDocLink,
                    searchQuery,
                  )}
                </h1>
              );
            }
            if (block.level === 2) {
              return (
                <h2
                  key={key}
                  className="font-sans text-lg sm:text-xl font-bold text-[#18181B] dark:text-[#FFFFFF] leading-snug mt-5 mb-2.5 pb-1.5 border-b border-[#E4E4E2] dark:border-[#2C2C33] first:mt-0 text-balance"
                >
                  {renderInlineNodes(
                    block.children,
                    key,
                    onOpenDocLink,
                    searchQuery,
                  )}
                </h2>
              );
            }
            if (block.level === 3) {
              return (
                <h3
                  key={key}
                  className="font-sans text-base font-bold text-[#18181B] dark:text-white mt-4 mb-2 first:mt-0"
                >
                  {renderInlineNodes(
                    block.children,
                    key,
                    onOpenDocLink,
                    searchQuery,
                  )}
                </h3>
              );
            }
            return (
              <h4
                key={key}
                className="font-sans text-[15px] font-bold text-[#18181B] dark:text-white mt-3 mb-1.5 first:mt-0"
              >
                {renderInlineNodes(
                  block.children,
                  key,
                  onOpenDocLink,
                  searchQuery,
                )}
              </h4>
            );
          }
          case 'image':
            return (
              <EditorialFigure
                key={key}
                src={block.src}
                alt={block.alt}
                caption={block.caption}
              />
            );
          case 'paragraph':
            return wrapInteractiveBlock(
              <p
                key={key}
                className="text-[15.5px] leading-[1.8] text-[#27272A] dark:text-[#E4E4E7] mb-3.5 last:mb-0"
              >
                {renderInlineNodes(
                  block.children,
                  key,
                  onOpenDocLink,
                  searchQuery,
                  lintCtx,
                )}
              </p>,
              index,
              span,
              'paragraph',
              blockLint,
            );
          case 'blockquote':
            return wrapInteractiveBlock(
              <blockquote
                key={key}
                className="my-4 py-2.5 px-3.5 bg-[#EBEBEA] dark:bg-[#202024] font-sans text-base font-medium text-[#18181B] dark:text-white leading-relaxed space-y-1.5"
              >
                {block.children.map((line, lineIdx) => (
                  <p key={`${key}-q-${lineIdx}`}>
                    {renderInlineNodes(
                      line,
                      `${key}-q-${lineIdx}`,
                      onOpenDocLink,
                      searchQuery,
                      lintCtx,
                    )}
                  </p>
                ))}
              </blockquote>,
              index,
              span,
              'blockquote',
              blockLint,
            );
          case 'ul':
            return wrapInteractiveBlock(
              <ul
                key={key}
                className="list-disc pr-5 my-3 space-y-1.5 text-[15.5px] leading-[1.8] text-[#27272A] dark:text-[#E4E4E7] marker:text-[#71717A] dark:marker:text-[#A1A1AA]"
              >
                {block.items.map((item, itemIdx) => (
                  <li key={`${key}-li-${itemIdx}`}>
                    {renderInlineNodes(
                      item,
                      `${key}-li-${itemIdx}`,
                      onOpenDocLink,
                      searchQuery,
                      lintCtx,
                    )}
                  </li>
                ))}
              </ul>,
              index,
              span,
              'ul',
              blockLint,
            );
          case 'ol':
            return wrapInteractiveBlock(
              <ol
                key={key}
                start={block.start}
                className="list-decimal pr-5 my-3 space-y-1.5 text-[15.5px] leading-[1.8] text-[#27272A] dark:text-[#E4E4E7] marker:font-bold marker:text-[#52525B] dark:marker:text-[#A1A1AA]"
              >
                {block.items.map((item, itemIdx) => (
                  <li key={`${key}-oli-${itemIdx}`}>
                    {renderInlineNodes(
                      item,
                      `${key}-oli-${itemIdx}`,
                      onOpenDocLink,
                      searchQuery,
                      lintCtx,
                    )}
                  </li>
                ))}
              </ol>,
              index,
              span,
              'ol',
              blockLint,
            );
          case 'table':
            return (
              <div
                key={key}
                className="my-4 overflow-x-auto bg-[#FFFFFF] dark:bg-[#202024] rounded-none"
              >
                <table className="w-full text-right border-collapse text-xs tabular-nums">
                  <thead className="bg-[#EBEBEA] dark:bg-[#27272C]">
                    <tr>
                      {block.headers.map((headerCells, hIdx) => (
                        <th
                          key={`${key}-th-${hIdx}`}
                          className="px-3 py-2 font-bold text-[#18181B] dark:text-[#FFFFFF] whitespace-nowrap"
                        >
                          {renderInlineNodes(
                            headerCells,
                            `${key}-th-${hIdx}`,
                            onOpenDocLink,
                            searchQuery,
                          )}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EBEBEA] dark:divide-[#2A2A32]">
                    {block.rows.map((row, rIdx) => (
                      <tr key={`${key}-tr-${rIdx}`}>
                        {row.map((cell, cIdx) => (
                          <td
                            key={`${key}-td-${rIdx}-${cIdx}`}
                            className="px-3 py-2 text-[#27272A] dark:text-[#E4E4E7] align-top leading-relaxed"
                          >
                            {renderInlineNodes(
                              cell,
                              `${key}-td-${rIdx}-${cIdx}`,
                              onOpenDocLink,
                              searchQuery,
                            )}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
          case 'code':
            return (
              <pre
                key={key}
                dir="ltr"
                className="my-3.5 p-3 bg-[#EBEBEA] dark:bg-[#202024] rounded-none overflow-x-auto text-xs font-mono text-[#18181B] dark:text-white leading-relaxed"
              >
                <code>
                  {renderHighlightedText(block.code, `${key}-pre`, searchQuery)}
                </code>
              </pre>
            );
          case 'hr':
            return (
              <hr
                key={key}
                className="my-5 border-t border-[#E4E4E2] dark:border-[#2C2C33]"
              />
            );
          default:
            return null;
        }
      })}
    </div>
  );
}
