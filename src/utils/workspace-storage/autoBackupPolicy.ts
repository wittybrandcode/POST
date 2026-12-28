export const MAX_DAILY_BACKUPS = 7;

/**
 * Strips `.post.json` or `.json` suffix to produce a clean backup base name.
 */
function stripWorkspaceExtension(name: string): string {
  const cleaned = name.trim().replace(/^.*[\\/]/, '');
  if (!cleaned) return 'post-archive';
  return cleaned.replace(/\.post\.json$/i, '').replace(/\.json$/i, '') || 'post-archive';
}

/**
 * Builds a deterministic daily backup filename: `<base>.YYYY-MM-DD.post.json`.
 */
export function buildDailyBackupFilename(baseName: string, date: Date = new Date()): string {
  const stem = stripWorkspaceExtension(baseName);
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  const day = String(date.getUTCDate()).padStart(2, '0');
  return `${stem}.${year}-${month}-${day}.post.json`;
}

/**
 * Returns daily backup filenames that should be removed so only the newest
 * `keepCount` backups (sorted lexicographically by ISO date suffix) remain.
 */
export function selectBackupsToPrune(
  filenames: readonly string[],
  keepCount: number = MAX_DAILY_BACKUPS,
): string[] {
  const safeKeep = Math.max(1, Math.floor(keepCount));
  const dailyPattern = /\.\d{4}-\d{2}-\d{2}\.post\.json$/i;
  const matched = filenames.filter((name) => dailyPattern.test(name));
  if (matched.length <= safeKeep) return [];

  const extractDate = (name: string): string => {
    const m = name.match(/\.(\d{4}-\d{2}-\d{2})\.post\.json$/i);
    return m ? m[1] : '';
  };

  const sortedNewestFirst = [...matched].sort((a, b) => {
    const da = extractDate(a);
    const db = extractDate(b);
    if (da !== db) return db.localeCompare(da);
    return b.localeCompare(a);
  });

  return sortedNewestFirst.slice(safeKeep);
}
