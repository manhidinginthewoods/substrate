import { describe, expect, it } from 'vitest';
import { Rng, deriveSeed, rngFor } from '../../src/engine/prng';

describe('xoshiro128** deterministic PRNG', () => {
  it('replays the same uint32 sequence from the same seed', () => {
    const a = new Rng(42);
    const b = new Rng(42);
    const seqA = Array.from({ length: 64 }, () => a.nextUint32());
    const seqB = Array.from({ length: 64 }, () => b.nextUint32());
    expect(seqA).toEqual(seqB);
    expect(new Set(seqA).size).toBeGreaterThan(60);
    for (const value of seqA) {
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(2 ** 32);
      expect(Number.isInteger(value)).toBe(true);
    }
  });

  it('diverges for different seeds', () => {
    const a = new Rng(1);
    const b = new Rng(2);
    const seqA = Array.from({ length: 16 }, () => a.nextUint32());
    const seqB = Array.from({ length: 16 }, () => b.nextUint32());
    expect(seqA).not.toEqual(seqB);
  });

  it('round-trips its four-word state', () => {
    const a = new Rng(7);
    for (let i = 0; i < 5; i += 1) a.nextUint32();
    const restored = new Rng(a.getState());
    const expected = Array.from({ length: 8 }, () => a.nextUint32());
    const actual = Array.from({ length: 8 }, () => restored.nextUint32());
    expect(actual).toEqual(expected);
  });

  it('derives independent named streams', () => {
    expect(deriveSeed(1, 'market')).not.toBe(deriveSeed(1, 'agents'));
    expect(deriveSeed(1, 'market', 9)).not.toBe(deriveSeed(1, 'market', 10));
    const first = rngFor(9, 3, 'market');
    const second = rngFor(9, 3, 'market');
    expect(Array.from({ length: 8 }, () => first.next())).toEqual(
      Array.from({ length: 8 }, () => second.next()),
    );
  });

  it('is uniform in expectation', () => {
    const rng = new Rng(123);
    let sum = 0;
    const n = 20_000;
    for (let i = 0; i < n; i += 1) sum += rng.next();
    expect(sum / n).toBeCloseTo(0.5, 2);
  });

  it('produces normal samples with sane moments', () => {
    const rng = new Rng(321);
    let sum = 0;
    let sq = 0;
    const n = 10_000;
    for (let i = 0; i < n; i += 1) {
      const x = rng.gauss(0, 1);
      sum += x;
      sq += x * x;
    }
    expect(sum / n).toBeCloseTo(0, 1);
    expect(sq / n).toBeCloseTo(1, 1);
  });

  it('shuffles without losing elements', () => {
    const rng = new Rng(55);
    const items = Array.from({ length: 100 }, (_, i) => i);
    const shuffled = rng.shuffle([...items]);
    expect(shuffled).toHaveLength(100);
    expect([...shuffled].sort((a, b) => a - b)).toEqual(items);
  });
});
