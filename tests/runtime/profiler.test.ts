import { describe, expect, it } from 'vitest';
import { createProfiler } from '../../src/runtime/profiler';

function fakeClock(start = 0): { clock: () => number; advance: (ms: number) => void } {
  let current = start;
  return {
    clock: () => current,
    advance: (ms: number) => {
      current += ms;
    },
  };
}

function must<T>(value: T | null): T {
  if (value === null) throw new Error('expected a non-null value');
  return value;
}

describe('script profiler', () => {
  it('captures spans with the injected clock', () => {
    const { clock, advance } = fakeClock(100);
    const profiler = createProfiler(clock);

    profiler.beginScript('alpha');
    advance(10);
    const result = profiler.measure(
      'hot-loop',
      () => {
        advance(25);
        return 'ok';
      },
      { flops: 1_000, vramGB: 4 },
    );
    expect(result).toBe('ok');
    profiler.sampleEventLoopLag(0, 50); // lag 50 -> EMA 10
    advance(5);

    const profile = must(profiler.endScript('alpha'));
    expect(profile.script).toBe('alpha');
    expect(profile.spans).toEqual([
      { name: 'hot-loop', script: 'alpha', startMs: 110, durationMs: 25, flops: 1_000, vramGB: 4 },
    ]);
    expect(profile.totalFlops).toBe(1_000);
    expect(profile.peakVramGB).toBe(4);
    expect(profile.totalDurationMs).toBe(25);
    expect(profile.eventLoopLagMs).toBeCloseTo(10, 10);
    expect(profile.roiPerHour).toBe(0);
  });

  it('attaches spans to the innermost active script', () => {
    const { clock, advance } = fakeClock();
    const profiler = createProfiler(clock);

    profiler.beginScript('outer');
    profiler.measure('outer-before', () => advance(1), { flops: 1 });
    profiler.beginScript('inner');
    profiler.measure('inner-work', () => advance(2), { flops: 2 });
    const inner = must(profiler.endScript('inner'));
    profiler.measure('outer-after', () => advance(3), { flops: 3 });
    const outer = must(profiler.endScript('outer'));

    expect(inner.spans.map((span) => span.name)).toEqual(['inner-work']);
    expect(inner.spans.every((span) => span.script === 'inner')).toBe(true);
    expect(inner.totalFlops).toBe(2);
    expect(outer.spans.map((span) => span.name)).toEqual(['outer-before', 'outer-after']);
    expect(outer.spans.every((span) => span.script === 'outer')).toBe(true);
    expect(outer.totalFlops).toBe(4);
  });

  it('buckets spans under __global__ when no script is active', () => {
    const { clock } = fakeClock();
    const profiler = createProfiler(clock);

    profiler.measure('idle-work', () => 1, { flops: 7 });

    const rows = profiler.flamegraph();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ script: '__global__', spans: 1, flops: 7 });
  });

  it('rethrows errors from measure but still records the span', () => {
    const { clock, advance } = fakeClock();
    const profiler = createProfiler(clock);

    profiler.beginScript('risk');
    expect(() =>
      profiler.measure(
        'explode',
        () => {
          advance(4);
          throw new Error('boom');
        },
        { flops: 9, vramGB: 1 },
      ),
    ).toThrow('boom');

    const profile = must(profiler.endScript('risk'));
    expect(profile.spans).toHaveLength(1);
    expect(profile.spans[0]).toMatchObject({
      name: 'explode',
      script: 'risk',
      durationMs: 4,
      flops: 9,
      vramGB: 1,
    });
    expect(profile.totalFlops).toBe(9);
    expect(profile.peakVramGB).toBe(1);
  });

  it('aggregates totals and peak vram across spans', () => {
    const { clock, advance } = fakeClock();
    const profiler = createProfiler(clock);

    profiler.beginScript('s');
    profiler.measure('a', () => advance(2), { flops: 10, vramGB: 3 });
    profiler.measure('b', () => advance(5), { flops: 4, vramGB: 8 });
    profiler.measure('c', () => advance(1));

    const profile = must(profiler.endScript('s'));
    expect(profile.spans).toHaveLength(3);
    expect(profile.totalFlops).toBe(14);
    expect(profile.peakVramGB).toBe(8);
    expect(profile.totalDurationMs).toBe(8);
    expect(profile.spans[2]).toMatchObject({ flops: 0, vramGB: 0 });
  });

  it('feeds event-loop lag through an alpha-0.2 EMA', () => {
    const profiler = createProfiler(() => 0);
    expect(profiler.eventLoopLagMs()).toBe(0);

    profiler.sampleEventLoopLag(10, 20); // lag 10 -> 2
    expect(profiler.eventLoopLagMs()).toBeCloseTo(2, 10);

    profiler.sampleEventLoopLag(10, 15); // lag 5 -> 2.6
    expect(profiler.eventLoopLagMs()).toBeCloseTo(2.6, 10);

    profiler.sampleEventLoopLag(10, 5); // lag clamped to 0 -> 2.08
    expect(profiler.eventLoopLagMs()).toBeCloseTo(2.08, 10);

    profiler.sampleEventLoopLag(10, Number.NaN);
    profiler.sampleEventLoopLag(10, Number.POSITIVE_INFINITY);
    profiler.sampleEventLoopLag(10, -3);
    expect(profiler.eventLoopLagMs()).toBeCloseTo(2.08, 10);
  });

  it('computes ROI as (revenue - cost) / max(1, cost)', () => {
    const profiler = createProfiler(() => 0);
    profiler.recordRoi('alpha', 120, 40);
    profiler.recordRoi('beta', 50, 0);
    profiler.recordRoi('gamma', 10, 25);

    profiler.beginScript('alpha');
    expect(must(profiler.endScript('alpha')).roiPerHour).toBe(2);

    profiler.beginScript('beta');
    expect(must(profiler.endScript('beta')).roiPerHour).toBe(50);

    profiler.beginScript('gamma');
    expect(must(profiler.endScript('gamma')).roiPerHour).toBe(-0.6);

    profiler.beginScript('unknown');
    expect(must(profiler.endScript('unknown')).roiPerHour).toBe(0);
  });

  it('aggregates the flamegraph per script and sorts by flops then script', () => {
    const { clock, advance } = fakeClock();
    const profiler = createProfiler(clock);

    profiler.beginScript('beta');
    profiler.measure('b1', () => advance(1), { flops: 4, vramGB: 2 });
    profiler.measure('b2', () => advance(2), { flops: 6, vramGB: 5 });
    profiler.endScript('beta');

    profiler.beginScript('alpha');
    profiler.measure('a1', () => advance(3), { flops: 10, vramGB: 1 });
    profiler.endScript('alpha');

    profiler.beginScript('gamma');
    profiler.measure('g1', () => advance(4), { flops: 50, vramGB: 3 });
    profiler.endScript('gamma');
    profiler.recordRoi('gamma', 90, 30);

    const rows = profiler.flamegraph();
    expect(rows.map((row) => row.script)).toEqual(['gamma', 'alpha', 'beta']);
    expect(rows[0]).toEqual({
      script: 'gamma',
      spans: 1,
      flops: 50,
      peakVramGB: 3,
      durationMs: 4,
      roiPerHour: 2,
    });
    expect(rows[2]).toEqual({
      script: 'beta',
      spans: 2,
      flops: 10,
      peakVramGB: 5,
      durationMs: 3,
      roiPerHour: 0,
    });

    // A later run of the same script merges into the existing row.
    profiler.beginScript('beta');
    profiler.measure('b3', () => advance(1), { flops: 1 });
    profiler.endScript('beta');
    expect(profiler.flamegraph().find((row) => row.script === 'beta')).toMatchObject({
      spans: 3,
      flops: 11,
    });
  });

  it('returns null from endScript when there is no matching begin', () => {
    const profiler = createProfiler(() => 0);
    expect(profiler.endScript('ghost')).toBeNull();

    profiler.beginScript('outer');
    expect(profiler.endScript('other')).toBeNull();

    // The failed end did not pop the outer frame.
    profiler.measure('still-nested', () => 0);
    expect(must(profiler.endScript('outer')).spans.map((span) => span.name)).toEqual([
      'still-nested',
    ]);
  });

  it('clears all state on reset', () => {
    const { clock, advance } = fakeClock();
    const profiler = createProfiler(clock);

    profiler.beginScript('alpha');
    profiler.measure('work', () => advance(2), { flops: 5, vramGB: 1 });
    profiler.sampleEventLoopLag(0, 10);
    profiler.recordRoi('alpha', 10, 5);

    profiler.reset();

    expect(profiler.eventLoopLagMs()).toBe(0);
    expect(profiler.flamegraph()).toEqual([]);
    expect(profiler.endScript('alpha')).toBeNull();

    profiler.beginScript('alpha');
    expect(must(profiler.endScript('alpha')).roiPerHour).toBe(0);
  });

  it('defaults to performance.now', () => {
    const profiler = createProfiler();
    profiler.beginScript('real');
    profiler.measure('noop', () => 0);
    const profile = must(profiler.endScript('real'));
    expect(profile.spans).toHaveLength(1);
    expect(profile.spans[0]?.durationMs).toBeGreaterThanOrEqual(0);
  });
});
