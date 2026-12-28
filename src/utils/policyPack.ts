export interface PolicyPackTierASource {
  id: string;
  label: string;
  host: string;
  rssUrl?: string;
}

export interface PolicyPackManifest {
  packId: string;
  version: string;
  organizationName: string;
  brandShortName: string;
  accentHex: string;
  defaultLanguage: 'ar' | 'fr' | 'en';
  constitutionDir: string;
  lexiconDir: string;
  requireHumanApprovalBeforePublish: boolean;
  tierASources: PolicyPackTierASource[];
}

export function validatePolicyPackManifest(
  raw: unknown,
): { ok: true; manifest: PolicyPackManifest } | { ok: false; errors: string[] } {
  const errors: string[] = [];
  if (!raw || typeof raw !== 'object') {
    return { ok: false, errors: ['ملف حزمة السياسات غير صالح.'] };
  }
  const m = raw as Record<string, unknown>;
  if (typeof m.packId !== 'string' || !/^[a-z0-9_-]{3,64}$/.test(m.packId)) {
    errors.push('packId يجب أن يحتوي على حروف إنجليزية صغيرة أو أرقام أو شرطات.');
  }
  if (typeof m.version !== 'string' || !/^\d+\.\d+\.\d+$/.test(m.version)) {
    errors.push('version يجب أن يتبع صيغة semver مثل 1.0.0.');
  }
  if (typeof m.organizationName !== 'string' || !m.organizationName.trim()) {
    errors.push('organizationName مطلوب.');
  }
  if (typeof m.brandShortName !== 'string' || !m.brandShortName.trim()) {
    errors.push('brandShortName مطلوب.');
  }
  if (typeof m.accentHex !== 'string' || !/^#[0-9A-Fa-f]{6}$/.test(m.accentHex)) {
    errors.push('accentHex يجب أن يكون لون Hex مثل #F40009.');
  }
  if (
    m.defaultLanguage !== 'ar' &&
    m.defaultLanguage !== 'fr' &&
    m.defaultLanguage !== 'en'
  ) {
    errors.push('defaultLanguage يجب أن يكون ar أو fr أو en.');
  }
  if (typeof m.constitutionDir !== 'string' || m.constitutionDir.includes('..')) {
    errors.push('constitutionDir مسار غير آمن.');
  }
  if (typeof m.lexiconDir !== 'string' || m.lexiconDir.includes('..')) {
    errors.push('lexiconDir مسار غير آمن.');
  }
  if (typeof m.requireHumanApprovalBeforePublish !== 'boolean') {
    errors.push('requireHumanApprovalBeforePublish يجب أن يكون true أو false.');
  }
  if (!Array.isArray(m.tierASources)) {
    errors.push('tierASources يجب أن يكون مصفوفة.');
  } else {
    for (const src of m.tierASources) {
      if (
        !src ||
        typeof src !== 'object' ||
        typeof (src as Record<string, unknown>).id !== 'string' ||
        typeof (src as Record<string, unknown>).label !== 'string' ||
        typeof (src as Record<string, unknown>).host !== 'string'
      ) {
        errors.push('أحد عناصر tierASources غير مكتمل.');
        break;
      }
      const rssUrl = (src as Record<string, unknown>).rssUrl;
      if (
        rssUrl !== undefined &&
        (typeof rssUrl !== 'string' || !/^https:\/\//i.test(rssUrl))
      ) {
        errors.push('rssUrl يجب أن يبدأ بـ https:// فقط.');
        break;
      }
    }
  }

  if (errors.length > 0) {
    return { ok: false, errors };
  }
  return { ok: true, manifest: raw as PolicyPackManifest };
}
