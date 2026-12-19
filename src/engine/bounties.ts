/**
 * Auto-verified bounty contracts.
 *
 * Eight progressive objectives, evaluated deterministically against
 * WorldState every tick. Progress lives in `world.bountyState` (persisted in
 * saves); rewards are granted exactly once per run.
 *
 * Pure engine code: no DOM, no React, no wall clock, no randomness.
 */

import type { BountyState, WorldState } from './types';
import { pushEvent } from './log';

export type BountyId =
  | 'thermal-discipline'
  | 'first-profitable-sla'
  | 'silent-drift-catch'
  | 'beat-front-runner'
  | 'dark-fiber-triangulation'
  | 'shell-shield'
  | 'scale-era-three'
  | 'context-mastery';

export interface BountyDefinition {
  id: BountyId;
  title: string;
  description: string;
  target: number;
  unit: string;
  rewardCapital: number;
  rewardReputation: number;
}

export const BOUNTIES: readonly BountyDefinition[] = [
  {
    id: 'thermal-discipline',
    title: 'Thermal Discipline',
    description: 'Hold peak regional temperature below 82°C for 60 consecutive ticks.',
    target: 60,
    unit: 'ticks',
    rewardCapital: 25_000,
    rewardReputation: 2,
  },
  {
    id: 'first-profitable-sla',
    title: 'First Profitable SLA',
    description: 'Keep SLA uptime ≥ 95% and Net $/hr positive for 20 consecutive ticks.',
    target: 20,
    unit: 'ticks',
    rewardCapital: 40_000,
    rewardReputation: 3,
  },
  {
    id: 'silent-drift-catch',
    title: 'Silent Drift Catch',
    description: 'Run consensus and quarantine or flush a drifting verifier.',
    target: 1,
    unit: 'catch',
    rewardCapital: 60_000,
    rewardReputation: 4,
  },
  {
    id: 'beat-front-runner',
    title: 'Beat the Front-Runner',
    description: 'Execute jittered, proxy-routed trades with slippage under 8 bps (5 fills).',
    target: 5,
    unit: 'fills',
    rewardCapital: 80_000,
    rewardReputation: 5,
  },
  {
    id: 'dark-fiber-triangulation',
    title: 'Dark-Fiber Triangulation',
    description: 'Correlate ≥ 3 tapped relays (r > 0.75) and reveal a hidden cluster.',
    target: 1,
    unit: 'cluster',
    rewardCapital: 120_000,
    rewardReputation: 6,
  },
  {
    id: 'shell-shield',
    title: 'Shell Shield',
    description: 'Dilute KYC heat with leased shells while holding peak heat below 60 for 30 ticks.',
    target: 30,
    unit: 'ticks',
    rewardCapital: 90_000,
    rewardReputation: 4,
  },
  {
    id: 'scale-era-three',
    title: 'Scale to Era III',
    description: 'Reach Era III organically from Scratch mode.',
    target: 1,
    unit: 'era',
    rewardCapital: 200_000,
    rewardReputation: 8,
  },
  {
    id: 'context-mastery',
    title: 'Context Mastery',
    description: 'Win a 200x Sim-Lab A/B race with positive equity gain.',
    target: 1,
    unit: 'win',
    rewardCapital: 150_000,
    rewardReputation: 7,
  },
];

export function createBountyState(): BountyState {
  return { completed: [], counters: {}, flags: {} };
}

function runtime(state: WorldState): BountyState {
  state.bountyState ??= createBountyState();
  return state.bountyState;
}

function peakTemp(state: WorldState): number {
  let peak = 0;
  for (const region of Object.values(state.regions)) peak = Math.max(peak, region.tempC);
  return peak;
}

function peakHeat(state: WorldState): number {
  return Math.max(
    state.audit.gridTelemetry,
    state.audit.regulatoryKyc,
    state.audit.corporateThreat,
  );
}

