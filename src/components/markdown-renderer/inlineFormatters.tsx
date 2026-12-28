import React from 'react';
import { BookOpen } from 'lucide-react';
import type { InlineLintSpan } from '../../utils/inlineLinter';
import type { InlineNode } from '../../utils/markdownParser';
import { findHighlightRanges } from '../../utils/search';
import type { InlineLintRenderContext } from './types';

const DOC_CODE_PATTERN =
  /^(?:00|0\.0|[0-7]\.\d{1,2}|Gate-0|(?:[0-7]\.\d{1,2}|00)_[A-Za-z0-9_.-]+\.(?:md|json)|(?:0[0-7]_[A-Za-z_]+\/)?(?:00|[0-7]\.\d{1,2})_[A-Za-z0-9_.-]+\.(?:md|json))$/i;

const INLINE_DOC_REF_RE =
  /(\((?:(?:وثيقة|الوثيقة|قاعدة|القاعدة|بروتوكول|سياسة|دليل|قالب|مصفوفة|مرجع(?:\s+تدقيق)?)\s+)?(?:00|0\.0|[0-7]\.\d{1,2})\)|\[(?:00|0\.0|[0-7]\.\d{1,2})\])/g;

export function extractCleanDocCode(ref: string): string {
  const m = ref.match(/(00|0\.0|[0-7]\.\d{1,2})/);
  return m ? m[1] : '2.3A';
}

export function renderHighlightedText(
  text: string,
  keyPrefix: string,
  searchQuery?: string,
): React.ReactNode {
  if (!searchQuery?.trim() || !text) {
    return text;
  }

  const ranges = findHighlightRanges(text, searchQuery);
  if (ranges.length === 0) {
    return text;
  }

  const parts: React.ReactNode[] = [];
  let cursor = 0;

  ranges.forEach((range, idx) => {
    if (range.start > cursor) {
      parts.push(text.slice(cursor, range.start));
    }
    parts.push(
      <mark
        key={`${keyPrefix}-hl-${idx}`}
        data-search-match="true"
        className="bg-[#FEF3C7] dark:bg-[#4A3B12] text-[#18181B] dark:text-white px-0.5 rounded-none"
      >
        {text.slice(range.start, range.end)}
      </mark>,
    );
    cursor = range.end;
  });

  if (cursor < text.length) {
    parts.push(text.slice(cursor));
  }

  return parts;
}

