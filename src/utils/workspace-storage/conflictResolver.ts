import { mergeSessionsByUpdatedAt, type SyncableSessionRecord } from '../driveAppDataSync';
import {
  mergeCustomComplianceProfiles,
  sanitizeIncomingCustomProfiles,
} from '../complianceProfilesStorage';
import { MAX_TOTAL_REVIEW_COMMENTS, type EditorialReviewComment } from '../reviewComments';
import type { ChatSession } from '../../types/editorial';
import type { UnifiedWorkspacePayload } from './types';

/**
 * Detects whether an external tool (OneDrive, Dropbox, another window) modified
 * the local workspace file since this session last read or wrote it.
 */
export function detectWorkspaceConflict(
  lastKnownChecksum: string | null,
  lastKnownModifiedAt: number | null,
  diskChecksum: string | null,
  diskModifiedAt: number | null,
): boolean {
  if (lastKnownChecksum && diskChecksum && lastKnownChecksum !== diskChecksum) {
    return true;
  }
  if (
    !lastKnownChecksum &&
    typeof lastKnownModifiedAt === 'number' &&
    typeof diskModifiedAt === 'number' &&
    Math.abs(diskModifiedAt - lastKnownModifiedAt) > 1000
  ) {
    return true;
  }
  if (
    lastKnownChecksum &&
    diskChecksum === lastKnownChecksum
  ) {
    return false;
  }
  if (
    typeof lastKnownModifiedAt === 'number' &&
    typeof diskModifiedAt === 'number' &&
    diskModifiedAt > lastKnownModifiedAt + 1000 &&
    !diskChecksum
  ) {
    return true;
  }
  return false;
}

function getReviewCommentTimestamp(comment: EditorialReviewComment): number {
  return Math.max(comment.resolvedAt ?? 0, comment.createdAt ?? 0);
}

/**
 * Merges two sets of review comments by ID, preferring the most recently updated
 * (resolved or created) version.
 */
export function mergeReviewComments(
  localComments: readonly EditorialReviewComment[] = [],
  remoteComments: readonly EditorialReviewComment[] = [],
): EditorialReviewComment[] {
  const byId = new Map<string, EditorialReviewComment>();
  for (const item of [...remoteComments, ...localComments]) {
    if (!item || typeof item.id !== 'string' || typeof item.messageId !== 'string') {
      continue;
    }
    const prev = byId.get(item.id);
    if (!prev || getReviewCommentTimestamp(item) >= getReviewCommentTimestamp(prev)) {
      byId.set(item.id, item);
    }
  }
  return Array.from(byId.values())
    .sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0))
    .slice(0, MAX_TOTAL_REVIEW_COMMENTS);
}

/**
 * Non-destructively merges a local workspace snapshot with a disk snapshot:
 * - Sessions merged per ID keeping newest `updatedAt`.
 * - Custom compliance profiles merged by ID (local wins on tie).
 * - Review comments merged by ID keeping latest `resolvedAt ?? createdAt`.
 * - Rules, overrides, and preferences combined cleanly without losing custom entries.
 */
export function mergeUnifiedWorkspaces(
  local: UnifiedWorkspacePayload,
  remote: UnifiedWorkspacePayload,
): UnifiedWorkspacePayload {
  const mergedSessions = mergeSessionsByUpdatedAt(
    local.sessions as unknown as SyncableSessionRecord[],
    remote.sessions as unknown as SyncableSessionRecord[],
  ) as unknown as ChatSession[];

  const localProfiles = sanitizeIncomingCustomProfiles(local.customComplianceProfiles);
  const remoteProfiles = sanitizeIncomingCustomProfiles(remote.customComplianceProfiles);
  const mergedProfiles = mergeCustomComplianceProfiles(remoteProfiles, localProfiles);

  const mergedComments = mergeReviewComments(
    local.reviewComments ?? [],
    remote.reviewComments ?? [],
  );

  const rulesById = new Map<string, UnifiedWorkspacePayload['customRules'][number]>();
  for (const rule of [...(remote.customRules ?? []), ...(local.customRules ?? [])]) {
    if (rule && typeof rule.id === 'string') {
      rulesById.set(rule.id, rule);
    }
  }

  const disabledRuleIds = Array.from(
    new Set([...(remote.disabledRuleIds ?? []), ...(local.disabledRuleIds ?? [])]),
  );

  const editedRules = {
    ...(remote.editedRules ?? {}),
    ...(local.editedRules ?? {}),
  };

  const calibrationById = new Map<
    string,
    UnifiedWorkspacePayload['calibrationEvents'][number]
  >();
  for (const evt of [
    ...(remote.calibrationEvents ?? []),
    ...(local.calibrationEvents ?? []),
  ]) {
    if (evt && typeof evt.id === 'string') {
      calibrationById.set(evt.id, evt);
    }
  }

  const gate0Overrides = {
    ...(remote.gate0Overrides ?? {}),
    ...(local.gate0Overrides ?? {}),
  };

  const hiddenAuditByMsg = {
    ...(remote.hiddenAuditByMsg ?? {}),
    ...(local.hiddenAuditByMsg ?? {}),
  };

  const activeSessionId =
    local.activeSessionId && mergedSessions.some((s) => s.id === local.activeSessionId)
      ? local.activeSessionId
      : remote.activeSessionId && mergedSessions.some((s) => s.id === remote.activeSessionId)
        ? remote.activeSessionId
        : mergedSessions[0]?.id ?? null;

  return {
    schema: local.schema,
    exportedAt: new Date().toISOString(),
    activeSessionId,
    sessions: mergedSessions,
    customRules: Array.from(rulesById.values()),
    disabledRuleIds,
    editedRules,
    calibrationEvents: Array.from(calibrationById.values()),
    gate0Overrides,
    hiddenAuditByMsg,
    enginePrefs: local.enginePrefs ?? remote.enginePrefs,
    customComplianceProfiles: mergedProfiles,
    reviewComments: mergedComments,
  };
}
