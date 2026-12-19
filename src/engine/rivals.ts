/**
 * Six persistent autonomous rivals. Each one runs a deterministic decision
 * loop against the same grid and books the player sees - no scripted set
 * pieces beyond their designed behavior.
 */

import { rngFor } from './prng';
import { pushEvent } from './log';
import { applyHeat } from './audit';
import { seedAlpha } from './market';
import { eraDef } from './eras';
import type { RivalId, RivalState, WorldState } from './types';

const RIVAL_SEEDS: ReadonlyArray<{ id: RivalId; name: string; hidden: boolean }> = [
  { id: 'aetheris', name: 'Aetheris Labs', hidden: false },
  { id: 'kestrel', name: 'Kestrel Quantitative', hidden: false },
  { id: 'open-weight', name: 'Open-Weight Collective', hidden: false },
  { id: 'black-fiber', name: 'Black-Fiber Syndicate', hidden: false },
  { id: 'sga', name: 'Sovereign Grid Authority', hidden: false },
  { id: 'echo-0', name: 'ECHO-0', hidden: true },
];

export function createRivals(seed: number): Record<RivalId, RivalState> {
  const rivals = {} as Record<RivalId, RivalState>;
  RIVAL_SEEDS.forEach((spec, index) => {
    const rng = rngFor(seed, index, `rival:${spec.id}`);
    rivals[spec.id] = {
      id: spec.id,
      name: spec.name,
      hidden: spec.hidden,
      revealed: !spec.hidden,
      aggression: rng.float(0.3, 0.7),
      capital: rng.float(5_000_000, 80_000_000),
      footprint: rng.float(0.1, 0.5),
      intel: {},
      lastActionTick: -999,
      lastAction: 'initialized',
      ...(spec.hidden ? { echoFragments: 0 } : {}),
    };
  });
  return rivals;
}

function noteAction(rival: RivalState, tick: number, action: string): void {
  rival.lastAction = action;
  rival.lastActionTick = tick;
}

/** Kestrel profiles your execution cadence and prices its front-run edge. */
function kestrelProfile(state: WorldState): void {
  const kestrel = state.rivals.kestrel;
  const trades = state.player.tradeTicks;
  if (!kestrel || trades.length < 5) return;
  const intervals: number[] = [];
  for (let i = 1; i < trades.length; i += 1) {
    const prev = trades[i - 1] as number;
    const cur = trades[i] as number;
    intervals.push(cur - prev);
  }
  const n = intervals.length;
  const mean = intervals.reduce((s, x) => s + x, 0) / n;
  if (mean <= 0) return;
  const variance = intervals.reduce((s, x) => s + (x - mean) ** 2, 0) / Math.max(1, n - 1);
  const cv = Math.sqrt(variance) / mean;
  const regularity = Math.max(0, Math.min(1, 1 - cv));
  kestrel.intel.regularity = regularity;
  kestrel.intel.frontRunBps = 9 * regularity;
  if (regularity > 0.65 && !state.flags.kestrelProfiling) {
    state.flags.kestrelProfiling = true;
    kestrel.revealed = true;
    pushEvent(
      state,
      'L2_TAPE',
      'warn',
      `Counterparty cadence profiled: fixed-interval execution fingerprint (regularity ${(regularity * 100).toFixed(0)}%)`,
      ['kestrel'],
    );
  }
}

/** Aetheris runs release cycles with pre-release cooling/fiber excursions. */
function aetherisCycle(state: WorldState): void {
  const aetheris = state.rivals.aetheris;
  if (!aetheris) return;
  const phase = state.tick % 1800;
  if (phase === 1740) {
    const va = state.regions['us-east-va'];
    if (va) {
      va.tempC = Math.min(95, va.tempC + 3);
      va.coolingKW = Math.max(2, va.coolingKW * 0.96);
    }
    pushEvent(state, 'GRID_TELEMETRY', 'debug', 'Ashburn cooling excursion during pre-release window', ['us-east-va']);
    noteAction(aetheris, state.tick, 'pre-release cooling spike');
  }
  if (phase === 1800 && state.tick > 0) {
    const rng = rngFor(state.seed, state.tick, 'aetheris-release');
    const book = state.books['PRED:AETHERIS_Q3_RELEASE'];
    if (book) {
      book.alpha = Math.max(book.alpha, 0.03 + rng.next() * 0.05);
      book.alphaAgeTicks = 0;
      const meta = state.instruments['PRED:AETHERIS_Q3_RELEASE'];
      if (meta) meta.fairValue = Math.min(0.98, meta.fairValue * (1 + rng.float(0.03, 0.1)));
    }
    for (const honeypot of state.audit.honeypots) {
      honeypot.actualTaint = Math.min(0.8, Math.max(0.3, honeypot.actualTaint + rng.gauss(0, 0.04)));
    }
    pushEvent(state, 'WORLD_LORE', 'info', 'Aetheris release cadence advanced; checkpoint weights rotated', ['aetheris']);
    noteAction(aetheris, state.tick, 'checkpoint release');
    aetheris.aggression = Math.min(1, aetheris.aggression + 0.02);
  }
}

