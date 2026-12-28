import type {
  MessageRevision,
  RevisionSourceAction,
} from '../types/editorial';

export interface DiffWordSpan {
  type: 'unchanged' | 'added' | 'removed';
  text: string;
}

export interface DiffLineEntry {
  type: 'unchanged' | 'added' | 'removed';
  oldLineNo: number | null;
  newLineNo: number | null;
  text: string;
  wordSpans?: DiffWordSpan[];
}

export interface TextDiffResult {
  lines: DiffLineEntry[];
  addedLines: number;
  removedLines: number;
  unchangedLines: number;
  hasChanges: boolean;
}

const MAX_DIFF_LINES = 600;
const MAX_DIFF_WORDS = 350;

function computeLcsPairs(a: string[], b: string[]): Array<[number, number]> {
  const m = a.length;
  const n = b.length;
  if (m === 0 || n === 0) return [];

  // Guard quadratic DP size on unusually huge inputs
  if (m * n > 200_000) {
    const pairs: Array<[number, number]> = [];
    let jCursor = 0;
    for (let i = 0; i < m && jCursor < n; i += 1) {
      const found = b.indexOf(a[i], jCursor);
      if (found !== -1) {
        pairs.push([i, found]);
        jCursor = found + 1;
      }
    }
    return pairs;
  }

  const dp: Uint16Array[] = Array.from(
    { length: m + 1 },
    () => new Uint16Array(n + 1),
  );

  for (let i = m - 1; i >= 0; i -= 1) {
    for (let j = n - 1; j >= 0; j -= 1) {
      if (a[i] === b[j]) {
        dp[i][j] = dp[i + 1][j + 1] + 1;
      } else {
        dp[i][j] = dp[i + 1][j] >= dp[i][j + 1] ? dp[i + 1][j] : dp[i][j + 1];
      }
    }
  }

  const pairs: Array<[number, number]> = [];
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (a[i] === b[j]) {
      pairs.push([i, j]);
      i += 1;
      j += 1;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      i += 1;
    } else {
      j += 1;
    }
  }
  return pairs;
}

function tokenizeArabicAndSpace(text: string): string[] {
  return text.split(/(\s+)/).filter((part) => part.length > 0);
}

export function computeInlineWordDiff(
  oldLine: string,
  newLine: string,
): { oldSpans: DiffWordSpan[]; newSpans: DiffWordSpan[] } {
  const oldTokens = tokenizeArabicAndSpace(oldLine).slice(0, MAX_DIFF_WORDS);
  const newTokens = tokenizeArabicAndSpace(newLine).slice(0, MAX_DIFF_WORDS);
  const pairs = computeLcsPairs(oldTokens, newTokens);

  const oldSpans: DiffWordSpan[] = [];
  const newSpans: DiffWordSpan[] = [];

  let i = 0;
  let j = 0;

  const pushSpan = (
    target: DiffWordSpan[],
    type: DiffWordSpan['type'],
    text: string,
  ) => {
    const prev = target[target.length - 1];
    if (prev && prev.type === type) {
      prev.text += text;
    } else {
      target.push({ type, text });
    }
  };

  for (const [matchI, matchJ] of pairs) {
    while (i < matchI) {
      pushSpan(oldSpans, 'removed', oldTokens[i]);
      i += 1;
    }
    while (j < matchJ) {
      pushSpan(newSpans, 'added', newTokens[j]);
      j += 1;
    }
    pushSpan(oldSpans, 'unchanged', oldTokens[matchI]);
    pushSpan(newSpans, 'unchanged', newTokens[matchJ]);
    i += 1;
    j += 1;
  }

  while (i < oldTokens.length) {
    pushSpan(oldSpans, 'removed', oldTokens[i]);
    i += 1;
  }
  while (j < newTokens.length) {
    pushSpan(newSpans, 'added', newTokens[j]);
    j += 1;
  }

  return { oldSpans, newSpans };
}