function renderWithLintSpans(
  text: string,
  keyPrefix: string,
  searchQuery?: string,
  lintCtx?: InlineLintRenderContext,
): React.ReactNode {
  if (!lintCtx || lintCtx.spans.length === 0 || !text) {
    return renderHighlightedText(text, keyPrefix, searchQuery);
  }

  const uniqueMatchers = new Map<string, InlineLintSpan>();
  for (const s of lintCtx.spans) {
    const k = s.matchedText.toLowerCase();
    if (!uniqueMatchers.has(k)) {
      uniqueMatchers.set(k, s);
    }
  }

  const found: Array<{ start: number; end: number; span: InlineLintSpan }> = [];
  const lower = text.toLowerCase();
  for (const [needleLower, span] of uniqueMatchers.entries()) {
    let idx = lower.indexOf(needleLower);
    while (idx !== -1) {
      found.push({ start: idx, end: idx + needleLower.length, span });
      idx = lower.indexOf(needleLower, idx + needleLower.length);
    }
  }

  if (found.length === 0) {
    return renderHighlightedText(text, keyPrefix, searchQuery);
  }

  found.sort(
    (a, b) => a.start - b.start || b.end - b.start - (a.end - a.start),
  );
  const nonOverlapping: typeof found = [];
  for (const item of found) {
    if (
      !nonOverlapping.some((ex) => item.start < ex.end && item.end > ex.start)
    ) {
      nonOverlapping.push(item);
    }
  }

  const out: React.ReactNode[] = [];
  let cursor = 0;
  nonOverlapping.forEach((entry, idx) => {
    if (entry.start > cursor) {
      out.push(
        <React.Fragment key={`${keyPrefix}-pre-${idx}`}>
          {renderHighlightedText(
            text.slice(cursor, entry.start),
            `${keyPrefix}-pre-${idx}`,
            searchQuery,
          )}
        </React.Fragment>,
      );
    }
    const rawSlice = text.slice(entry.start, entry.end);
    const sevClass =
      entry.span.severity === 'error'
        ? 'bg-[#FEF2F2] dark:bg-[#261618] text-[#991B1B] dark:text-[#FCA5A5] underline decoration-dashed decoration-2 decoration-[#DC2626] dark:decoration-[#F87171] underline-offset-4 hover:bg-[#991B1B] hover:text-white'
        : entry.span.severity === 'warn'
          ? 'bg-[#FFFBEB] dark:bg-[#261F12] text-[#92400E] dark:text-[#FCD34D] underline decoration-dashed decoration-2 decoration-[#D97706] dark:decoration-[#FBBF24] underline-offset-4 hover:bg-[#B45309] hover:text-white'
          : 'bg-[#EBEBEA]/60 dark:bg-[#27272C] text-[#18181B] dark:text-white underline decoration-dotted decoration-1 decoration-[#52525B] underline-offset-4 hover:bg-[#18181B] hover:text-white';
    out.push(
      <button
        key={`${keyPrefix}-lint-${idx}`}
        type="button"
        data-testid={`inline-lint-token-${entry.span.id}`}
        onClick={() =>
          lintCtx.onSelectLint({
            blockIndex: lintCtx.blockIndex,
            id: entry.span.id,
            ref: entry.span.ref,
            severity: entry.span.severity,
            label: rawSlice,
            message: entry.span.message,
            replacement: entry.span.replacement,
            guidance: entry.span.guidance,
          })
        }
        title={`[${entry.span.ref}] ${entry.span.message}`}
        className={`inline border-0 rounded-none px-0.5 mx-0.5 font-inherit transition-colors cursor-pointer ${sevClass}`}
      >
        {renderHighlightedText(
          rawSlice,
          `${keyPrefix}-lint-hl-${idx}`,
          searchQuery,
        )}
      </button>,
    );
    cursor = entry.end;
  });

  if (cursor < text.length) {
    out.push(
      <React.Fragment key={`${keyPrefix}-post`}>
        {renderHighlightedText(
          text.slice(cursor),
          `${keyPrefix}-post`,
          searchQuery,
        )}
      </React.Fragment>,
    );
  }
  return out;
}

function renderTextWithAuditRefs(
  text: string,
  keyPrefix: string,
  onOpenDocLink?: (docRef: string) => void,
  searchQuery?: string,
  lintCtx?: InlineLintRenderContext,
): React.ReactNode {
  if (!onOpenDocLink) {
    return renderWithLintSpans(text, keyPrefix, searchQuery, lintCtx);
  }

  const parts: React.ReactNode[] = [];
  let lastIndex = 0;
  INLINE_DOC_REF_RE.lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = INLINE_DOC_REF_RE.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(
        <React.Fragment key={`${keyPrefix}-txt-${lastIndex}`}>
          {renderWithLintSpans(
            text.slice(lastIndex, match.index),
            `${keyPrefix}-txt-${lastIndex}`,
            searchQuery,
            lintCtx,
          )}
        </React.Fragment>,
      );
    }
    const token = match[0];
    const codeMatch = token.match(/(00|0\.0|[0-7]\.\d{1,2})/);
    if (codeMatch) {
      const code = codeMatch[1];
      parts.push(
        <button
          key={`${keyPrefix}-ref-${match.index}`}
          type="button"
          onClick={() => onOpenDocLink(`editorial-doc://${code}`)}
          title={`فتح الوثيقة ${code} من الدستور التحريري`}
          className="post-press inline-flex items-center gap-0.5 mx-0.5 px-1 py-0 text-[0.82em] font-semibold text-[#18181B] dark:text-[#E4E4E7] bg-[#EBEBEA] dark:bg-[#27272C] hover:bg-[#18181B] hover:text-white dark:hover:bg-white dark:hover:text-[#18181B] border-0 rounded-none transition-colors cursor-pointer"
        >
          <BookOpen className="w-2.5 h-2.5 shrink-0" />
          <span>
            {renderHighlightedText(
              token,
              `${keyPrefix}-tok-${match.index}`,
              searchQuery,
            )}
          </span>
        </button>,
      );
    } else {
      parts.push(
        renderHighlightedText(
          token,
          `${keyPrefix}-tok-${match.index}`,
          searchQuery,
        ),
      );
    }
    lastIndex = match.index + token.length;
  }

  if (lastIndex === 0) {
    return renderWithLintSpans(text, keyPrefix, searchQuery, lintCtx);
  }
  if (lastIndex < text.length) {
    parts.push(
      <React.Fragment key={`${keyPrefix}-tail`}>
        {renderWithLintSpans(
          text.slice(lastIndex),
          `${keyPrefix}-tail`,
          searchQuery,
          lintCtx,
        )}
      </React.Fragment>,
    );
  }
  return parts;
}