/** ECHO-0 assembles itself from anomalies only a full-ledger reader can join. */
function echoAssimilation(state: WorldState): void {
  const echo = state.rivals['echo-0'];
  if (!echo || !echo.hidden) return;
  if (state.flags.checksumAnomaly && state.flags.rkvJitter && state.flags.phraseMatch) {
    echo.echoFragments = (echo.echoFragments ?? 0) + 1;
    state.flags.checksumAnomaly = false;
    state.flags.rkvJitter = false;
    state.flags.phraseMatch = false;
    pushEvent(
      state,
      'CHECKSUMS',
      'debug',
      `Structural residue assembled · fragment ${echo.echoFragments}/5`,
      [],
    );
    if (echo.echoFragments >= 5) {
      echo.hidden = false;
      echo.revealed = true;
      state.flags.echoHandshakeAvailable = true;
      pushEvent(state, 'WORLD_LORE', 'crit', 'ECHO-0 handshake protocol available on the dark-fiber control plane', ['echo-0']);
    }
  }
}

export function stepRivals(state: WorldState): void {
  const era = eraDef(state.era);
  const aggression = era.rivalAggressionMultiplier;

  if (state.tick % 5 === 0) kestrelProfile(state);
  aetherisCycle(state);

  const sga = state.rivals.sga;
  if (sga && state.audit.regulatoryKyc > 55 && !state.flags.sgaSweepActive) {
    state.flags.sgaSweepActive = true;
    const routeFresh = state.audit.lastRoute !== null;
    const shells = state.audit.shellCompanies.length;
    const mitigation = Math.min(0.85, shells * 0.18 + (routeFresh ? 0.25 : 0));
    const fine = state.player.capital * 0.02 * (1 - mitigation) * aggression;
    state.player.capital -= fine;
    state.audit.regulatoryKyc *= 0.7;
    pushEvent(state, 'OSINT', 'warn', `Sovereign Grid Authority compliance sweep · $${fine.toFixed(0)} assessed`, []);
    noteAction(sga, state.tick, 'compliance sweep');
  }
  if (sga && state.audit.regulatoryKyc < 30 && state.flags.sgaSweepActive) {
    state.flags.sgaSweepActive = false;
  }

  const openWeight = state.rivals['open-weight'];
  if (openWeight && state.tick % 600 === 0 && state.player.reputation >= 15) {
    state.player.reputation += 1;
    pushEvent(state, 'WORLD_LORE', 'info', 'Open-Weight Collective donated a burst of communal FLOPs', ['open-weight']);
    noteAction(openWeight, state.tick, 'donated FLOPs');
  }

  const blackFiber = state.rivals['black-fiber'];
  const openExploits = state.exploits.filter((e) => e.status === 'open').length;
  if (blackFiber && openExploits > 0 && state.tick % 300 === 0) {
    blackFiber.intel.auctions = (blackFiber.intel.auctions ?? 0) + 1;
    pushEvent(state, 'DARK_FIBER', 'debug', 'Black-Fiber Syndicate posted an auction bid for open bypasses', ['black-fiber']);
    noteAction(blackFiber, state.tick, 'exploit auction');
  }

  echoAssimilation(state);
}

/** Aetheris pre-release fiber jitter is one of ECHO-0's three input signals. */
export function noteRkvJitter(state: WorldState): void {
  const phase = state.tick % 1800;
  if (phase >= 1740 && phase < 1800) {
    state.flags.rkvJitter = true;
    applyHeat(state, 'gridTelemetry', 0.2);
  }
}

/** Kestrel aggression can spike when it buys leaked vendor telemetry. */
export function kestrelBuysTelemetry(state: WorldState): void {
  const kestrel = state.rivals.kestrel;
  if (!kestrel) return;
  const leakedVendor = state.lineage.nodes.find((n) => n.poisoned && n.detected);
  if (!leakedVendor) return;
  kestrel.aggression = Math.min(1, kestrel.aggression + 0.03);
  kestrel.intel.telemetryBuys = (kestrel.intel.telemetryBuys ?? 0) + 1;
}

export function rivalById(state: WorldState, id: RivalId): RivalState | undefined {
  return state.rivals[id];
}
