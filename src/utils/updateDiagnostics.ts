import type { UpdateChannel, UpdateErrorKind, VerificationLevel } from './appUpdater';

export interface DesktopHealthSnapshot {
  ok: boolean;
  version?: string;
  constitutionVersion?: string;
  rulesCount?: number;
  nodeEnv?: string;
  localLlmAllowed?: boolean;
}

export interface UpdateDiagnosticsInput {
  currentVersion: string;
  buildNumber: number;
  isDesktop: boolean;
  channel: UpdateChannel;
  autoCheckOnStartup: boolean;
  canAutoInstall: boolean;
  verificationLevel: VerificationLevel;
  lastCheckedAt: number | null;
  errorKind: UpdateErrorKind | null;
  errorMessageAr: string | null;
  storageLabel: string;
  health: DesktopHealthSnapshot | null;
}

export function getVerificationLevelLabelAr(level: VerificationLevel): string {
  switch (level) {
    case 'signed_and_hashed':
      return 'توقيع رقمي + بصمة SHA-256';
    case 'hashed_only':
      return 'بصمة SHA-256 فقط';
    case 'unverified':
    default:
      return 'فحص أساسي (بلا توقيع)';
  }
}

export function getChannelLabelAr(channel: UpdateChannel): string {
  return channel === 'beta' ? 'تجريبية (Beta)' : 'مستقرة (Stable)';
}

/**
 * Formats a concise, secret-free diagnostic summary safe to paste into GitHub issues.
 * Strictly omits API keys, OAuth tokens, endpoints with credentials, and editorial content.
 */
export function buildDiagnosticsSummary(input: UpdateDiagnosticsInput): string {
  const versionLine =
    input.buildNumber > 0
      ? `v${input.currentVersion} (#${input.buildNumber})`
      : `v${input.currentVersion}`;

  const checkedAt = input.lastCheckedAt
    ? new Date(input.lastCheckedAt).toISOString()
    : 'لم يتم الفحص بعد';

  const healthLine = input.health
    ? input.health.ok
      ? `متاح (${input.health.version ?? '—'} · ${input.health.rulesCount ?? 0} وثيقة دستورية)`
      : 'غير مستجيب'
    : 'غير مفحوص';

  const lines = [
    `POST Diagnostics Report`,
    `- الإصدار: ${versionLine}`,
    `- بيئة التشغيل: ${input.isDesktop ? 'سطح المكتب (Windows/Tauri)' : 'متصفح الويب'}`,
    `- قناة التحديث: ${getChannelLabelAr(input.channel)}`,
    `- الفحص التلقائي عند الإقلاع: ${input.autoCheckOnStartup ? 'مفعّل' : 'معطّل'}`,
    `- التثبيت المباشر: ${input.canAutoInstall ? 'متاح' : 'عبر GitHub Releases'}`,
    `- مستوى التحقق الأمني: ${getVerificationLevelLabelAr(input.verificationLevel)}`,
    `- التخزين النشط: ${input.storageLabel}`,
    `- الخادم المحلي: ${healthLine}`,
    `- آخر فحص تحديثات: ${checkedAt}`,
  ];

  if (input.errorMessageAr) {
    const cleanErr = input.errorMessageAr
      .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [REDACTED]')
      .replace(/\b(AIza|sk-|ghp_)[A-Za-z0-9_-]{8,}\b/g, '[REDACTED]')
      .slice(0, 220);
    lines.push(`- آخر خطأ (${input.errorKind ?? 'unknown'}): ${cleanErr}`);
  }

  return lines.join('\n');
}
