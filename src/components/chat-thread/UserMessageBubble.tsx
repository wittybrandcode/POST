import React from 'react';
import { Paperclip } from 'lucide-react';
import type {
  ChatMessage,
  EditorialAngle,
  EditorialMode,
} from '../../types/editorial';
import { getAngleLabelAr, getModeLabelAr } from '../../utils/editorialRules';
import { findHighlightRanges } from '../../utils/search';

function renderPlainSearchHighlights(
  text: string,
  keyPrefix: string,
  searchQuery?: string,
): React.ReactNode {
  if (!searchQuery?.trim() || !text) {
    return text;
  }
  const ranges = findHighlightRanges(text, searchQuery);
  if (ranges.length === 0) return text;
  const parts: React.ReactNode[] = [];
  let cursor = 0;
  ranges.forEach((range, idx) => {
    if (range.start > cursor) {
      parts.push(text.slice(cursor, range.start));
    }
    parts.push(
      <mark
        key={`${keyPrefix}-u-hl-${idx}`}
        data-search-match="true"
        className="bg-[#F40009]/25 text-[#18181B] dark:text-white px-0.5 rounded-none"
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

interface UserMessageBubbleProps {
  message: ChatMessage;
  normalizedMode: EditorialMode;
  searchQuery?: string;
}

export function UserMessageBubble({
  message,
  normalizedMode,
  searchQuery,
}: UserMessageBubbleProps) {
  return (
    <div className="flex justify-start">
      <div className="w-full max-w-xl bg-[#FFFFFF] dark:bg-[#202024] rounded-none px-3.5 py-2">
        <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[#52525B] dark:text-[#A1A1AA] pb-1 mb-1">
          <span className="font-bold text-[#F40009]">طلب التحرير</span>
          {message.mode && (
            <>
              <span aria-hidden="true">·</span>
              <span>{getModeLabelAr(normalizedMode)}</span>
            </>
          )}
          {message.angle && message.angle !== 'auto' && (
            <>
              <span aria-hidden="true">·</span>
              <span>
                {getAngleLabelAr(
                  message.angle as EditorialAngle,
                  message.customAngle,
                )}
              </span>
            </>
          )}
        </div>
        <div className="text-[13px] leading-[1.65] text-[#18181B] dark:text-white whitespace-pre-wrap">
          {renderPlainSearchHighlights(message.text, message.id, searchQuery)}
        </div>
        {message.attachments && message.attachments.length > 0 && (
          <div
            data-testid="message-attachments-list"
            className="mt-2 pt-1.5 flex flex-wrap items-center gap-1"
          >
            {message.attachments.map((doc) => (
              <span
                key={doc.id}
                className="inline-flex items-center gap-1 px-2 py-0.5 bg-[#EBEBEA] dark:bg-[#27272C] text-[10px] font-semibold text-[#18181B] dark:text-white rounded-none"
              >
                <Paperclip className="w-2.5 h-2.5 text-[#F40009] shrink-0" />
                <span className="px-1 py-0 bg-[#FFFFFF] dark:bg-[#18181B] text-[9px] font-bold uppercase tracking-wider text-[#52525B] dark:text-[#A1A1AA]">
                  {doc.kind === 'pdf'
                    ? 'PDF'
                    : doc.kind === 'docx'
                      ? 'DOCX'
                      : 'نص'}
                </span>
                <span className="max-w-[180px] truncate">{doc.name}</span>
                <span className="text-[9.5px] text-[#52525B] dark:text-[#A1A1AA] tabular-nums">
                  {doc.pageCount
                    ? `${doc.pageCount} ص`
                    : `${doc.charCount.toLocaleString('en-US')} حرف`}
                  {doc.truncated ? ' (مقتطع)' : ''}
                </span>
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
