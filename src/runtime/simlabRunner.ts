/**
 * Scripted Sim-Lab race loop - the logic behind `simlab.worker.ts`.
 *
 * Deep-clones the world, runs the baseline and candidate script sets as real
 * sandboxed scripts at full speed, and streams sampling frames. Kept free of
 * worker globals so the exact race can be verified in Node tests.
 */

import { createSandbox } from './sandbox';
import { tickWorld } from '../engine/world';
import { markToMarket } from '../engine/market';
import { fleetPowerMW } from '../engine/grid';
import { meanTrueCalibration } from '../engine/agents';
import { peakHeat } from '../engine/audit';
import type { WorldState } from '../engine/types';

export interface SimlabFrame {
  tick: number;
  equity: number;
  heat: number;
  calibration: number;
  powerKW: number;
  netPerHour: number;
  peakTempC: number;
  slaUptime: number;
  activeBreaches: number;
}

export interface ScriptedRunResult {
  label: 'baseline' | 'candidate';
  frames: SimlabFrame[];
  finalEquity: number;
  pnlDelta: number;
  peakHeat: number;
  meanCalibration: number;
  slaUptime: number;
  kwhCost: number;
  drawdown: number;
  scriptErrors: string[];
  wallMs: number;
}

export interface ScriptedRaceRequest {
  world: WorldState;
  baselineScripts: Record<string, string>;
  candidateScripts: Record<string, string>;
  ticks: number;
}

export interface ScriptedRaceResult {
  baseline: ScriptedRunResult;
  candidate: ScriptedRunResult;
  winner: 'baseline' | 'candidate' | 'tie';
  equityGain: number;
}

export interface SimlabProgress {
  run: 'baseline' | 'candidate';
  tick: number;
  equity: number;
}

export type SimlabProgressFn = (progress: SimlabProgress) => void;

/** One scripted run against a clone. Never mutates the source world. */
export async function runScriptedWorld(
  world: WorldState,
  scripts: Record<string, string>,
  ticks: number,
  label: 'baseline' | 'candidate',
  onProgress?: SimlabProgressFn,
  signal?: AbortSignal,
): Promise<ScriptedRunResult> {
  const started = Date.now();
  const simWorld = structuredClone(world);
  const initialEquity = markToMarket(simWorld);
  const sandbox = createSandbox({ world: simWorld, scripts });
  await sandbox.runScripts();

  const frames: SimlabFrame[] = [];
  let kwhCost = 0;
  let uptimeSum = 0;
  let calibrationSum = 0;
  let framesCount = 0;
  let peak = 0;

  for (let i = 0; i < ticks; i += 1) {
    if (signal?.aborted) break;
    tickWorld(simWorld, [], { bounties: false });
    await sandbox.dispatchTick();
    kwhCost += (fleetPowerMW(simWorld) * 1000) / 60;
    uptimeSum += simWorld.metrics.slaUptime;
    calibrationSum += meanTrueCalibration(simWorld);
    framesCount += 1;
    peak = Math.max(peak, peakHeat(simWorld));
    if (i % 5 === 0) {
      let peakTempC = 0;
      for (const region of Object.values(simWorld.regions)) peakTempC = Math.max(peakTempC, region.tempC);
      frames.push({
        tick: simWorld.tick,
        equity: markToMarket(simWorld),
        heat: peak,
        calibration: meanTrueCalibration(simWorld),
        powerKW: fleetPowerMW(simWorld) * 1000,
        netPerHour: simWorld.player.netPerHour,
        peakTempC,
        slaUptime: simWorld.metrics.slaUptime,
        activeBreaches: simWorld.slas.filter((contract) => contract.status === 'breached').length,
      });
    }
    if (i % 20 === 0) {
      onProgress?.({ run: label, tick: i, equity: markToMarket(simWorld) });
      // Yield so the worker can deliver progress frames and cancellation.
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
    }
  }

  const finalEquity = markToMarket(simWorld);
  return {
    label,
    frames,
    finalEquity,
    pnlDelta: finalEquity - initialEquity,
    peakHeat: peak,
    meanCalibration: framesCount > 0 ? calibrationSum / framesCount : 0,
    slaUptime: framesCount > 0 ? uptimeSum / framesCount : 0,
    kwhCost,
    drawdown: simWorld.player.drawdown,
    scriptErrors: sandbox.errors(),
    wallMs: Date.now() - started,
  };
}

/** A/B race: identical clone, seed and tick count for both script sets. */
export async function runScriptedRace(
  request: ScriptedRaceRequest,
  onProgress?: SimlabProgressFn,
  signal?: AbortSignal,
): Promise<ScriptedRaceResult> {
  const baseline = await runScriptedWorld(
    request.world,
    request.baselineScripts,
    request.ticks,
    'baseline',
    onProgress,
    signal,
  );
  const candidate = await runScriptedWorld(
    request.world,
    request.candidateScripts,
    request.ticks,
    'candidate',
    onProgress,
    signal,
  );
  const equityGain = candidate.finalEquity - baseline.finalEquity;
  const winner: ScriptedRaceResult['winner'] =
    Math.abs(equityGain) < 1e-9 ? 'tie' : equityGain > 0 ? 'candidate' : 'baseline';
  return { baseline, candidate, winner, equityGain };
}
