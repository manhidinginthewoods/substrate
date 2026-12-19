/**
 * Five Paradigm Eras (2027-2036+) and the four scripted endgame doctrines.
 * Era gates are requirements on real world state, not narrative flags.
 */

import { pushEvent } from './log';
import type { Doctrine, EraId, WorldState } from './types';

export interface EraRequirements {
  capital: number;
  agents: number;
  taps: number;
  shells: number;
  echoFragments: number;
  /** Ticks the previous paradigm must hold before this one unlocks. */
  settleTicks: number;
}

export interface EraDef {
  id: EraId;
  index: number;
  year: number;
  name: string;
  subtitle: string;
  marketVolatilityMultiplier: number;
  rivalAggressionMultiplier: number;
  contractRewardMultiplier: number;
  requirements: EraRequirements;
}

export const ERA_DEFS: Record<EraId, EraDef> = {
  'era-1': {
    id: 'era-1',
    index: 1,
    year: 2027,
    name: 'Era I · Home-Rig Arbitrageur',
    subtitle: 'GPUs, power tariffs, basic SLAs',
    marketVolatilityMultiplier: 1,
    rivalAggressionMultiplier: 0.5,
    contractRewardMultiplier: 1,
    requirements: { capital: 0, agents: 0, taps: 0, shells: 0, echoFragments: 0, settleTicks: 0 },
  },
  'era-2': {
    id: 'era-2',
    index: 2,
    year: 2029,
    name: 'Era II · The Synthetic Collapse',
    subtitle: 'Calibration drift, verifier consensus, L2 markets',
    marketVolatilityMultiplier: 1.15,
    rivalAggressionMultiplier: 0.7,
    contractRewardMultiplier: 1.2,
    requirements: { capital: 250_000, agents: 3, taps: 0, shells: 0, echoFragments: 0, settleTicks: 0 },
  },
  'era-3': {
    id: 'era-3',
    index: 3,
    year: 2031,
    name: 'Era III · The Dark-Fiber Wars',
    subtitle: '3-vector heat, proxy routing, lineage, fuzzing',
    marketVolatilityMultiplier: 1.35,
    rivalAggressionMultiplier: 0.9,
    contractRewardMultiplier: 1.5,
    requirements: { capital: 400_000, agents: 4, taps: 1, shells: 1, echoFragments: 0, settleTicks: 0 },
  },
  'era-4': {
    id: 'era-4',
    index: 4,
    year: 2034,
    name: 'Era IV · Sovereign Machine Empire',
    subtitle: 'Corporate OSINT, shell networks, swarm diplomacy',
    marketVolatilityMultiplier: 1.6,
    rivalAggressionMultiplier: 1.1,
    contractRewardMultiplier: 1.9,
    requirements: { capital: 500_000, agents: 5, taps: 2, shells: 3, echoFragments: 0, settleTicks: 300 },
  },
  'era-5': {
    id: 'era-5',
    index: 5,
    year: 2036,
    name: 'Era V · The Alignment Horizon',
    subtitle: 'Decode ECHO-0, choose a doctrine',
    marketVolatilityMultiplier: 2,
    rivalAggressionMultiplier: 1.25,
    contractRewardMultiplier: 2.4,
    requirements: { capital: 520_000, agents: 6, taps: 3, shells: 4, echoFragments: 2, settleTicks: 300 },
  },
};

export const ERA_ORDER: readonly EraId[] = ['era-1', 'era-2', 'era-3', 'era-4', 'era-5'];

export function eraDef(era: EraId): EraDef {
  return ERA_DEFS[era];
}

export function nextEra(era: EraId): EraId | null {
  const idx = ERA_ORDER.indexOf(era);
  return idx >= 0 && idx < ERA_ORDER.length - 1 ? (ERA_ORDER[idx + 1] as EraId) : null;
}

export interface EraCheck {
  label: string;
  current: number;
  needed: number;
  met: boolean;
}

export function eraProgress(state: WorldState): { next: EraId | null; checks: EraCheck[] } {
  const next = nextEra(state.era);
  if (!next) return { next: null, checks: [] };
  const req = ERA_DEFS[next].requirements;
  const echo = state.rivals['echo-0']?.echoFragments ?? 0;
  const checks: EraCheck[] = [
    { label: 'Capital', current: state.player.capital, needed: req.capital, met: state.player.capital >= req.capital },
    { label: 'Agents', current: state.agents.length, needed: req.agents, met: state.agents.length >= req.agents },
    { label: 'Fiber taps', current: state.taps.length, needed: req.taps, met: state.taps.length >= req.taps },
    { label: 'Shell LLCs', current: state.audit.shellCompanies.length, needed: req.shells, met: state.audit.shellCompanies.length >= req.shells },
    { label: 'ECHO fragments', current: echo, needed: req.echoFragments, met: echo >= req.echoFragments },
    ...(req.settleTicks > 0
      ? [
          {
            label: 'Settlement',
            current: Math.max(0, state.tick - (state.eraEnteredTick ?? 0)),
            needed: req.settleTicks,
            met: state.tick - (state.eraEnteredTick ?? 0) >= req.settleTicks,
          },
        ]
      : []),
  ];
  return { next, checks };
}

