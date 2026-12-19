// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import { tickDelayMs, useSimScheduler } from '../../src/ui/useSimScheduler';
import type { SimSpeed } from '../../src/ui/useSimScheduler';

afterEach(() => {
  vi.useRealTimers();
});

describe('tickDelayMs', () => {
  it('maps the four speeds to delays', () => {
    expect(tickDelayMs(0)).toBeNull();
    expect(tickDelayMs(1)).toBe(600);
    expect(tickDelayMs(5)).toBe(120);
    expect(tickDelayMs(20)).toBe(40);
  });
});

describe('useSimScheduler', () => {
  it('never overlaps ticks and stops completely at 0x', async () => {
    vi.useFakeTimers();
    const resolvers: Array<() => void> = [];
    const tick = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          resolvers.push(resolve);
        }),
    );

    const { rerender } = renderHook(
      ({ speed }: { speed: SimSpeed }) => useSimScheduler(true, speed, tick),
      { initialProps: { speed: 1 as SimSpeed } },
    );

    await vi.advanceTimersByTimeAsync(600);
    expect(tick).toHaveBeenCalledTimes(1);

    // The first tick is still pending: no second call may be queued.
    await vi.advanceTimersByTimeAsync(3_000);
    expect(tick).toHaveBeenCalledTimes(1);

    resolvers[0]?.();
    await vi.advanceTimersByTimeAsync(600);
    expect(tick).toHaveBeenCalledTimes(2);

    rerender({ speed: 0 });
    resolvers[1]?.();
    await vi.advanceTimersByTimeAsync(5_000);
    expect(tick).toHaveBeenCalledTimes(2);
  });

  it('runs faster at higher speeds', async () => {
    vi.useFakeTimers();
    const tick = vi.fn(async () => {});
    renderHook(() => useSimScheduler(true, 5, tick));
    await vi.advanceTimersByTimeAsync(240);
    expect(tick).toHaveBeenCalledTimes(2);
  });

  it('does not schedule when disabled', async () => {
    vi.useFakeTimers();
    const tick = vi.fn(async () => {});
    renderHook(() => useSimScheduler(false, 1, tick));
    await vi.advanceTimersByTimeAsync(2_000);
    expect(tick).not.toHaveBeenCalled();
  });
});
