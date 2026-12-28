import { computeSha256Hex } from './evidenceHash.ts';

export type EditorialRole =
  | 'editor'
  | 'fact_checker'
  | 'chief_editor'
  | 'publisher';

export type WorkflowStage =
  | 'draft'
  | 'fact_check'
  | 'chief_review'
  | 'approved'
  | 'published'
  | 'revision_requested';

export interface AuditTrailEntry {
  index: number;
  timestamp: string;
  actorId: string;
  actorName: string;
  actorRole: EditorialRole;
  fromStage: WorkflowStage;
  toStage: WorkflowStage;
  note: string;
  contentHash: string;
  prevHash: string;
  entryHash: string;
}

export const ROLE_LABELS_AR: Record<EditorialRole, string> = {
  editor: 'محرر',
  fact_checker: 'مدقق حقائق',
  chief_editor: 'رئيس تحرير',
  publisher: 'ناشر',
};

export const STAGE_LABELS_AR: Record<WorkflowStage, string> = {
  draft: 'مسودة قيد التحرير',
  fact_check: 'قيد تدقيق الحقائق',
  chief_review: 'بانتظار مراجعة رئيس التحرير',
  approved: 'مُجاز للنشر',
  published: 'منشور رسمياً',
  revision_requested: 'مطلوب تعديل ومراجعة',
};

const TRANSITIONS: Array<{
  from: WorkflowStage;
  to: WorkflowStage;
  allowedRoles: EditorialRole[];
}> = [
  { from: 'draft', to: 'fact_check', allowedRoles: ['editor', 'chief_editor'] },
  {
    from: 'revision_requested',
    to: 'fact_check',
    allowedRoles: ['editor', 'chief_editor'],
  },
  {
    from: 'fact_check',
    to: 'chief_review',
    allowedRoles: ['fact_checker', 'chief_editor'],
  },
  {
    from: 'fact_check',
    to: 'revision_requested',
    allowedRoles: ['fact_checker', 'chief_editor'],
  },
  {
    from: 'chief_review',
    to: 'approved',
    allowedRoles: ['chief_editor'],
  },
  {
    from: 'chief_review',
    to: 'revision_requested',
    allowedRoles: ['chief_editor'],
  },
  {
    from: 'approved',
    to: 'published',
    allowedRoles: ['publisher', 'chief_editor'],
  },
  {
    from: 'approved',
    to: 'revision_requested',
    allowedRoles: ['chief_editor'],
  },
];

export function canTransitionStage(
  from: WorkflowStage,
  to: WorkflowStage,
  role: EditorialRole,
): boolean {
  const rule = TRANSITIONS.find((t) => t.from === from && t.to === to);
  if (!rule) return false;
  return rule.allowedRoles.includes(role);
}

export function getAllowedNextStages(
  currentStage: WorkflowStage,
  role: EditorialRole,
): WorkflowStage[] {
  return TRANSITIONS.filter(
    (t) => t.from === currentStage && t.allowedRoles.includes(role),
  ).map((t) => t.to);
}

async function hashAuditPayload(
  entry: Omit<AuditTrailEntry, 'entryHash'>,
): Promise<string> {
  return computeSha256Hex(
    [
      entry.index,
      entry.timestamp,
      entry.actorId,
      entry.actorRole,
      entry.fromStage,
      entry.toStage,
      entry.note,
      entry.contentHash,
      entry.prevHash,
    ].join('|'),
  );
}

/** Appends a role-validated transition to an append-only SHA-256 hash-chained audit trail. */
export async function recordWorkflowTransition(params: {
  chain: AuditTrailEntry[];
  actorId: string;
  actorName: string;
  actorRole: EditorialRole;
  fromStage: WorkflowStage;
  toStage: WorkflowStage;
  articleText: string;
  note?: string;
  timestamp?: string;
}): Promise<AuditTrailEntry[]> {
  if (!canTransitionStage(params.fromStage, params.toStage, params.actorRole)) {
    throw new Error(
      `غير مسموح لدور "${ROLE_LABELS_AR[params.actorRole]}" بنقل المادة من "${STAGE_LABELS_AR[params.fromStage]}" إلى "${STAGE_LABELS_AR[params.toStage]}".`,
    );
  }

  const prevHash =
    params.chain.length > 0
      ? params.chain[params.chain.length - 1].entryHash
      : 'GENESIS';
  const contentHash = await computeSha256Hex(params.articleText.trim());
  const baseEntry: Omit<AuditTrailEntry, 'entryHash'> = {
    index: params.chain.length,
    timestamp: params.timestamp ?? new Date().toISOString(),
    actorId: params.actorId.trim() || 'unknown',
    actorName: params.actorName.trim() || ROLE_LABELS_AR[params.actorRole],
    actorRole: params.actorRole,
    fromStage: params.fromStage,
    toStage: params.toStage,
    note: (params.note ?? '').trim().slice(0, 500),
    contentHash,
    prevHash,
  };
  const entryHash = await hashAuditPayload(baseEntry);
  return [...params.chain, { ...baseEntry, entryHash }];
}

/** Verifies every link in the hash chain so retroactive edits or deletions are detected. */
export async function verifyAuditTrailIntegrity(
  chain: AuditTrailEntry[],
): Promise<{ valid: boolean; brokenAtIndex?: number }> {
  let expectedPrev = 'GENESIS';
  for (let i = 0; i < chain.length; i += 1) {
    const item = chain[i];
    if (item.index !== i || item.prevHash !== expectedPrev) {
      return { valid: false, brokenAtIndex: i };
    }
    const { entryHash, ...rest } = item;
    const recomputed = await hashAuditPayload(rest);
    if (recomputed !== entryHash) {
      return { valid: false, brokenAtIndex: i };
    }
    expectedPrev = item.entryHash;
  }
  return { valid: true };
}