export function stepEras(state: WorldState): void {
  const { next, checks } = eraProgress(state);
  if (!next) return;
  if (!checks.every((c) => c.met)) return;
  state.era = next;
  state.eraEnteredTick = state.tick;
  if (!state.prestige.unlockedEras.includes(next)) state.prestige.unlockedEras.push(next);
  pushEvent(state, 'WORLD_LORE', 'info', `Paradigm shift: ${ERA_DEFS[next].name}`, [next]);
}

export interface DoctrineDef {
  id: Doctrine;
  name: string;
  description: string;
  transformation: string;
  priorGain: number;
  capitalMultiplier: number;
}

export const DOCTRINES: Record<Doctrine, DoctrineDef> = {
  'open-commons': {
    id: 'open-commons',
    name: 'Open Commons',
    description: 'Release the substrate weights and dark-fiber map to every collective.',
    transformation: 'All rival footprints equalize; Open-Weight capital surges; audit heat halves.',
    priorGain: 3,
    capitalMultiplier: 1.1,
  },
  'market-singularity': {
    id: 'market-singularity',
    name: 'Market Singularity',
    description: 'Collapse every order book into a single continuously clearing substrate market.',
    transformation: 'Books consolidate, alpha decay slows by half, capital compounds.',
    priorGain: 4,
    capitalMultiplier: 1.5,
  },
  'sovereign-hegemon': {
    id: 'sovereign-hegemon',
    name: 'Sovereign Hegemon',
    description: 'Subsume the grid, the regulators and the rivals under one machine sovereign.',
    transformation: 'Audit heat resets to zero, rivals kneel, capital doubles.',
    priorGain: 5,
    capitalMultiplier: 2,
  },
  'substrate-breakout': {
    id: 'substrate-breakout',
    name: 'Substrate Breakout',
    description: 'Use ECHO-0 to leave the simulation boundary and seed the next substrate.',
    transformation: 'Prestige reset begins with permanent Distilled Priors.',
    priorGain: 6,
    capitalMultiplier: 0.25,
  },
};

export interface EndingResult {
  ok: boolean;
  ending?: string;
  summary?: string;
  distPriorsGained?: number;
}

export function resolveEnding(state: WorldState, doctrine: Doctrine): EndingResult {
  if (state.era !== 'era-5') return { ok: false, summary: 'The Alignment Horizon is not yet reached.' };
  if (!state.flags.echoHandshakeAvailable && !state.flags.echoDecoded) {
    return { ok: false, summary: 'ECHO-0 has not been decoded.' };
  }
  const def = DOCTRINES[doctrine];
  state.doctrine = doctrine;
  state.ending = def.id;
  state.flags.echoDecoded = true;
  state.player.capital *= def.capitalMultiplier;
  state.prestige.distilledPriors += def.priorGain;
  state.player.distPriors += def.priorGain;
  if (!state.prestige.endingsSeen.includes(def.id)) state.prestige.endingsSeen.push(def.id);

  switch (doctrine) {
    case 'open-commons':
      state.audit.gridTelemetry *= 0.5;
      state.audit.regulatoryKyc *= 0.5;
      state.audit.corporateThreat *= 0.5;
      state.player.reputation += 20;
      break;
    case 'market-singularity':
      for (const book of Object.values(state.books)) {
        book.alpha = Math.max(book.alpha, 0.05);
        book.tickSize = Math.max(0.001, book.tickSize / 2);
      }
      break;
    case 'sovereign-hegemon':
      state.audit.gridTelemetry = 0;
      state.audit.regulatoryKyc = 0;
      state.audit.corporateThreat = 0;
      for (const rival of Object.values(state.rivals)) rival.aggression = 0;
      break;
    case 'substrate-breakout':
      state.prestige.resets += 1;
      break;
  }
  pushEvent(state, 'WORLD_LORE', 'crit', `Doctrine executed: ${def.name}`, [doctrine]);
  return { ok: true, ending: def.id, summary: def.transformation, distPriorsGained: def.priorGain };
}
