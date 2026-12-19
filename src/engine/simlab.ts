/**
 * Headless Sim-Lab: deep-clones a WorldState, runs it forward at full speed,
 * and streams sampling frames for the UI's racing equity curves. The same
 * code path runs in the browser worker and in the Node CLI benchmark.
 */

import { fleetPowerMW } from './grid';
import { markToMarket } from './market';
import { meanTrueCalibration } from './agents';
import { peakHeat } from './audit';
import { tickWorld } from './world';
import type { PlayerAction, SimReport, SimSample, WorldState } from './types';

export type PolicyFn = (state: WorldState, tickIndex: number) => PlayerAction[];

export interface SimOptions {
  label: string;
  ticks: number;
  sampleEvery?: number;
}

/**
 * Run a cloned world forward. The source state is never mutated.
 * 4 simulated hours = 240 ticks; at ~200x this is ~1.2s of wall clock.
 */
export function runHeadless(source: WorldState, policy: PolicyFn, options: SimOptions): SimReport {
  const started = Date.now();
  const state = structuredClone(source);
  const initialEquity = markToMarket(state);
  const samples: SimSample[] = [];
  const sampleEvery = Math.max(1, options.sampleEvery ?? 5);
  let kwh = 0;
  let uptimeSum = 0;
  let calibrationSum = 0;
  let frames = 0;
  let peak = 0;

  for (let i = 0; i < options.ticks; i += 1) {
    tickWorld(state, policy(state, i), { bounties: false });
    kwh += (fleetPowerMW(state) * 1000) / 60; // kW-min -> kWh
    uptimeSum += state.metrics.slaUptime;
    calibrationSum += meanTrueCalibration(state);
    frames += 1;
    peak = Math.max(peak, peakHeat(state));
    if (i % sampleEvery === 0) {
      samples.push({
        tick: state.tick,
        equity: markToMarket(state),
        heat: peakHeat(state),
        calibration: meanTrueCalibration(state),
        powerKW: fleetPowerMW(state) * 1000,
      });
    }
  }

  const finalEquity = markToMarket(state);
  const guard = state.player.doctrineGuardrails;
  const notes: string[] = [];
  if (state.player.drawdown > guard.maxDrawdown) notes.push('drawdown guardrail breached');
  if (peak > guard.maxAuditHeat) notes.push('audit heat ceiling breached');
  if (frames > 0 && uptimeSum / frames < 0.5) notes.push('SLA uptime below 50%');

  return {
    label: options.label,
    seed: source.seed,
    ticks: options.ticks,
    samples,
    finalEquity,
    pnlDelta: finalEquity - initialEquity,
    peakHeat: peak,
    meanCalibration: frames > 0 ? calibrationSum / frames : 0,
    slaUptime: frames > 0 ? uptimeSum / frames : 0,
    kwhCost: kwh,
    drawdown: state.player.drawdown,
    passedDoctrine: notes.length === 0 && state.player.drawdown <= guard.maxDrawdown && peak <= guard.maxAuditHeat,
    notes,
    wallMs: Date.now() - started,
  };
}

export interface RaceResult {
  baseline: SimReport;
  candidate: SimReport;
  winner: 'baseline' | 'candidate' | 'tie';
  equityGain: number;
  heatDelta: number;
}

/** A/B race: baseline repo vs. candidate repo on the exact same clone+seed. */
export function racePolicies(
  source: WorldState,
  baseline: PolicyFn,
  candidate: PolicyFn,
  ticks = 240,
): RaceResult {
  const base = runHeadless(source, baseline, { label: 'baseline', ticks });
  const cand = runHeadless(source, candidate, { label: 'candidate', ticks });
  const equityGain = cand.finalEquity - base.finalEquity;
  const winner: RaceResult['winner'] =
    Math.abs(equityGain) < 1e-9 ? 'tie' : equityGain > 0 ? 'candidate' : 'baseline';
  return {
    baseline: base,
    candidate: cand,
    winner,
    equityGain,
    heatDelta: cand.peakHeat - base.peakHeat,
  };
}
