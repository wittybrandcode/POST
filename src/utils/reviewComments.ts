export const REVIEW_COMMENTS_STORAGE_KEY = 'post_review_comments_v1';
export const MAX_REVIEW_COMMENTS_PER_MESSAGE = 40;
export const MAX_TOTAL_REVIEW_COMMENTS = 300;

export type EditorialReviewCommentKind = 'comment' | 'suggestion';
export type EditorialReviewCommentStatus = 'open' | 'resolved';

export interface EditorialReviewComment {
  id: string;
  messageId: string;
  kind: EditorialReviewCommentKind;
  authorLabel: string;
  body: string;
  suggestedText?: string;
  status: EditorialReviewCommentStatus;
  createdAt: number;
  resolvedAt?: number;
}

function makeCommentId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `rev_${crypto.randomUUID().slice(0, 10)}`;
  }
  return `rev_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

export function loadReviewComments(): EditorialReviewComment[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(REVIEW_COMMENTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is EditorialReviewComment => {
        if (!item || typeof item !== 'object') return false;
        const c = item as Partial<EditorialReviewComment>;
        return (
          typeof c.id === 'string' &&
          typeof c.messageId === 'string' &&
          typeof c.body === 'string' &&
          (c.kind === 'comment' || c.kind === 'suggestion') &&
          (c.status === 'open' || c.status === 'resolved')
        );
      })
      .slice(0, MAX_TOTAL_REVIEW_COMMENTS);
  } catch {
    return [];
  }
}

export function saveReviewComments(comments: readonly EditorialReviewComment[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      REVIEW_COMMENTS_STORAGE_KEY,
      JSON.stringify(comments.slice(0, MAX_TOTAL_REVIEW_COMMENTS)),
    );
  } catch {
    // Ignore storage quota or sandbox restrictions
  }
}

export function getCommentsForMessage(
  comments: readonly EditorialReviewComment[],
  messageId: string,
): EditorialReviewComment[] {
  return comments
    .filter((c) => c.messageId === messageId)
    .sort((a, b) => b.createdAt - a.createdAt);
}

export function createReviewComment(
  comments: readonly EditorialReviewComment[],
  input: {
    messageId: string;
    kind: EditorialReviewCommentKind;
    authorLabel?: string;
    body: string;
    suggestedText?: string;
  },
): EditorialReviewComment[] {
  const body = input.body.trim().slice(0, 600);
  if (!body) return [...comments];

  const existingForMsg = comments.filter((c) => c.messageId === input.messageId);
  if (existingForMsg.length >= MAX_REVIEW_COMMENTS_PER_MESSAGE) {
    return [...comments];
  }

  const next: EditorialReviewComment = {
    id: makeCommentId(),
    messageId: input.messageId,
    kind: input.kind,
    authorLabel: (input.authorLabel ?? '').trim().slice(0, 40) || 'هيئة التحرير',
    body,
    suggestedText:
      input.kind === 'suggestion' && input.suggestedText?.trim()
        ? input.suggestedText.trim().slice(0, 400)
        : undefined,
    status: 'open',
    createdAt: Date.now(),
  };

  return [next, ...comments].slice(0, MAX_TOTAL_REVIEW_COMMENTS);
}

export function toggleReviewCommentStatus(
  comments: readonly EditorialReviewComment[],
  commentId: string,
): EditorialReviewComment[] {
  return comments.map((c) => {
    if (c.id !== commentId) return c;
    const nextStatus: EditorialReviewCommentStatus =
      c.status === 'open' ? 'resolved' : 'open';
    return {
      ...c,
      status: nextStatus,
      resolvedAt: nextStatus === 'resolved' ? Date.now() : undefined,
    };
  });
}

export function deleteReviewComment(
  comments: readonly EditorialReviewComment[],
  commentId: string,
): EditorialReviewComment[] {
  return comments.filter((c) => c.id !== commentId);
}
