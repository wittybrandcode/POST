export type ActiveOperationKind =
  | 'generate'
  | 'regenerate'
  | 'convert'
  | 'surgical'
  | 'partial_rewrite'
  | 'batch_repair';

export interface ActiveSessionJob {
  sessionId: string;
  sessionTitle: string;
  kind: ActiveOperationKind;
  operationLabelAr: string;
  startedAt: number;
  messageId?: string;
  segmentStart?: number;
}

export interface SessionCompletionAlert {
  id: string;
  sessionId: string;
  sessionTitle: string;
  kind: ActiveOperationKind;
  operationLabelAr: string;
  status: 'completed' | 'error';
  message: string;
  completedAt: number;
}

export interface SessionInteractionLock {
  hasGlobalActiveJob: boolean;
  isCurrentSessionBusy: boolean;
  isBlockedByOtherSession: boolean;
  canDispatchNewJob: boolean;
  canEditCurrentSession: boolean;
  activeJobSessionId: string | null;
  activeJobTitle: string | null;
  operationLabelAr: string | null;
}

export function getOperationLabelAr(kind: ActiveOperationKind): string {
  switch (kind) {
    case 'generate':
      return 'تحليل وإنتاج المادة التحريرية';
    case 'regenerate':
      return 'إعادة التحليل والصياغة';
    case 'convert':
      return 'تحويل الصيغة وإعادة البناء';
    case 'surgical':
      return 'تنفيذ الإجراء التحريري السريع';
    case 'partial_rewrite':
      return 'إعادة صياغة الفقرة المحددة';
    case 'batch_repair':
      return 'إصلاح الملاحظات دفعة واحدة';
  }
}

export function deriveSessionInteractionLock(
  activeJob: ActiveSessionJob | null,
  viewedSessionId: string | null,
): SessionInteractionLock {
  if (!activeJob) {
    return {
      hasGlobalActiveJob: false,
      isCurrentSessionBusy: false,
      isBlockedByOtherSession: false,
      canDispatchNewJob: true,
      canEditCurrentSession: true,
      activeJobSessionId: null,
      activeJobTitle: null,
      operationLabelAr: null,
    };
  }

  const isCurrentSessionBusy =
    viewedSessionId !== null && activeJob.sessionId === viewedSessionId;

  return {
    hasGlobalActiveJob: true,
    isCurrentSessionBusy,
    isBlockedByOtherSession: !isCurrentSessionBusy,
    canDispatchNewJob: false,
    canEditCurrentSession: !isCurrentSessionBusy,
    activeJobSessionId: activeJob.sessionId,
    activeJobTitle: activeJob.sessionTitle,
    operationLabelAr: activeJob.operationLabelAr,
  };
}

export function formatElapsedSeconds(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function buildCompletionAlert(params: {
  job: ActiveSessionJob;
  status: 'completed' | 'error';
  errorMessage?: string;
  completedAt?: number;
}): SessionCompletionAlert {
  const completedAt = params.completedAt ?? Date.now();
  const title = params.job.sessionTitle || 'جلسة تحريرية';
  const message =
    params.status === 'completed'
      ? `اكتمل التحليل وظهرت النتيجة في جلسة «${title}».`
      : params.errorMessage?.trim() ||
        `تعذر إتمام التحليل في جلسة «${title}».`;

  return {
    id: `alert-${params.job.sessionId}-${completedAt}`,
    sessionId: params.job.sessionId,
    sessionTitle: title,
    kind: params.job.kind,
    operationLabelAr: params.job.operationLabelAr,
    status: params.status,
    message,
    completedAt,
  };
}
