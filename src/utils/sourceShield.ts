import type { SourceShieldSummary } from '../types/editorial';

const METADATA_LINE_RE =
  /^(?:Author|Creator|Producer|Last\s*Modified\s*By|Modified\s*By|Company|Manager|Subject|Keywords|المؤلف|الكاتب|أنشئ\s*بواسطة|تعديل\s*بواسطة)\s*[:：]\s*.+$/gim;

const LOCAL_FILE_PATH_RE =
  /(?:[A-Za-z]:\\Users\\[^\s"'<>]+|\/Users\/[^\s"'<>]+|\/home\/[^\s"'<>]+)/g;

const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const PHONE_RE =
  /(?:\+213|00213|0)[\s.-]?(?:[567]\d{8}|[567][\s.-]?\d{2}[\s.-]?\d{2}[\s.-]?\d{2}[\s.-]?\d{2})|\+\d{1,3}[\s.-]?\d{2,4}[\s.-]?\d{3,4}[\s.-]?\d{3,4}/g;
const NATIONAL_ID_RE =
  /(?:رقم\s*(?:بطاقة\s*التعريف|جواز\s*السفر|التعريف\s*الوطني|NIN)|Passport\s*(?:No|Number)|National\s*ID)\s*[:：]?\s*[A-Z0-9-]{6,22}/gi;

export function sanitizeDocumentWithSourceShield(
  rawText: string,
  options: { redactSensitiveIds?: boolean } = {},
): {
  sanitizedText: string;
  summary: SourceShieldSummary;
} {
  let strippedMetadataCount = 0;
  let pathLeaksStripped = 0;

  let working = rawText.replace(METADATA_LINE_RE, () => {
    strippedMetadataCount += 1;
    return '';
  });

  working = working.replace(LOCAL_FILE_PATH_RE, () => {
    pathLeaksStripped += 1;
    return '[مسار-محلي-محجوب]';
  });

  const emailMatches = working.match(EMAIL_RE) ?? [];
  const phoneMatches = working.match(PHONE_RE) ?? [];
  const idMatches = working.match(NATIONAL_ID_RE) ?? [];

  let redacted = false;
  if (options.redactSensitiveIds) {
    if (emailMatches.length > 0 || phoneMatches.length > 0 || idMatches.length > 0) {
      redacted = true;
    }
    working = working
      .replace(EMAIL_RE, '[بريد-محجوب-5.5]')
      .replace(PHONE_RE, '[هاتف-محجوب-5.5]')
      .replace(NATIONAL_ID_RE, '[معرّف-شخصي-محجوب-5.5]');
  }

  working = working
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  const warnings: string[] = [];
  if (strippedMetadataCount > 0) {
    warnings.push(
      `تم تجريد ${strippedMetadataCount} سطر من البيانات الوصفية للملف (Author/Creator) وفق 5.5.`,
    );
  }
  if (pathLeaksStripped > 0) {
    warnings.push(
      `تم حجب ${pathLeaksStripped} مسار جهاز محلي حمايةً للمصدر (5.5).`,
    );
  }
  if (!redacted && emailMatches.length > 0) {
    warnings.push(`يحتوي النص على ${emailMatches.length} عنوان بريد إلكتروني.`);
  }
  if (!redacted && phoneMatches.length > 0) {
    warnings.push(`يحتوي النص على ${phoneMatches.length} رقم هاتف قد يكشف هوية مصدر.`);
  }
  if (!redacted && idMatches.length > 0) {
    warnings.push(`يحتوي النص على ${idMatches.length} رقم تعريف/جواز سفر.`);
  }

  return {
    sanitizedText: working,
    summary: {
      strippedMetadataCount,
      pathLeaksStripped,
      emailCount: redacted ? 0 : emailMatches.length,
      phoneCount: redacted ? 0 : phoneMatches.length,
      idWarningCount: redacted ? 0 : idMatches.length,
      redacted,
      warnings,
    },
  };
}