export function renderInlineNodes(
  nodes: InlineNode[],
  keyPrefix: string,
  onOpenDocLink?: (docRef: string) => void,
  searchQuery?: string,
  lintCtx?: InlineLintRenderContext,
): React.ReactNode[] {
  return nodes.map((node, idx) => {
    const key = `${keyPrefix}-${idx}`;
    switch (node.type) {
      case 'text':
        return (
          <React.Fragment key={key}>
            {renderTextWithAuditRefs(
              node.text,
              key,
              onOpenDocLink,
              searchQuery,
              lintCtx,
            )}
          </React.Fragment>
        );
      case 'bold':
        return (
          <strong
            key={key}
            className="font-bold text-[#18181B] dark:text-[#FFFFFF]"
          >
            {renderInlineNodes(
              node.children,
              key,
              onOpenDocLink,
              searchQuery,
              lintCtx,
            )}
          </strong>
        );
      case 'italic':
        return (
          <em key={key} className="italic text-[#3F3F46] dark:text-[#D4D4D8]">
            {renderInlineNodes(
              node.children,
              key,
              onOpenDocLink,
              searchQuery,
              lintCtx,
            )}
          </em>
        );
      case 'code':
        if (onOpenDocLink && DOC_CODE_PATTERN.test(node.text.trim())) {
          return (
            <button
              key={key}
              type="button"
              dir="ltr"
              onClick={() =>
                onOpenDocLink(`editorial-doc://${node.text.trim()}`)
              }
              title={`فتح الوثيقة ${node.text.trim()} من الدستور التحريري`}
              className="post-press inline-flex items-center gap-1 px-1 py-0 mx-0.5 text-[0.82em] font-mono bg-[#EBEBEA] dark:bg-[#27272C] hover:bg-[#18181B] dark:hover:bg-white text-[#18181B] dark:text-[#E4E4E7] hover:text-white dark:hover:text-[#18181B] rounded-none border-0 transition-colors cursor-pointer"
            >
              {renderHighlightedText(node.text, key, searchQuery)}
            </button>
          );
        }
        return (
          <code
            key={key}
            dir="ltr"
            className="inline-block px-1 py-0 mx-0.5 text-[0.85em] font-mono bg-[#EBEBEA] dark:bg-[#27272C] text-[#18181B] dark:text-[#E4E4E7] rounded-none"
          >
            {renderHighlightedText(node.text, key, searchQuery)}
          </code>
        );
      case 'link':
        if (node.href.startsWith('editorial-doc://') && onOpenDocLink) {
          return (
            <button
              key={key}
              type="button"
              onClick={() => onOpenDocLink(node.href)}
              title="فتح الوثيقة المرجعية في نافذة مستقلة"
              className="post-press inline-flex items-center gap-1 mx-0.5 px-1 py-0 text-[0.85em] bg-[#EBEBEA] dark:bg-[#27272C] hover:bg-[#18181B] dark:hover:bg-white text-[#18181B] dark:text-[#E4E4E7] hover:text-white dark:hover:text-[#18181B] font-semibold border-0 rounded-none transition-colors cursor-pointer"
            >
              <BookOpen className="w-2.5 h-2.5 inline shrink-0" />
              <span>{renderHighlightedText(node.text, key, searchQuery)}</span>
            </button>
          );
        }
        return (
          <a
            key={key}
            href={node.href}
            target="_blank"
            rel="noopener noreferrer"
            className="text-[#18181B] dark:text-white underline decoration-[#F40009]/60 underline-offset-4 hover:text-[#F40009] dark:hover:text-[#FCA5A5] hover:decoration-[#F40009] transition-colors"
          >
            {renderHighlightedText(node.text, key, searchQuery)}
          </a>
        );
      default:
        return null;
    }
  });
}
