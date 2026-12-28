import fs from 'node:fs';
import path from 'node:path';
import type { EditorialRuleFile } from '../src/types/editorial.ts';
import {
  classifyGovernanceLayer,
  compareEditorialRules,
  extractMarkdownTitle,
} from '../src/utils/editorialRules.ts';

const ALLOWED_EXTENSIONS = new Set(['.md', '.markdown', '.txt', '.json']);

function collectFilesRecursive(dir: string, rootDir: string, acc: string[]): void {
  if (!fs.existsSync(dir)) return;
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      collectFilesRecursive(fullPath, rootDir, acc);
    } else if (entry.isFile()) {
      const ext = path.extname(entry.name).toLowerCase();
      if (ALLOWED_EXTENSIONS.has(ext)) {
        acc.push(fullPath);
      }
    }
  }
}

export function loadEditorialConstitutionRules(baseDir: string): EditorialRuleFile[] {
  const constitutionDir = path.resolve(baseDir, 'ALGERIA_EDITORIAL_LINE');
  if (!fs.existsSync(constitutionDir)) {
    return [];
  }

  const filePaths: string[] = [];
  collectFilesRecursive(constitutionDir, constitutionDir, filePaths);

  const rules: EditorialRuleFile[] = [];
  for (const fullPath of filePaths) {
    const relativePath = path
      .relative(constitutionDir, fullPath)
      .replace(/\\/g, '/');
    const filename = path.basename(fullPath);
    const content = fs.readFileSync(fullPath, 'utf8');
    if (!content.trim()) continue;

    const stats = fs.statSync(fullPath);
    const { layerId, layerLabel, priority } = classifyGovernanceLayer(relativePath);
    const title = extractMarkdownTitle(content, filename);

    rules.push({
      id: `editorial:${relativePath}`,
      filename,
      relativePath,
      layerId,
      layerLabel,
      priority,
      title,
      content,
      enabled: true,
      isDefault: true,
      updatedAt: stats.mtimeMs,
    });
  }

  rules.sort(compareEditorialRules);

  return rules;
}
