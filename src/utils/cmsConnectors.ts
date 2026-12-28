export interface CmsArticleInput {
  id: string;
  headline: string;
  summary: string;
  htmlBody: string;
  tags?: string[];
  authorName?: string;
  publishedAt?: string;
  sources?: Array<{ id: string; title: string; url: string }>;
  contentHash?: string;
}

export function isSafeCmsEndpointUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      /^10\./.test(host) ||
      /^192\.168\./.test(host) ||
      /^169\.254\./.test(host) ||
      /^172\.(?:1[6-9]|2\d|3[01])\./.test(host)
    ) {
      return false;
    }
    return host.includes('.');
  } catch {
    return false;
  }
}

export function buildWordPressPayload(
  article: CmsArticleInput,
  status: 'draft' | 'pending' | 'publish' = 'draft',
): Record<string, unknown> {
  return {
    title: article.headline.trim(),
    excerpt: article.summary.trim(),
    content: article.htmlBody,
    status,
    meta: {
      post_article_id: article.id,
      post_content_hash: article.contentHash ?? '',
    },
  };
}

export function buildGhostPayload(
  article: CmsArticleInput,
  status: 'draft' | 'published' = 'draft',
): Record<string, unknown> {
  return {
    posts: [
      {
        title: article.headline.trim(),
        custom_excerpt: article.summary.trim(),
        html: article.htmlBody,
        status,
        tags: (article.tags ?? []).map((name) => ({ name: name.trim() })).filter((t) => t.name),
      },
    ],
  };
}

export function buildWebhookPayload(
  article: CmsArticleInput,
  event: 'article.approved' | 'article.published' = 'article.approved',
): Record<string, unknown> {
  return {
    event,
    timestamp: article.publishedAt ?? new Date().toISOString(),
    article: {
      id: article.id,
      headline: article.headline.trim(),
      summary: article.summary.trim(),
      htmlBody: article.htmlBody,
      tags: article.tags ?? [],
      authorName: article.authorName ?? '',
      contentHash: article.contentHash ?? '',
      sources: article.sources ?? [],
    },
  };
}

function escapeXml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/** Generates a standards-aligned NewsML-G2 XML item for wire services and institutional archives. */
export function buildNewsMlG2Xml(article: CmsArticleInput): string {
  const ts = article.publishedAt ?? new Date().toISOString();
  const guid = escapeXml(`urn:post:article:${article.id}`);
  const headline = escapeXml(article.headline.trim());
  const summary = escapeXml(article.summary.trim());
  const author = escapeXml((article.authorName ?? 'Editorial Desk').trim());
  const hash = escapeXml(article.contentHash ?? '');

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<newsItem guid="${guid}" version="1" standard="NewsML-G2" standardversion="2.31">`,
    '  <itemMeta>',
    '    <itemClass qcode="ninat:text"/>',
    `    <versionCreated>${escapeXml(ts)}</versionCreated>`,
    '    <pubStatus qcode="stat:usable"/>',
    hash ? `    <edNote role="post:contentHash">${hash}</edNote>` : '',
    '  </itemMeta>',
    '  <contentMeta>',
    `    <creator><name>${author}</name></creator>`,
    `    <headline>${headline}</headline>`,
    `    <description role="drol:summary">${summary}</description>`,
    '  </contentMeta>',
    '  <contentSet>',
    `    <inlineXML contenttype="text/html"><article dir="rtl" lang="ar">${article.htmlBody}</article></inlineXML>`,
    '  </contentSet>',
    '</newsItem>',
  ]
    .filter(Boolean)
    .join('\n');
}
