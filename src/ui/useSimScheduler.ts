/**
 * Simulation clock.
 *
 * A recursive, non-overlapping scheduler: the next tick is only queued after
 * the previous one resolves, so a slow worker can never pile up concurrent
 * calls. Speed 0 stops the clock entirely.
 */

import { useEffect } from 'react';

export type SimSpeed = 0 | 1 | 5 | 20;

/** Milliseconds between ticks, or null when paused. 20x is floored at 40ms. */
export function tickDelayMs(speed: SimSpeed): number | null {
  if (speed === 0) return null;
  return Math.max(40, 600 / speed);
}

export function useSimScheduler(enabled: boolean, speed: SimSpeed, tick: () => Promise<void>): void {
  useEffect(() => {
    if (!enabled || speed === 0) return;
    let cancelled = false;
    let handle: ReturnType<typeof setTimeout> | undefined;
    const delay = Math.max(40, 600 / speed);
    const loop = async (): Promise<void> => {
      if (cancelled) return;
      await tick();
      if (!cancelled) handle = setTimeout(() => void loop(), delay);
    };
    handle = setTimeout(() => void loop(), delay);
    return () => {
      cancelled = true;
      if (handle !== undefined) clearTimeout(handle);
    };
  }, [enabled, speed, tick]);
}
