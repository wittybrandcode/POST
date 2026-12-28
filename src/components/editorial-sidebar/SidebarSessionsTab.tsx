import React from 'react';
import {
  Loader2,
  Lock,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type { ActiveSessionJob } from '../../utils/sessionJob';
import type { ChatSession } from '../../types/editorial';
import {
  formatRelativeTimeAr,
  getModeLabelAr,
} from '../../utils/editorialRules';
import {
  searchEditorialSessions,
  type HighlightRange,
} from '../../utils/search';

function renderTitleWithHighlights(
  title: string,
  ranges: HighlightRange[],
): React.ReactNode {
  if (ranges.length === 0) return title;
  const parts: React.ReactNode[] = [];
  let cursor = 0;
  ranges.forEach((range, idx) => {
    if (range.start > cursor) {
      parts.push(title.slice(cursor, range.start));
    }
    parts.push(
      <mark
        key={`title-hl-${idx}`}
        className="bg-[#FDE68A] dark:bg-[#4D3D1C] text-[#18181B] dark:text-white px-0.5 rounded-none"
      >
        {title.slice(range.start, range.end)}
      </mark>,
    );
    cursor = range.end;
  });
  if (cursor < title.length) {
    parts.push(title.slice(cursor));
  }
  return parts;
}

interface SidebarSessionsTabProps {
  sessions: ChatSession[];
  activeSessionId: string | null;
  activeJob: ActiveSessionJob | null;
  unreadCompletedSessionIds: string[];
  onNewSession: () => void;
  onSelectSession: (id: string, bodySearchQuery?: string) => void;
  onDeleteSession: (id: string) => void;
  onCloseMobile: () => void;
}

export function SidebarSessionsTab({
  sessions,
  activeSessionId,
  activeJob,
  unreadCompletedSessionIds,
  onNewSession,
  onSelectSession,
  onDeleteSession,
  onCloseMobile,
}: SidebarSessionsTabProps) {
  const [sessionQuery, setSessionQuery] = React.useState('');
  const trimmedQuery = sessionQuery.trim();
  const isSearching = trimmedQuery.length > 0;

  const searchResults = React.useMemo(
    () => searchEditorialSessions(sessions, sessionQuery),
    [sessions, sessionQuery],
  );

  return (
    <>
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          disabled={Boolean(activeJob)}
          data-testid="sidebar-new-session-btn"
          aria-label={
            activeJob
              ? 'جلسة جديدة (عملية جارية)'
              : 'بدء جلسة تحريرية جديدة'
          }
          title={
            activeJob
              ? `لا يمكن إنشاء جلسة جديدة أثناء معالجة «${activeJob.sessionTitle}»`
              : 'بدء جلسة تحريرية جديدة'
          }
          onClick={() => {
            onNewSession();
            onCloseMobile();
          }}
          className="post-btn-pop post-press w-10 h-10 shrink-0 inline-flex items-center justify-center text-white bg-[#F40009] hover:bg-[#D60008] disabled:bg-[#A1A1AA] dark:disabled:bg-[#313138] disabled:text-white/80 disabled:cursor-not-allowed border-0 rounded-none transition-colors"
        >
          {activeJob ? (
            <Lock className="w-4 h-4 shrink-0" aria-hidden="true" />
          ) : (
            <Plus
              className="w-5 h-5 shrink-0"
              strokeWidth={2.75}
              aria-hidden="true"
            />
          )}
        </button>

        {sessions.length > 0 ? (
          <div className="relative flex-1 min-w-0 flex items-center bg-[#FFFFFF] dark:bg-[#18181B] rounded-none transition-colors">
            <Search
              aria-hidden="true"
              className="w-3.5 h-3.5 text-[#71717A] dark:text-[#A1A1AA] mr-2 shrink-0"
            />
            <input
              type="text"
              value={sessionQuery}
              onChange={(e) => setSessionQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape' && sessionQuery) {
                  e.stopPropagation();
                  setSessionQuery('');
                }
              }}
              aria-label="ابحث في الجلسات والمقالات"
              data-testid="sidebar-sessions-search-input"
              placeholder="ابحث في الجلسات…"
              className={`w-full h-10 pr-2 text-[12px] bg-transparent text-[#18181B] dark:text-white placeholder-[#71717A] dark:placeholder-[#71717A] focus:outline-none rounded-none ${
                sessionQuery ? 'pl-7' : 'pl-2'
              }`}
            />
            {sessionQuery && (
              <button
                type="button"
                onClick={() => setSessionQuery('')}
                aria-label="مسح بحث الجلسات"
                className="absolute left-1.5 inline-flex items-center justify-center w-6 h-6 bg-transparent hover:bg-[#E4E4E2] dark:hover:bg-[#2E2E35] text-[#52525B] dark:text-[#A1A1AA] hover:text-[#18181B] dark:hover:text-white border-0 rounded-none"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        ) : (
          <span className="text-[12px] font-bold text-[#18181B] dark:text-white truncate">
            {activeJob ? 'عملية تحليل جارية…' : 'بدء جلسة جديدة'}
          </span>
        )}
      </div>

      <div className="px-0.5 pt-1 flex items-center justify-between gap-2 text-[11px] font-bold text-[#52525B] dark:text-[#A1A1AA]">
        <span>الجلسات المحفوظة</span>
        {isSearching && (
          <span className="font-mono text-[#18181B] dark:text-white tabular-nums">
            {searchResults.length}
          </span>
        )}
      </div>

      {sessions.length === 0 ? (
        <p className="px-0.5 py-2 text-[12px] text-[#52525B] dark:text-[#A1A1AA] leading-relaxed">
          لا توجد جلسات محفوظة بعد. ابدأ بكتابة مقال تحليلي، مقابلة، أو تفكيك سردية.
        </p>
      ) : searchResults.length === 0 ? (
        <p
          data-testid="sidebar-search-empty"
          className="px-0.5 py-2 text-[12px] text-[#52525B] dark:text-[#A1A1AA] leading-relaxed"
        >
          لا توجد جلسات أو مقالات مطابقة لـ «{trimmedQuery}».
        </p>
      ) : (
        <ul className="space-y-1" data-testid="sidebar-sessions-list">
          {searchResults.map(
            ({ session, titleRanges, bodyMatchCount, snippet }) => {
              const isActive = session.id === activeSessionId;
              const isBusyThisSession = activeJob?.sessionId === session.id;
              const hasUnreadCompletion =
                !isBusyThisSession &&
                unreadCompletedSessionIds.includes(session.id);
              return (
                <li
                  key={session.id}
                  data-testid={`sidebar-session-item-${session.id}`}
                  className="group relative"
                >
                  <button
                    type="button"
                    onClick={() => {
                      onSelectSession(
                        session.id,
                        isSearching && bodyMatchCount > 0
                          ? trimmedQuery
                          : undefined,
                      );
                      onCloseMobile();
                    }}
                    className={`post-press w-full text-right pl-7 pr-3 py-2.5 rounded-none border-0 ${
                      isActive
                        ? 'bg-[#FFFFFF] dark:bg-[#2E2E35] text-[#18181B] dark:text-white'
                        : isBusyThisSession
                          ? 'bg-[#FFFBEB] dark:bg-[#261F12] text-[#18181B] dark:text-white'
                          : 'bg-transparent hover:bg-[#E0E0DD] dark:hover:bg-[#27272C] text-[#3F3F46] dark:text-[#D4D4D8]'
                    }`}
                  >
                    {(isActive || isBusyThisSession) && (
                      <span
                        aria-hidden="true"
                        className={`absolute right-0 top-0 bottom-0 w-0.5 ${
                          isBusyThisSession
                            ? 'bg-[#F40009] animate-pulse'
                            : 'bg-[#18181B] dark:bg-white'
                        }`}
                      />
                    )}
                    <div className="flex items-start justify-between gap-2">
                      <div className="text-[13.5px] font-bold leading-snug line-clamp-2 min-w-0 flex-1">
                        {renderTitleWithHighlights(session.title, titleRanges)}
                      </div>
                      {isBusyThisSession ? (
                        <span
                          data-testid={`sidebar-session-busy-${session.id}`}
                          className="inline-flex items-center gap-1 px-1 py-0 bg-[#F40009] text-white text-[9.5px] font-bold shrink-0"
                        >
                          <Loader2 className="w-2.5 h-2.5 animate-spin" />
                          <span>جارٍ التحليل</span>
                        </span>
                      ) : hasUnreadCompletion ? (
                        <span
                          data-testid={`sidebar-session-completed-${session.id}`}
                          className="inline-flex items-center gap-1 px-1 py-0 bg-[#047857] dark:bg-[#059669] text-white text-[9.5px] font-bold shrink-0"
                        >
                          <span>اكتمل</span>
                        </span>
                      ) : null}
                    </div>
                    <div className="mt-1 flex items-center gap-1.5 text-[10.5px] text-[#52525B] dark:text-[#A1A1AA] flex-wrap">
                      <span>{getModeLabelAr(session.mode)}</span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">
                        {formatRelativeTimeAr(session.updatedAt)}
                      </span>
                      {isSearching && bodyMatchCount > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-bold text-[#18181B] dark:text-white tabular-nums">
                            {bodyMatchCount} تطابق
                          </span>
                        </>
                      )}
                    </div>

                    {isSearching && snippet && (
                      <div className="mt-1.5 pr-1.5 py-1 bg-[#F6F6F5] dark:bg-[#18181B] text-[11px] text-[#18181B] dark:text-[#E4E4E7] leading-relaxed line-clamp-2">
                        {snippet.before}
                        <mark className="bg-[#FDE68A] dark:bg-[#4D3D1C] text-[#18181B] dark:text-white font-bold px-0.5 rounded-none">
                          {snippet.match}
                        </mark>
                        {snippet.after}
                      </div>
                    )}
                  </button>
                  <button
                    type="button"
                    disabled={isBusyThisSession}
                    onClick={(e) => {
                      e.stopPropagation();
                      onDeleteSession(session.id);
                    }}
                    aria-label={`حذف جلسة ${session.title}`}
                    title={
                      isBusyThisSession
                        ? 'أوقف التحليل الجاري أولاً قبل حذف هذه الجلسة'
                        : `حذف جلسة ${session.title}`
                    }
                    className="post-press absolute left-1.5 top-2.5 inline-flex items-center justify-center w-6 h-6 bg-transparent text-[#71717A] dark:text-[#A1A1AA] hover:text-white hover:bg-[#991B1B] opacity-0 group-hover:opacity-100 focus:opacity-100 disabled:hidden border-0 rounded-none"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </li>
              );
            },
          )}
        </ul>
      )}
    </>
  );
}
