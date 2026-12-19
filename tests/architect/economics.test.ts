import { describe, expect, it } from 'vitest';
import {
  MAX_LEDGER_TOKENS,
  MAX_TURNS,
  MIN_LEDGER_TOKENS,
  MIN_TURNS,
  normalizeEconomicsInput,
  simulateEconomics,
} from '../../src/architect/economics';

describe('context economics', () => {
  it('orders strategies by cost at a real session size', () => {
    const [cached, uncached, rag] = simulateEconomics({ turns: 10, ledgerTokens: 2_000_000, cachedFraction: 0.94 });
    if (!cached || !uncached || !rag) throw new Error('missing strategies');
    expect(rag.costUsd).toBeLessThan(cached.costUsd);
    expect(cached.costUsd).toBeLessThan(uncached.costUsd);
    expect(cached.accuracy).toBeGreaterThan(rag.accuracy);
    expect(cached.accuracy).toBe(uncached.accuracy);
  });

  it('scales linearly with turns', () => {
    const one = simulateEconomics({ turns: 1, ledgerTokens: 1_000_000, cachedFraction: 0.9 });
    const ten = simulateEconomics({ turns: 10, ledgerTokens: 1_000_000, cachedFraction: 0.9 });
    for (let i = 0; i < one.length; i += 1) {
      const a = one[i];
      const b = ten[i];
      if (a && b) expect(b.costUsd).toBeCloseTo(a.costUsd * 10, 8);
    }
  });

  it('prices a nearly fully cached prefix near $0.01/M', () => {
    const [cached] = simulateEconomics({ turns: 1, ledgerTokens: 1_000_000, cachedFraction: 1 });
    expect(cached?.costUsd).toBeLessThan(0.011);
    expect(cached?.costUsd).toBeGreaterThan(0.009);
  });

  it('clamps hostile slider values', () => {
    const normalized = normalizeEconomicsInput({ turns: 99, ledgerTokens: 1, cachedFraction: -1 });
    expect(normalized.turns).toBe(MAX_TURNS);
    expect(normalized.ledgerTokens).toBe(MIN_LEDGER_TOKENS);
    expect(normalized.cachedFraction).toBeGreaterThan(0);
    const low = normalizeEconomicsInput({ turns: 0, ledgerTokens: 99_000_000, cachedFraction: 2 });
    expect(low.turns).toBe(MIN_TURNS);
    expect(low.ledgerTokens).toBe(MAX_LEDGER_TOKENS);
    expect(low.cachedFraction).toBeLessThan(1);
  });

  it('is deterministic and returns exactly three strategies', () => {
    const input = { turns: 7, ledgerTokens: 1_842_610, cachedFraction: 0.93 };
    const a = simulateEconomics(input);
    const b = simulateEconomics(input);
    expect(a).toEqual(b);
    expect(a.map((s) => s.id)).toEqual(['prefix-cached', 'uncached', 'rag-rerank']);
    for (const strategy of a) expect(strategy.costUsd).toBeGreaterThan(0);
  });
});
