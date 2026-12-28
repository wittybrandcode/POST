import type { EditorialRuleFile } from '../types/editorial';

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let j = 0; j < 8; j++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

export function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC32_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

export function getRuleMimeType(filename: string): string {
  const lower = filename.toLowerCase();
  if (lower.endsWith('.json')) return 'application/json;charset=utf-8';
  if (lower.endsWith('.csv')) return 'text/csv;charset=utf-8';
  if (lower.endsWith('.md') || lower.endsWith('.markdown')) {
    return 'text/markdown;charset=utf-8';
  }
  return 'text/plain;charset=utf-8';
}

export function getRuleExtensionBadge(filename: string): string {
  const dot = filename.lastIndexOf('.');
  if (dot === -1 || dot === filename.length - 1) return 'TXT';
  return filename.slice(dot + 1).toUpperCase().slice(0, 4);
}

export function sanitizeArchivePath(
  relativePath: string | undefined,
  filename: string,
  layerId: string,
): string {
  const raw = (relativePath && relativePath.trim()) || `${layerId}/${filename}`;
  const cleaned = raw
    .replace(/\\/g, '/')
    .replace(/^\/+/, '')
    .split('/')
    .map((segment) => segment.trim())
    .filter((segment) => segment.length > 0 && segment !== '.' && segment !== '..')
    .join('/');
  return cleaned || `${layerId || 'docs'}/${filename || 'document.md'}`;
}

export function deduplicateArchivePaths(
  entries: Array<{ path: string; content: string }>,
): Array<{ path: string; content: string }> {
  const seen = new Map<string, number>();
  return entries.map((entry) => {
    const key = entry.path.toLowerCase();
    const count = seen.get(key) ?? 0;
    seen.set(key, count + 1);
    if (count === 0) return entry;
    const dot = entry.path.lastIndexOf('.');
    const slash = entry.path.lastIndexOf('/');
    if (dot > slash) {
      return {
        ...entry,
        path: `${entry.path.slice(0, dot)}-${count + 1}${entry.path.slice(dot)}`,
      };
    }
    return { ...entry, path: `${entry.path}-${count + 1}` };
  });
}

/**
 * Pure, dependency-free ZIP generator using STORE (method 0) with UTF-8 flag
 * (bit 11) so Arabic filenames and contents extract cleanly everywhere.
 */
export function buildStoredZipBytes(
  rawEntries: Array<{ path: string; content: string }>,
): Uint8Array {
  const encoder = new TextEncoder();
  const entries = deduplicateArchivePaths(rawEntries);

  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  const now = new Date();
  const dosTime =
    ((now.getHours() & 0x1f) << 11) |
    ((now.getMinutes() & 0x3f) << 5) |
    ((Math.floor(now.getSeconds() / 2)) & 0x1f);
  const dosDate =
    (((Math.max(1980, now.getFullYear()) - 1980) & 0x7f) << 9) |
    (((now.getMonth() + 1) & 0x0f) << 5) |
    (now.getDate() & 0x1f);

  for (const entry of entries) {
    const nameBytes = encoder.encode(entry.path);
    const dataBytes = encoder.encode(entry.content);
    const checksum = crc32(dataBytes);
    const size = dataBytes.length;

    // Local File Header (30 bytes + filename)
    const localHeader = new Uint8Array(30 + nameBytes.length);
    const lView = new DataView(localHeader.buffer);
    lView.setUint32(0, 0x04034b50, true); // Local file header signature
    lView.setUint16(4, 20, true); // Version needed to extract (2.0)
    lView.setUint16(6, 0x0800, true); // General purpose flag: UTF-8 filename
    lView.setUint16(8, 0, true); // Compression method: STORE
    lView.setUint16(10, dosTime, true);
    lView.setUint16(12, dosDate, true);
    lView.setUint32(14, checksum, true);
    lView.setUint32(18, size, true);
    lView.setUint32(22, size, true);
    lView.setUint16(26, nameBytes.length, true);
    lView.setUint16(28, 0, true); // Extra field length
    localHeader.set(nameBytes, 30);

    localParts.push(localHeader, dataBytes);

    // Central Directory Header (46 bytes + filename)
    const centralHeader = new Uint8Array(46 + nameBytes.length);
    const cView = new DataView(centralHeader.buffer);
    cView.setUint32(0, 0x02014b50, true); // Central directory signature
    cView.setUint16(4, 20, true); // Version made by
    cView.setUint16(6, 20, true); // Version needed
    cView.setUint16(8, 0x0800, true); // General purpose flag: UTF-8
    cView.setUint16(10, 0, true); // Compression method: STORE
    cView.setUint16(12, dosTime, true);
    cView.setUint16(14, dosDate, true);
    cView.setUint32(16, checksum, true);
    cView.setUint32(20, size, true);
    cView.setUint32(24, size, true);
    cView.setUint16(28, nameBytes.length, true);
    cView.setUint16(30, 0, true); // Extra length
    cView.setUint16(32, 0, true); // File comment length
    cView.setUint16(34, 0, true); // Disk number start
    cView.setUint16(36, 0, true); // Internal attributes
    cView.setUint32(38, 0, true); // External attributes
    cView.setUint32(42, offset, true); // Local header offset
    centralHeader.set(nameBytes, 46);

    centralParts.push(centralHeader);
    offset += localHeader.length + dataBytes.length;
  }

  const centralSize = centralParts.reduce((acc, part) => acc + part.length, 0);
  const endRecord = new Uint8Array(22);
  const eView = new DataView(endRecord.buffer);
  eView.setUint32(0, 0x06054b50, true); // End of central directory signature
  eView.setUint16(4, 0, true);
  eView.setUint16(6, 0, true);
  eView.setUint16(8, entries.length, true);
  eView.setUint16(10, entries.length, true);
  eView.setUint32(12, centralSize, true);
  eView.setUint32(16, offset, true);
  eView.setUint16(20, 0, true);

  const totalLength = offset + centralSize + endRecord.length;
  const output = new Uint8Array(totalLength);
  let cursor = 0;
  for (const part of localParts) {
    output.set(part, cursor);
    cursor += part.length;
  }
  for (const part of centralParts) {
    output.set(part, cursor);
    cursor += part.length;
  }
  output.set(endRecord, cursor);
  return output;
}

