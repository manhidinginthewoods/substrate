/**
 * Script profiler - the runtime behind `ctx.profiler`.
 *
 * Sandboxed scripts are measured with `measure()`: each call records a span
 * carrying wall-clock duration, claimed FLOPs and VRAM. Spans attach to the
 * innermost script opened with `beginScript()`, or to the `__global__` bucket
 * when no script is active. `endScript()` folds the spans of one script into a
 * `ScriptProfile`, while `flamegraph()` keeps a running per-script aggregate
 * (FLOPs, peak VRAM, duration, ROI) for the HUD.
 *
 * Event-loop health is tracked with an exponential moving average (alpha 0.2)
 * of the overshoot between expected and actual scheduling latency, and ROI is
 * derived from revenue/cost per hour. All time comes from an injectable clock
 * so tests can drive the profiler deterministically.
 */

export interface ProfileSpan {
  name: string;
  script: string;
  startMs: number;
  durationMs: number;
  flops: number;
  vramGB: number;
}

export interface ScriptProfile {
  script: string;
  spans: ProfileSpan[];
  totalFlops: number;
  peakVramGB: number;
  totalDurationMs: number;
  eventLoopLagMs: number;
  roiPerHour: number;
}

export interface FlamegraphRow {
  script: string;
  spans: number;
  flops: number;
  peakVramGB: number;
  durationMs: number;
  roiPerHour: number;
}

export interface Profiler {
  beginScript(name: string): void;
  endScript(name: string): ScriptProfile | null;
  measure<T>(name: string, fn: () => T, meta?: { flops?: number; vramGB?: number }): T;
  /** Record an already-measured span (e.g. an async script run) on the active frame. */
  recordSpan(name: string, durationMs: number, meta?: { flops?: number; vramGB?: number }): void;
  sampleEventLoopLag(expectedMs: number, actualMs: number): void;
  recordRoi(script: string, revenuePerHour: number, costPerHour: number): void;
  flamegraph(): FlamegraphRow[];
  eventLoopLagMs(): number;
  reset(): void;
}

/** Bucket for spans measured outside any script. */
const GLOBAL_SCRIPT = '__global__';

/** Smoothing factor for the event-loop lag EMA. */
const LAG_ALPHA = 0.2;

interface ScriptFrame {
  name: string;
  spans: ProfileSpan[];
}

interface ScriptTotals {
  spans: number;
  flops: number;
  peakVramGB: number;
  durationMs: number;
}

const compareRows = (a: FlamegraphRow, b: FlamegraphRow): number => {
  if (a.flops !== b.flops) return b.flops - a.flops;
  if (a.script < b.script) return -1;
  if (a.script > b.script) return 1;
  return 0;
};

export function createProfiler(clock: () => number = () => performance.now()): Profiler {
  const now = clock;
  const stack: ScriptFrame[] = [];
  const totals = new Map<string, ScriptTotals>();
  const roi = new Map<string, number>();
  let lagMs = 0;

  const recordSpan = (
    name: string,
    startMs: number,
    endMs: number,
    meta?: { flops?: number; vramGB?: number },
  ): void => {
    const frame = stack[stack.length - 1];
    const script = frame ? frame.name : GLOBAL_SCRIPT;
    const span: ProfileSpan = {
      name,
      script,
      startMs,
      durationMs: endMs - startMs,
      flops: meta?.flops ?? 0,
      vramGB: meta?.vramGB ?? 0,
    };
    if (frame) frame.spans.push(span);

    const agg = totals.get(script) ?? { spans: 0, flops: 0, peakVramGB: 0, durationMs: 0 };
    agg.spans += 1;
    agg.flops += span.flops;
    agg.peakVramGB = Math.max(agg.peakVramGB, span.vramGB);
    agg.durationMs += span.durationMs;
    totals.set(script, agg);
  };

  return {
    beginScript(name: string): void {
      stack.push({ name, spans: [] });
    },

    endScript(name: string): ScriptProfile | null {
      // Strict LIFO: only the innermost script can be ended.
      const frame = stack[stack.length - 1];
      if (!frame || frame.name !== name) return null;
      stack.pop();

      const spans = frame.spans.slice();
      let totalFlops = 0;
      let peakVramGB = 0;
      let totalDurationMs = 0;
      for (const span of spans) {
        totalFlops += span.flops;
        peakVramGB = Math.max(peakVramGB, span.vramGB);
        totalDurationMs += span.durationMs;
      }

      return {
        script: name,
        spans,
        totalFlops,
        peakVramGB,
        totalDurationMs,
        eventLoopLagMs: lagMs,
        roiPerHour: roi.get(name) ?? 0,
      };
    },

    measure<T>(name: string, fn: () => T, meta?: { flops?: number; vramGB?: number }): T {
      const startMs = now();
      try {
        return fn();
      } finally {
        // Record on both success and failure, then let the error propagate.
        recordSpan(name, startMs, now(), meta);
      }
    },

    recordSpan(name: string, durationMs: number, meta?: { flops?: number; vramGB?: number }): void {
      const endMs = now();
      recordSpan(name, endMs - Math.max(0, durationMs), endMs, meta);
    },

    sampleEventLoopLag(expectedMs: number, actualMs: number): void {
      if (!Number.isFinite(actualMs) || actualMs < 0) return;
      const lag = Math.max(0, actualMs - expectedMs);
      lagMs = lagMs * (1 - LAG_ALPHA) + lag * LAG_ALPHA;
    },

    recordRoi(script: string, revenuePerHour: number, costPerHour: number): void {
      roi.set(script, (revenuePerHour - costPerHour) / Math.max(1, costPerHour));
    },

    flamegraph(): FlamegraphRow[] {
      const rows: FlamegraphRow[] = [];
      for (const [script, agg] of totals) {
        rows.push({
          script,
          spans: agg.spans,
          flops: agg.flops,
          peakVramGB: agg.peakVramGB,
          durationMs: agg.durationMs,
          roiPerHour: roi.get(script) ?? 0,
        });
      }
      rows.sort(compareRows);
      return rows;
    },

    eventLoopLagMs(): number {
      return lagMs;
    },

    reset(): void {
      stack.length = 0;
      totals.clear();
      roi.clear();
      lagMs = 0;
    },
  };
}
