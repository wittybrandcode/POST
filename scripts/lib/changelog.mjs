import fs from 'node:fs';
import path from 'node:path';

/**
 * Extracts the exact release section matching `version` (e.g. `1.1.0-beta.1` or `v1.1.0`)
 * from `CHANGELOG.md`. Returns `{ found, body }` with clean Markdown.
 */
export function extractChangelogSection(changelogMarkdown, rawVersion) {
  const version = String(rawVersion ?? '').trim().replace(/^v/i, '');
  if (!changelogMarkdown || typeof changelogMarkdown !== 'string' || !version) {
    return { found: false, version, body: buildFallbackReleaseNotes(version) };
  }

  const lines = changelogMarkdown.replace(/\r\n/g, '\n').split('\n');
  const escaped = version.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const headingRe = new RegExp(`^##\\s+\\[?v?${escaped}\\]?(?:\\s|$|—|-)`, 'i');

  let startIndex = -1;
  for (let i = 0; i < lines.length; i += 1) {
    if (headingRe.test(lines[i].trim())) {
      startIndex = i + 1;
      break;
    }
  }

  if (startIndex === -1) {
    return { found: false, version, body: buildFallbackReleaseNotes(version) };
  }

  const collected = [];
  for (let i = startIndex; i < lines.length; i += 1) {
    const trimmed = lines[i].trim();
    if (/^##\s+/.test(trimmed) || trimmed === '---') {
      break;
    }
    collected.push(lines[i]);
  }

  const cleaned = collected.join('\n').trim();
  if (!cleaned) {
    return { found: false, version, body: buildFallbackReleaseNotes(version) };
  }

  return { found: true, version, body: cleaned };
}

export function buildFallbackReleaseNotes(rawVersion) {
  const version = String(rawVersion ?? '').trim().replace(/^v/i, '') || 'latest';
  return [
    `- إصدار سطح المكتب الرسمي من POST (v${version}) مع تحسينات الاستقرار والأمان.`,
    `- Official POST desktop release (v${version}) with reliability and security improvements.`,
  ].join('\n');
}

/**
 * Convenience reader for CLI and CI scripts.
 */
export function readChangelogSectionFromRepo(rawVersion, root = process.cwd()) {
  const changelogPath = path.join(root, 'CHANGELOG.md');
  if (!fs.existsSync(changelogPath)) {
    return {
      found: false,
      version: String(rawVersion ?? '').trim().replace(/^v/i, ''),
      body: buildFallbackReleaseNotes(rawVersion),
    };
  }
  const content = fs.readFileSync(changelogPath, 'utf8');
  return extractChangelogSection(content, rawVersion);
}