export function computeLineDiff(
  oldText: string,
  newText: string,
): TextDiffResult {
  const normalizedOld = oldText.replace(/\r\n/g, '\n');
  const normalizedNew = newText.replace(/\r\n/g, '\n');

  const oldLines = normalizedOld.split('\n').slice(0, MAX_DIFF_LINES);
  const newLines = normalizedNew.split('\n').slice(0, MAX_DIFF_LINES);

  const pairs = computeLcsPairs(oldLines, newLines);
  const rawEntries: DiffLineEntry[] = [];

  let i = 0;
  let j = 0;

  for (const [matchI, matchJ] of pairs) {
    const removedBlock: DiffLineEntry[] = [];
    const addedBlock: DiffLineEntry[] = [];

    while (i < matchI) {
      removedBlock.push({
        type: 'removed',
        oldLineNo: i + 1,
        newLineNo: null,
        text: oldLines[i],
      });
      i += 1;
    }
    while (j < matchJ) {
      addedBlock.push({
        type: 'added',
        oldLineNo: null,
        newLineNo: j + 1,
        text: newLines[j],
      });
      j += 1;
    }

    // Attach inline Arabic word spans when 1:1 or N:N paired lines changed
    const pairCount = Math.min(removedBlock.length, addedBlock.length);
    for (let k = 0; k < pairCount; k += 1) {
      const { oldSpans, newSpans } = computeInlineWordDiff(
        removedBlock[k].text,
        addedBlock[k].text,
      );
      removedBlock[k].wordSpans = oldSpans;
      addedBlock[k].wordSpans = newSpans;
    }

    rawEntries.push(...removedBlock, ...addedBlock);

    rawEntries.push({
      type: 'unchanged',
      oldLineNo: matchI + 1,
      newLineNo: matchJ + 1,
      text: oldLines[matchI],
    });
    i += 1;
    j += 1;
  }

  const tailRemoved: DiffLineEntry[] = [];
  const tailAdded: DiffLineEntry[] = [];
  while (i < oldLines.length) {
    tailRemoved.push({
      type: 'removed',
      oldLineNo: i + 1,
      newLineNo: null,
      text: oldLines[i],
    });
    i += 1;
  }
  while (j < newLines.length) {
    tailAdded.push({
      type: 'added',
      oldLineNo: null,
      newLineNo: j + 1,
      text: newLines[j],
    });
    j += 1;
  }
  const tailPairs = Math.min(tailRemoved.length, tailAdded.length);
  for (let k = 0; k < tailPairs; k += 1) {
    const { oldSpans, newSpans } = computeInlineWordDiff(
      tailRemoved[k].text,
      tailAdded[k].text,
    );
    tailRemoved[k].wordSpans = oldSpans;
    tailAdded[k].wordSpans = newSpans;
  }
  rawEntries.push(...tailRemoved, ...tailAdded);

  let addedLines = 0;
  let removedLines = 0;
  let unchangedLines = 0;
  for (const entry of rawEntries) {
    if (entry.type === 'added') addedLines += 1;
    else if (entry.type === 'removed') removedLines += 1;
    else unchangedLines += 1;
  }

  return {
    lines: rawEntries,
    addedLines,
    removedLines,
    unchangedLines,
    hasChanges: addedLines > 0 || removedLines > 0,
  };
}

export function formatRevisionActionLabelAr(
  action: RevisionSourceAction,
): string {
  switch (action) {
    case 'initial':
      return 'المسودة الأولية';
    case 'auto_fix':
      return 'إصلاح معجمي آلي (2.3A)';
    case 'inline_lint':
      return 'تصويب مباشر داخل المتن';
    case 'partial_rewrite':
      return 'تعديل جزئي لفقرة';
    case 'batch_repair':
      return 'إصلاح دفعي للملاحظات';
    case 'manual_edit':
      return 'تعديل يدوي في المحرر';
    case 'headline_swap':
      return 'اعتماد عنوان بديل (2.2)';
    case 'correction_53':
      return 'إدراج بيان تصحيح (5.3)';
    case 'restore':
      return 'استعادة نسخة سابقة';
    default:
      return 'نسخة معدلة';
  }
}

const MAX_REVISIONS_PER_MESSAGE = 20;

export function appendRevisionSnapshot(
  existing: MessageRevision[] | undefined,
  params: {
    previousText?: string;
    nextText: string;
    action: RevisionSourceAction;
    labelAr?: string;
    now?: number;
  },
): MessageRevision[] {
  const now = params.now ?? Date.now();
  const list: MessageRevision[] = existing ? [...existing] : [];

  // Ensure initial draft is preserved before the first modification
  if (
    list.length === 0 &&
    params.action !== 'initial' &&
    params.previousText &&
    params.previousText.trim().length > 0
  ) {
    list.push({
      id: `rev-${now - 1}-init`,
      labelAr: formatRevisionActionLabelAr('initial'),
      text: params.previousText,
      createdAt: now - 1,
      action: 'initial',
    });
  }

  const last = list[list.length - 1];
  if (last && last.text === params.nextText) {
    return list;
  }

  const labelAr =
    params.labelAr?.trim() || formatRevisionActionLabelAr(params.action);
  list.push({
    id: `rev-${now}-${Math.random().toString(36).slice(2, 6)}`,
    labelAr,
    text: params.nextText,
    createdAt: now,
    action: params.action,
  });

  if (list.length <= MAX_REVISIONS_PER_MESSAGE) {
    return list;
  }
  // Always keep the initial draft + latest (MAX - 1) revisions
  return [list[0], ...list.slice(-(MAX_REVISIONS_PER_MESSAGE - 1))];
}
