export interface EvidenceSourceInput {
  id: string;
  url?: string;
  title?: string;
  tier?: string;
  publishedAt?: string;
}

export interface EvidenceSnapshotRecord {
  articleId: string;
  capturedAt: string;
  contentHash: string;
  evidenceHash: string;
  combinedHash: string;
  sourceCount: number;
  sources: Array<{
    id: string;
    url: string;
    tier: string;
    publishedAt?: string;
  }>;
}

function bytesToHex(bytes: ArrayBuffer | Uint8Array): string {
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let hex = '';
  for (let i = 0; i < arr.length; i += 1) {
    hex += arr[i].toString(16).padStart(2, '0');
  }
  return hex;
}

/** Computes a lowercase hex SHA-256 digest using Web Crypto (browser & Node 20+). */
export async function computeSha256Hex(input: string): Promise<string> {
  const encoded = new TextEncoder().encode(input);
  const digest = await globalThis.crypto.subtle.digest('SHA-256', encoded);
  return bytesToHex(digest);
}

/** Normalizes article text so harmless whitespace differences do not break verification. */
export function normalizeForHash(raw: string): string {
  return raw.replace(/\r\n/g, '\n').replace(/[ \t]+/g, ' ').trim();
}

/** Builds a tamper-evident snapshot record tying an article body to its cited sources. */
export async function createEvidenceSnapshotRecord(
  articleId: string,
  articleText: string,
  sources: EvidenceSourceInput[],
  capturedAt = new Date().toISOString(),
): Promise<EvidenceSnapshotRecord> {
  const normalizedContent = normalizeForHash(articleText);
  const normalizedSources = [...sources]
    .map((src) => ({
      id: src.id.trim(),
      url: (src.url ?? '').trim(),
      tier: (src.tier ?? 'UNVERIFIED').trim(),
      ...(src.publishedAt ? { publishedAt: src.publishedAt.trim() } : {}),
    }))
    .sort((a, b) => a.id.localeCompare(b.id) || a.url.localeCompare(b.url));

  const contentHash = await computeSha256Hex(normalizedContent);
  const evidenceHash = await computeSha256Hex(JSON.stringify(normalizedSources));
  const combinedHash = await computeSha256Hex(
    `${articleId}|${capturedAt}|${contentHash}|${evidenceHash}`,
  );

  return {
    articleId,
    capturedAt,
    contentHash,
    evidenceHash,
    combinedHash,
    sourceCount: normalizedSources.length,
    sources: normalizedSources,
  };
}

/** Verifies whether an article body still matches a sealed evidence snapshot. */
export async function verifyEvidenceSnapshotContent(
  record: EvidenceSnapshotRecord,
  currentArticleText: string,
): Promise<boolean> {
  const currentHash = await computeSha256Hex(normalizeForHash(currentArticleText));
  return currentHash === record.contentHash;
}
