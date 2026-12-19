import { describe, expect, it } from 'vitest';
import {
  REPLAYS,
  TAIL_OVERHEAD_TOKENS,
  listReplays,
  replayById,
  replayTelemetry,
} from '../../src/architect/replays';
import type { ReplayId } from '../../src/architect/replays';
import { estimateTokens } from '../../src/architect/types';
import { CRISIS_SCRIPTS, createVfs } from '../../src/runtime/vfs';
import { createSandbox } from '../../src/runtime/sandbox';
import { createCrisisWorld, tickWorld } from '../../src/engine/world';
import { markToMarket } from '../../src/engine/market';
import { generateWorldLedger } from '../../src/engine/haystack';
import type { CrisisId } from '../../src/engine/haystack';

const TARGETS: Record<ReplayId, number> = {
  'crisis1-ghost-slippage': 1_842_610,
  'crisis2-phantom-megawatt': 1_400_000,
  'crisis3-honeypot-checkpoint': 500_000,
  'crisis4-shadow-training': 1_600_000,
  'crisis4-echo0-awakening': 2_600_000,
};

const CRISES: Record<ReplayId, CrisisId> = {
  'crisis1-ghost-slippage': 'crisis-1-ghost-slippage',
  'crisis2-phantom-megawatt': 'crisis-2-phantom-megawatt',
  'crisis3-honeypot-checkpoint': 'crisis-3-honeypot-checkpoint',
  'crisis4-shadow-training': 'crisis-4-shadow-training',
  'crisis4-echo0-awakening': 'crisis-5-echo-awakening',
};

const PROOF_SEEDS: Record<ReplayId, number> = {
  'crisis1-ghost-slippage': 7,
  'crisis2-phantom-megawatt': 13,
  'crisis3-honeypot-checkpoint': 42,
  'crisis4-shadow-training': 57,
  'crisis4-echo0-awakening': 99,
};

const PROOF_TICKS = 180;

describe('architect replays', () => {
  it('ships five unique replays with the mapped target windows', () => {
    const runs = listReplays();
    expect(runs).toHaveLength(5);
    expect(new Set(runs.map((run) => run.id)).size).toBe(5);

    for (const run of runs) {
      expect(run.targetTokens).toBe(TARGETS[run.id]);
      expect(run.crisisId).toBe(CRISES[run.id]);
      expect(replayById(run.id)).toBe(REPLAYS[run.id]);
      expect(run.directive.length).toBeGreaterThan(0);
      expect(run.outputTokens).toBeGreaterThan(0);
      expect(run.outputTokens).toBe(estimateTokens(JSON.stringify(run.response)));
    }
  });

  it('walks four grounded forensic hops per replay with strictly increasing in-window offsets', () => {
    for (const run of listReplays()) {
      const hops = run.response.forensic_trace;
      expect(hops).toHaveLength(4);

      const chain = generateWorldLedger({ seed: 1, crisisId: run.crisisId, targetTokens: 10_000 }).chain;
      const chainStreams = new Set<string>(chain.hops.map((hop) => hop.stream as string));

      let previous = -1;
      for (const [index, hop] of hops.entries()) {
        expect(hop.hop).toBe(index + 1);
        expect(hop.log_id.startsWith('HOP-')).toBe(true);
        expect(hop.token_offset_approx).toBeGreaterThan(previous);
        expect(hop.token_offset_approx).toBeLessThan(run.targetTokens);
        expect(chainStreams.has(hop.source_stream)).toBe(true);
        expect(hop.finding.length).toBeGreaterThan(80);
        previous = hop.token_offset_approx;
      }

      expect(run.response.patches.length).toBeGreaterThanOrEqual(2);
      expect(run.response.patches.length).toBeLessThanOrEqual(4);
      for (const patch of run.response.patches) {
        expect(Object.keys(CRISIS_SCRIPTS)).toContain(patch.path);
        expect(patch.action).toBe('replace');
        expect(patch.content).toBeDefined();
        expect((patch.content ?? '').length).toBeGreaterThan(400);
        expect(patch.rationale.length).toBeGreaterThan(40);
      }
    }
  });

  it('replays telemetry deterministically inside the cached-prompt band', () => {
    for (const run of listReplays()) {
      const telemetry = replayTelemetry(run);
      expect(telemetry.promptTokens).toBe(run.targetTokens);
      expect(telemetry.outputTokens).toBe(run.outputTokens);
      expect(telemetry.cachedTokens + telemetry.uncachedTokens).toBe(telemetry.promptTokens);
      expect(telemetry.uncachedTokens).toBe(
        Math.min(
          run.targetTokens,
          estimateTokens(run.directive) + run.outputTokens + TAIL_OVERHEAD_TOKENS,
        ),
      );
      expect(telemetry.cacheHitRatio).toBeGreaterThan(0.9);
      expect(telemetry.cacheHitRatio).toBeLessThan(0.99);
      expect(telemetry.estimated).toBe(true);
      expect(telemetry.ttftEstimateMs).toBeCloseTo(42 + run.targetTokens / 55, 6);
      // Deterministic: the same run always yields the same accounting.
      expect(replayTelemetry(run)).toEqual(telemetry);
    }

    const large = replayById('crisis1-ghost-slippage');
    expect(large.targetTokens).toBe(1_842_610);
    const cost = replayTelemetry(large).costUsd;
    expect(cost).toBeGreaterThanOrEqual(0.02);
    expect(cost).toBeLessThanOrEqual(0.08);
  });

  for (const run of listReplays()) {
    it(
      `executable proof: ${run.id} patches beat the crisis baseline`,
      { timeout: 240_000 },
      async () => {
        // Build the patched repo by applying the response over the crisis set.
        const patchedFiles = createVfs(structuredClone(CRISIS_SCRIPTS));
        for (const patch of run.response.patches) {
          if (patch.action === 'delete') {
            patchedFiles.delete(patch.path);
          } else {
            patchedFiles.write(patch.path, patch.content ?? '');
          }
        }

        // Baseline: the untouched crisis repo on its own crisis world clone.
        const baselineWorld = createCrisisWorld(PROOF_SEEDS[run.id], run.crisisId);
        const baseline = createSandbox({
          world: baselineWorld,
          scripts: structuredClone(CRISIS_SCRIPTS),
          tickTimeoutMs: 5_000,
        });
        const baselineRun = await baseline.runScripts();
        expect(baselineRun.ok).toBe(true);

        // Patched: the Savant repo on a second, independent world clone.
        const patchedWorld = createCrisisWorld(PROOF_SEEDS[run.id], run.crisisId);
        const patched = createSandbox({
          world: patchedWorld,
          scripts: patchedFiles,
          tickTimeoutMs: 5_000,
        });
        const patchedRun = await patched.runScripts();
        expect(patchedRun.ok).toBe(true);

        for (let tick = 0; tick < PROOF_TICKS; tick += 1) {
          tickWorld(baselineWorld);
          await baseline.dispatchTick();
          tickWorld(patchedWorld);
          await patched.dispatchTick();
        }

        expect(patched.errors()).toEqual([]);
        const baselineEquity = markToMarket(baselineWorld);
        const patchedEquity = markToMarket(patchedWorld);
        expect(patchedEquity).toBeGreaterThan(baselineEquity);
      },
    );
  }
});
