import { describe, expect, it } from 'vitest';
import { runShowdownMatrix, showdownToCsv, showdownToMarkdown } from '../../src/engine/ablation';

const result = runShowdownMatrix({
  seed: 3,
  crisisId: 'crisis-1-ghost-slippage',
  targetTokens: 300_000,
  ticks: 30,
});

describe('showdown matrix', () => {
  it('races all six regimes in order', () => {
    expect(result.rows.map((row) => row.regime)).toEqual([
      'window-32k',
      'window-128k',
      'rag-32k',
      'rag-decoys-90',
      'window-512k',
      'savant-full',
    ]);
    expect(result.ledgerTokens).toBeGreaterThan(290_000);
  });

  it('shows visibility growing with the window and full ledger finding everything', () => {
    const byId = new Map(result.rows.map((row) => [row.regime, row]));
    const first = byId.get('window-32k');
    const small = byId.get('window-128k');
    const mid = byId.get('window-512k');
    const full = byId.get('savant-full');
    if (!first || !small || !mid || !full) throw new Error('missing rows');

    expect(first.hopsFound).toBeLessThanOrEqual(small.hopsFound);
    expect(small.hopsFound).toBeLessThanOrEqual(mid.hopsFound);
    expect(full.hopsFound).toBe(full.totalHops);
    expect(small.equityDeltaVs128k).toBe(0);
    const decoy = byId.get('rag-decoys-90');
    expect(decoy?.decoyDensity).toBe(0.9);
  });

  it('formats markdown and CSV exports', () => {
    const csv = showdownToCsv(result);
    expect(csv.split('\n')).toHaveLength(7);
    expect(csv.startsWith('regime,label')).toBe(true);
    expect(csv).toContain('savant-full');

    const markdown = showdownToMarkdown(result);
    expect(markdown).toContain('| Regime | Hops |');
    expect(markdown).toContain('Savant Full Ledger');
    expect(markdown.split('\n')).toHaveLength(8);
  });
});
