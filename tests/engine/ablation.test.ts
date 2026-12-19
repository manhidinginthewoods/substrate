import { describe, expect, it } from 'vitest';
import {
  RAG_BUDGET_TOKENS,
  buildScalpelCurve,
  evaluateAccess,
  retrieveTopK,
  runAblation,
} from '../../src/engine/ablation';
import { generateWorldLedger } from '../../src/engine/haystack';

describe('Context Ablation Arena', () => {
  it('runs three regimes on one crisis and rewards the full ledger', () => {
    const result = runAblation({
      seed: 4242,
      crisisId: 'crisis-1-ghost-slippage',
      targetTokens: 700_000,
      ticks: 240,
    });
    const byRegime = new Map(result.runs.map((r) => [r.regime, r]));
    const full = byRegime.get('full-ledger');
    const truncated = byRegime.get('truncated-128k');
    const rag = byRegime.get('rag-topk');
    expect(full).toBeDefined();
    expect(truncated).toBeDefined();
    expect(rag).toBeDefined();
    if (!full || !truncated || !rag) return;

    expect(result.ledgerTokens).toBeGreaterThan(600_000);
    expect(full.hopsFound).toBe(result.hopsTotal);
    expect(truncated.hopsFound).toBeLessThan(full.hopsFound);
    expect(rag.hopsFound).toBeLessThanOrEqual(full.hopsFound);
    expect(full.compilePass).toBe(true);
    expect(full.report.samples.length).toBeGreaterThan(10);
    expect(full.finalEquity).toBeGreaterThan(truncated.finalEquity);
  });

  it('is deterministic across runs', () => {
    const options = { seed: 99, crisisId: 'crisis-2-phantom-megawatt' as const, targetTokens: 200_000, ticks: 90 };
    const first = runAblation(options);
    const second = runAblation(options);
    expect(first.runs.map((r) => [r.regime, r.hopsFound, r.finalEquity, r.peakAuditHeat]))
      .toEqual(second.runs.map((r) => [r.regime, r.hopsFound, r.finalEquity, r.peakAuditHeat]));
  });

  it('retrieves a bounded, relevant snippet set', () => {
    const ledger = generateWorldLedger({
      seed: 7,
      crisisId: 'crisis-1-ghost-slippage',
      targetTokens: 100_000,
    });
    const retrieved = retrieveTopK(ledger, 'Virginia power heat relay latency');
    expect(Array.isArray(retrieved)).toBe(true);
    expect(retrieved.reduce((sum, r) => sum + r.tokens, 0)).toBeLessThanOrEqual(RAG_BUDGET_TOKENS);
    for (let i = 1; i < retrieved.length; i += 1) {
      const prev = retrieved[i - 1];
      const cur = retrieved[i];
      if (prev && cur) expect(prev.score).toBeGreaterThanOrEqual(cur.score);
    }
  });

  it('sweeps context size and exposes the phase transition', () => {    const curve = buildScalpelCurve({
      seed: 5,
      crisisId: 'crisis-1-ghost-slippage',
      targetTokens: 400_000,
      ticks: 60,
      windows: [32_768, 131_072, 262_144, 393_216, 524_288],
    });
    expect(curve.points).toHaveLength(5);
    const first = curve.points[0];
    const last = curve.points[curve.points.length - 1];
    expect(first?.hopsVisible).toBe(0);
    expect(last?.hopsVisible).toBe(first?.totalHops ?? 0);
    for (let i = 1; i < curve.points.length; i += 1) {
      const prev = curve.points[i - 1];
      const cur = curve.points[i];
      if (prev && cur) expect(cur.hopsVisible).toBeGreaterThanOrEqual(prev.hopsVisible);
    }
    // The full-window patch must beat the blind window.
    expect(last?.equity).toBeGreaterThan(first?.equity ?? 0);
  });

  it('gives each regime exactly its window of visibility', () => {
    const ledger = generateWorldLedger({
      seed: 3,
      crisisId: 'crisis-1-ghost-slippage',
      targetTokens: 1_000_000,
    });
    const truncated = evaluateAccess(ledger, 'truncated-128k', ledger.chain.symptom);
    expect(truncated.windowStart).toBe(ledger.totalTokens - 128 * 1024);
    const full = evaluateAccess(ledger, 'full-ledger', ledger.chain.symptom);
    expect(full.hopsFound).toHaveLength(ledger.chain.hops.length);
    expect(full.retrievedIds).toHaveLength(ledger.entries.length);
  });

  it('exposes hop visibility, the 128K window and RAG hit offsets for the timeline', () => {
    const result = runAblation({
      seed: 11,
      crisisId: 'crisis-1-ghost-slippage',
      targetTokens: 700_000,
      ticks: 30,
    });
    expect(result.hops).toHaveLength(result.hopsTotal);
    for (const hop of result.hops) {
      expect(hop.foundBy.fullLedger).toBe(true);
      expect(hop.tokenOffset).toBeGreaterThanOrEqual(0);
      expect(hop.tokenOffset).toBeLessThan(result.ledgerTokens);
      expect(hop.logId.length).toBeGreaterThan(0);
      expect(hop.stream.length).toBeGreaterThan(0);
    }
    expect(result.truncatedWindowStart).toBe(result.ledgerTokens - 128 * 1024);
    expect(result.truncatedWindowStart).toBeGreaterThan(0);
    // At 700K every Crisis 1 hop is buried before the 128K tail window.
    expect(result.hops.every((hop) => !hop.foundBy.truncated128k)).toBe(true);
    // Zero-overlap design: RAG cannot follow the causal chain. It may surface
    // at most one hop by incidental boilerplate overlap, never the whole join.
    expect(result.hops.filter((hop) => hop.foundBy.ragTopK).length).toBeLessThanOrEqual(1);
    expect(result.hops.filter((hop) => !hop.foundBy.ragTopK).length).toBeGreaterThanOrEqual(3);

    expect(result.ragHitOffsets.length).toBeGreaterThanOrEqual(0);
    expect([...result.ragHitOffsets].sort((a, b) => a - b)).toEqual(result.ragHitOffsets);
    expect(new Set(result.ragHitOffsets).size).toBe(result.ragHitOffsets.length);
    for (const offset of result.ragHitOffsets) {
      expect(offset).toBeGreaterThanOrEqual(0);
      expect(offset).toBeLessThan(result.ledgerTokens);
    }

    // A generic keyword query does retrieve entries, and the offsets stay clean.
    const keyworded = runAblation({
      seed: 11,
      crisisId: 'crisis-1-ghost-slippage',
      targetTokens: 700_000,
      ticks: 10,
      query: 'power thermal calibration order latency',
    });
    expect(keyworded.ragHitOffsets.length).toBeGreaterThan(0);
    expect(new Set(keyworded.ragHitOffsets).size).toBe(keyworded.ragHitOffsets.length);
    expect([...keyworded.ragHitOffsets].sort((a, b) => a - b)).toEqual(keyworded.ragHitOffsets);
  });

  it('lets decoys hijack RAG without hiding hops from the full ledger', () => {
    const clean = runAblation({ seed: 21, crisisId: 'crisis-1-ghost-slippage', targetTokens: 400_000, ticks: 20 });
    const explicitZero = runAblation({
      seed: 21,
      crisisId: 'crisis-1-ghost-slippage',
      targetTokens: 400_000,
      ticks: 20,
      decoyDensity: 0,
    });
    expect(explicitZero.ragHitOffsets).toEqual(clean.ragHitOffsets);
    expect(explicitZero.runs.map((run) => [run.regime, run.finalEquity, run.hopsFound])).toEqual(
      clean.runs.map((run) => [run.regime, run.finalEquity, run.hopsFound]),
    );
    expect(explicitZero.decoyHitRatio).toBe(0);

    const poisoned = runAblation({
      seed: 21,
      crisisId: 'crisis-1-ghost-slippage',
      targetTokens: 400_000,
      ticks: 20,
      decoyDensity: 0.9,
    });
    expect(poisoned.decoyDensity).toBe(0.9);
    expect(poisoned.decoyHitRatio).toBeGreaterThan(0.5);
    const full = poisoned.runs.find((run) => run.regime === 'full-ledger');
    expect(full?.hopsFound).toBe(poisoned.hopsTotal);
    const rag = poisoned.runs.find((run) => run.regime === 'rag-topk');
    const cleanRag = clean.runs.find((run) => run.regime === 'rag-topk');
    expect(rag?.hopsFound ?? 0).toBeLessThanOrEqual(cleanRag?.hopsFound ?? 0);
  });
});
