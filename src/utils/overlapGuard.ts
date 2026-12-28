export interface OverlapSource {
  id: string;
  label: string;
  text: string;
}

export interface OverlapMatch {
  sourceId: string;
  sourceLabel: string;
  phrase: string;
  wordCount: number;
}

export interface OverlapReport {
  hasRisk: boolean;
  matchCount: number;
  matches: OverlapMatch[];
}

function tokenizeWords(raw: string): string[] {
  return raw
    .replace(/[\u064B-\u065F\u0670]/g, '') // strip Arabic diacritics
    .replace(/[^\p{L}\p{N}\s]+/gu, ' ')
    .toLowerCase()
    .split(/\s+/)
    .filter((w) => w.length > 0);
}

/**
 * Checks whether a draft repeats long verbatim word sequences (>= minPhraseWords)
 * from fetched source snippets without editorial paraphrasing.
 */
export function computeSourceOverlap(
  draftText: string,
  sources: OverlapSource[],
  minPhraseWords = 10,
): OverlapReport {
  const threshold = Math.max(6, Math.min(30, minPhraseWords));
  const draftWords = tokenizeWords(draftText);
  if (draftWords.length < threshold || sources.length === 0) {
    return { hasRisk: false, matchCount: 0, matches: [] };
  }

  const draftShingles = new Set<string>();
  for (let i = 0; i <= draftWords.length - threshold; i += 1) {
    draftShingles.add(draftWords.slice(i, i + threshold).join(' '));
  }

  const matches: OverlapMatch[] = [];
  const seenPhrases = new Set<string>();

  for (const source of sources) {
    const srcWords = tokenizeWords(source.text);
    if (srcWords.length < threshold) continue;

    let i = 0;
    while (i <= srcWords.length - threshold) {
      const shingle = srcWords.slice(i, i + threshold).join(' ');
      if (draftShingles.has(shingle)) {
        // Expand match greedily to capture the full copied span
        let end = i + threshold;
        while (
          end < srcWords.length &&
          draftShingles.has(srcWords.slice(end - threshold + 1, end + 1).join(' '))
        ) {
          end += 1;
        }
        const phrase = srcWords.slice(i, end).join(' ');
        if (!seenPhrases.has(phrase)) {
          seenPhrases.add(phrase);
          matches.push({
            sourceId: source.id,
            sourceLabel: source.label,
            phrase,
            wordCount: end - i,
          });
        }
        i = end;
      } else {
        i += 1;
      }
    }
  }

  return {
    hasRisk: matches.length > 0,
    matchCount: matches.length,
    matches: matches.slice(0, 10),
  };
}