export function buildConstitutionIndexMarkdown(
  rules: EditorialRuleFile[],
  title = 'فهرس وثائق الدستور التحريري — POST',
): string {
  const lines: string[] = [
    `# ${title}`,
    '',
    `- إجمالي الوثائق: ${rules.length}`,
    `- الوثائق المفعّلة: ${rules.filter((r) => r.enabled).length}`,
    `- تاريخ التصدير: ${new Date().toISOString().slice(0, 10)}`,
    '',
    '| # | الطبقة | العنوان | المسار | الحالة |',
    '| --- | --- | --- | --- | --- |',
  ];
  rules.forEach((rule, idx) => {
    const safeTitle = rule.title.replace(/\|/g, '\\|');
    const safeLayer = rule.layerLabel.replace(/\|/g, '\\|');
    const path = sanitizeArchivePath(rule.relativePath, rule.filename, rule.layerId);
    lines.push(
      `| ${idx + 1} | ${safeLayer} | ${safeTitle} | \`${path}\` | ${
        rule.enabled ? 'مفعّلة' : 'معطّلة'
      } |`,
    );
  });
  return lines.join('\n') + '\n';
}

function triggerBrowserDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadSingleRuleFile(rule: EditorialRuleFile): void {
  const blob = new Blob([rule.content], { type: getRuleMimeType(rule.filename) });
  triggerBrowserDownload(blob, rule.filename);
}

export function downloadRulesAsZip(
  rules: EditorialRuleFile[],
  options?: { archiveName?: string; indexTitle?: string },
): void {
  if (rules.length === 0) return;
  const dateStamp = new Date().toISOString().slice(0, 10);
  const archiveName =
    options?.archiveName ?? `post-editorial-constitution-${dateStamp}.zip`;
  const entries = [
    {
      path: 'README_INDEX.md',
      content: buildConstitutionIndexMarkdown(rules, options?.indexTitle),
    },
    ...rules.map((rule) => ({
      path: sanitizeArchivePath(rule.relativePath, rule.filename, rule.layerId),
      content: rule.content,
    })),
  ];
  const bytes = buildStoredZipBytes(entries);
  const buffer = bytes.buffer.slice(
    bytes.byteOffset,
    bytes.byteOffset + bytes.byteLength,
  ) as ArrayBuffer;
  const blob = new Blob([buffer], { type: 'application/zip' });
  triggerBrowserDownload(blob, archiveName);
}