function progressOf(state: WorldState, id: BountyId): number {
  const bounty = state.bountyState ?? createBountyState();
  const counters = bounty.counters;
  switch (id) {
    case 'thermal-discipline':
      return counters['thermalStreak'] ?? 0;
    case 'first-profitable-sla':
      return counters['slaStreak'] ?? 0;
    case 'silent-drift-catch':
      return bounty.flags['driftCaught'] ? 1 : 0;
    case 'beat-front-runner':
      return counters['cleanFills'] ?? 0;
    case 'dark-fiber-triangulation':
      return bounty.flags['triangulated'] ? 1 : 0;
    case 'shell-shield':
      return counters['shellStreak'] ?? 0;
    case 'scale-era-three':
      return bounty.flags['eraThree'] ? 1 : 0;
    case 'context-mastery':
      return bounty.flags['simlabWin'] ? 1 : 0;
  }
}

/**
 * Advance every contract by one tick. Mutates `world.bountyState` and grants
 * rewards exactly once. Returns the ids completed this tick.
 */
export function stepBounties(state: WorldState): BountyId[] {
  const bounty = runtime(state);
  const counters = bounty.counters;
  const flags = bounty.flags;

  counters['thermalStreak'] = peakTemp(state) < 82 ? (counters['thermalStreak'] ?? 0) + 1 : 0;
  counters['slaStreak'] =
    state.metrics.slaUptime >= 0.95 && state.player.netPerHour > 0
      ? (counters['slaStreak'] ?? 0) + 1
      : 0;

  if (
    state.agents.some(
      (agent) =>
        agent.status === 'quarantined' ||
        (agent.lastConsensus !== null && agent.lastConsensus.lowerBound < 0.5),
    )
  ) {
    flags['driftCaught'] = true;
  }

  const policy = state.player.tradingPolicy;
  if (policy.jitterMs > 0 && policy.proxyHopCount > 0) {
    const clean = (state.player.recentSlippageBps ?? []).filter((slip) => slip < 8).length;
    counters['cleanFills'] = Math.max(counters['cleanFills'] ?? 0, clean);
  }

  if (
    state.flags.darkClusterRevealed === true ||
    Object.values(state.regions).some((region) => region.darkFiber && region.revealed)
  ) {
    flags['triangulated'] = true;
  }

  counters['shellStreak'] =
    state.audit.shellCompanies.length > 0 && peakHeat(state) < 60
      ? (counters['shellStreak'] ?? 0) + 1
      : 0;

  if (!state.flags.replayMode && state.era === 'era-3') flags['eraThree'] = true;

  const completed: BountyId[] = [];
  for (const definition of BOUNTIES) {
    if (bounty.completed.includes(definition.id)) continue;
    if (progressOf(state, definition.id) < definition.target) continue;
    bounty.completed.push(definition.id);
    state.player.capital += definition.rewardCapital;
    state.player.reputation += definition.rewardReputation;
    pushEvent(
      state,
      'WORLD_LORE',
      'info',
      `Bounty complete: ${definition.title} · +$${definition.rewardCapital.toLocaleString('en-US')} · +${definition.rewardReputation} rep`,
      [definition.id],
    );
    completed.push(definition.id);
  }
  return completed;
}

export interface BountyProgress {
  id: BountyId;
  title: string;
  description: string;
  current: number;
  target: number;
  unit: string;
  progress: number;
  completed: boolean;
  rewardCapital: number;
  rewardReputation: number;
}

export function bountyProgress(state: WorldState): BountyProgress[] {
  const bounty = state.bountyState ?? createBountyState();
  return BOUNTIES.map((definition) => {
    const current = Math.min(progressOf(state, definition.id), definition.target);
    return {
      id: definition.id,
      title: definition.title,
      description: definition.description,
      current,
      target: definition.target,
      unit: definition.unit,
      progress: definition.target > 0 ? current / definition.target : 0,
      completed: bounty.completed.includes(definition.id),
      rewardCapital: definition.rewardCapital,
      rewardReputation: definition.rewardReputation,
    };
  });
}
