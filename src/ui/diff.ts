/**
 * Minimal line diff for patch review.
 *
 * Classic LCS over lines, capped so a hostile multi-megabyte patch cannot
 * freeze the console. Falls back to a coarse remove-all/add-all diff past the
 * cap. Pure and DOM-free.
 */

export type DiffLineKind = 'add' | 'remove' | 'context';

export interface DiffLine {
  kind: DiffLineKind;
  text: string;
  oldLine: number | null;
  newLine: number | null;
}

export interface DiffSummary {
  added: number;
  removed: number;
  lines: DiffLine[];
}

const MAX_LINES = 1200;

function splitLines(text: string): string[] {
  return text.length === 0 ? [] : text.split('\n');
}

export function unifiedDiff(oldText: string, newText: string): DiffSummary {
  const a = splitLines(oldText);
  const b = splitLines(newText);

  if (a.length > MAX_LINES || b.length > MAX_LINES) {
    const lines: DiffLine[] = [
      ...a.map((text, i): DiffLine => ({ kind: 'remove', text, oldLine: i + 1, newLine: null })),
      ...b.map((text, j): DiffLine => ({ kind: 'add', text, oldLine: null, newLine: j + 1 })),
    ];
    return { added: b.length, removed: a.length, lines };
  }

  // dp[i][j] = LCS length of a[i:] and b[j:]
  const dp: number[][] = Array.from({ length: a.length + 1 }, () =>
    new Array<number>(b.length + 1).fill(0),
  );
  for (let i = a.length - 1; i >= 0; i -= 1) {
    for (let j = b.length - 1; j >= 0; j -= 1) {
      const row = dp[i];
      const below = dp[i + 1];
      if (!row || !below) continue;
      row[j] = a[i] === b[j] ? (below[j + 1] ?? 0) + 1 : Math.max(below[j] ?? 0, row[j + 1] ?? 0);
    }
  }

  const lines: DiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      lines.push({ kind: 'context', text: a[i] ?? '', oldLine: i + 1, newLine: j + 1 });
      i += 1;
      j += 1;
    } else if ((dp[i + 1]?.[j] ?? 0) >= (dp[i]?.[j + 1] ?? 0)) {
      lines.push({ kind: 'remove', text: a[i] ?? '', oldLine: i + 1, newLine: null });
      i += 1;
    } else {
      lines.push({ kind: 'add', text: b[j] ?? '', oldLine: null, newLine: j + 1 });
      j += 1;
    }
  }
  while (i < a.length) {
    lines.push({ kind: 'remove', text: a[i] ?? '', oldLine: i + 1, newLine: null });
    i += 1;
  }
  while (j < b.length) {
    lines.push({ kind: 'add', text: b[j] ?? '', oldLine: null, newLine: j + 1 });
    j += 1;
  }

  let added = 0;
  let removed = 0;
  for (const line of lines) {
    if (line.kind === 'add') added += 1;
    else if (line.kind === 'remove') removed += 1;
  }
  return { added, removed, lines };
}
