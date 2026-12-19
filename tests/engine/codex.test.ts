import { describe, expect, it } from 'vitest';
import {
  CODEX_ENTRIES,
  codexEntry,
  codexProgress,
  unlockedCodexIds,
} from '../../src/engine/codex';
import type { CodexContext } from '../../src/engine/codex';

const base: CodexContext = {
  era: 'era-1',
  clearedActs: [],
  rivalsSeen: [],
  doctrinesSeen: [],
  darkClustersRevealed: 0,
  echoFragments: 0,
};

describe('codex', () => {
  it('defines 20 unique entries across the four categories', () => {
    expect(CODEX_ENTRIES).toHaveLength(20);
    expect(new Set(CODEX_ENTRIES.map((entry) => entry.id)).size).toBe(20);
    const counts = CODEX_ENTRIES.reduce<Record<string, number>>((acc, entry) => {
      acc[entry.category] = (acc[entry.category] ?? 0) + 1;
      return acc;
    }, {});
    expect(counts).toEqual({ eras: 5, rivals: 6, doctrines: 4, phenomena: 5 });
    for (const entry of CODEX_ENTRIES) {
      expect(entry.lore.length).toBeGreaterThan(80);
      expect(entry.unlockHint.length).toBeGreaterThan(5);
    }
    expect(codexEntry('era-1')?.title).toContain('Era I');
  });

  it('unlocks era entries up to the current era', () => {
    expect(unlockedCodexIds(base)).toEqual(['era-1']);
    const era3 = unlockedCodexIds({ ...base, era: 'era-3' });
    expect(era3).toEqual(['era-1', 'era-2', 'era-3']);
  });

  it('unlocks rivals, doctrines and phenomena from real progression', () => {
    const unlocked = unlockedCodexIds({
      ...base,
      rivalsSeen: ['kestrel', 'aetheris'],
      doctrinesSeen: ['open-commons'],
      clearedActs: ['crisis-1-ghost-slippage'],
    });
    expect(unlocked).toContain('rival-kestrel');
    expect(unlocked).toContain('rival-aetheris');
    expect(unlocked).toContain('doctrine-open-commons');
    expect(unlocked).toContain('phenomenon-crisis-1');
    expect(unlocked).not.toContain('phenomenon-crisis-2');
  });

  it('reveals ECHO-0 and dark-fiber lore from their signals', () => {
    const echo = unlockedCodexIds({ ...base, echoFragments: 1 });
    expect(echo).toContain('rival-echo-0');
    expect(echo).toContain('phenomenon-crisis-5');
    const dark = unlockedCodexIds({ ...base, darkClustersRevealed: 1 });
    expect(dark).toContain('rival-black-fiber');
    expect(dark).toContain('phenomenon-crisis-4');
  });

  it('counts progress per category', () => {
    const progress = codexProgress(['era-1', 'era-2', 'rival-kestrel']);
    expect(progress.unlocked).toBe(3);
    expect(progress.total).toBe(20);
    expect(progress.byCategory.eras).toEqual({ unlocked: 2, total: 5 });
    expect(progress.byCategory.rivals).toEqual({ unlocked: 1, total: 6 });
    expect(progress.byCategory.doctrines).toEqual({ unlocked: 0, total: 4 });
    expect(codexProgress([]).unlocked).toBe(0);
  });
});
