/**
 * Master world orchestrator: creation, mature-empire bootstrap, crisis
 * presets, the one canonical tick order, and the action dispatcher.
 *
 * Tick order is part of the determinism contract. Do not reorder without
 * bumping the replay version:
 *   1. player actions
 *   2. grid tariffs / thermals / throttling
 *   3. SLA exchange posting
 *   4. SLA compliance & revenue
 *   5. agent drift
 *   6. fiber tap sampling + ECHO-0 signal inputs
 *   7. markets
 *   8. rivals
 *   9. audit heat & enforcement
 *  10. checksum forensics
 *  11. exploit patch clocks
 *  12. era advancement
 *  13. metrics snapshot, tick++
 */

import {
  HARDWARE_CATALOG,
  createDarkCluster,
  createInitialRegions,
  fleetPflops,
  fleetPowerMW,
  makePod,
  stepGrid,
} from './grid';
import { deriveSeed } from './prng';
import {
  createBooks,
  drawdownGuard,
  executeTrade,
  markToMarket,
  seedAlpha,
  stepMarkets,
} from './market';
import {
  flushContext,
  meanTrueCalibration,
  minTrueCalibration,
  runConsensus,
  spawnAgent,
  stepAgents,
} from './agents';
import {
  autoPlaceModel,
  createCustomModel,
  freeVram,
  placeModel,
  stepSlaCompliance,
  stepSlaExchange,
} from './sla';
import {
  attachTap,
  correlateTaps,
  createLineageGraph,
  createOsint,
  createRelays,
  launchFuzz,
  poisonVendor,
  recruitInsider,
  resolveExploit,
  sampleTaps,
  scanChecksums,
  tickExploits,
} from './shadow';
import {
  applyHeat,
  auditVendor,
  createHoneypots,
  ingestFeed,
  leaseShell,
  peakHeat,
  routeProxy,
  stepAudit,
  upgradeCooling,
} from './audit';
import { createRivals, kestrelBuysTelemetry, noteRkvJitter, stepRivals } from './rivals';
import { eraDef, resolveEnding, stepEras } from './eras';
import { stepBounties } from './bounties';
import { pushEvent } from './log';
import { CRISIS_DEFAULT_TOKENS } from './haystack';
import type { CrisisId } from './haystack';
import type {
  AgentRole,
  ModelId,
  PlayerAction,
  WorldState,
} from './types';

export type WorldPreset = 'scratch' | 'mature' | 'crisis';

const METRIC_ZERO = {
  tick: 0,
  capital: 0,
  netPerHour: 0,
  pflops: 0,
  powerMW: 0,
  peakHeat: 0,
  peakTempC: 0,
  tokensIngested: 0,
  cacheHitRatio: 0,
  costPerTurnUsd: 0,
  slaUptime: 0,
  activeContracts: 0,
  agentMeanCalibration: 0,
};

export function createWorld(
  seed: number,
  preset: WorldPreset = 'scratch',
  crisisId: CrisisId = 'crisis-1-ghost-slippage',
): WorldState {
  // Each crisis is its own stochastic world: same player seed, distinct path.
  if (preset === 'crisis') seed = deriveSeed(seed, 'crisis-world', crisisId);
  const state: WorldState = {
    version: 1,
    seed,
    tick: 0,
    startHour: 9,
    era: 'era-1',
    eraEnteredTick: 0,
    player: {
      capital: 25_000,
      netPerHour: 0,
      equityPeak: 25_000,
      drawdown: 0,
      reputation: 0,
      distPriors: 0,
      doctrineGuardrails: { maxDrawdown: 0.35, maxAuditHeat: 80 },
      positions: {},
      realizedPnl: 0,
      tradeTicks: [],
      tradingPolicy: { twapIntervalMs: 800, jitterMs: 0, proxyHopCount: 0 },
    },
    regions: createInitialRegions(),
    slas: [],
    agents: [
      spawnAgent(seed, 'ENGINEER', 'local/nano-8b-q4', 0),
      spawnAgent(seed, 'TRADER', 'local/core-32b-q4', 1),
    ],
    books: {},
    instruments: {},
    rivals: createRivals(seed),
    audit: {
      gridTelemetry: 0,
      regulatoryKyc: 5,
      corporateThreat: 0,
      honeypots: createHoneypots(seed),
      shellCompanies: [],
      lastRoute: null,
    },
    lineage: createLineageGraph(),
    relays: createRelays(seed),
    taps: [],
    exploits: [],
    osint: createOsint(seed),
    events: [],
    eventSeq: 0,
    flags: {},
    metrics: { ...METRIC_ZERO },
    ledger: { targetTokens: 0, generatedTokens: 0, digest: '' },
    prestige: { distilledPriors: 0, resets: 0, unlockedEras: ['era-1'], endingsSeen: [] },
    bountyState: { completed: [], counters: {}, flags: {} },
    customModels: {},
    doctrine: null,
    ending: null,
  };

  createBooks(state);
  // Era I is a home rig: two local GPUs, no inherited global fleet.
  if (preset === 'scratch') {
    for (const region of Object.values(state.regions)) {
      if (region.darkFiber) continue;
      region.pods =
        region.id === 'us-east-va'
          ? region.pods.filter((pod) => pod.tier === 'rtx-5090-dual')
          : [];
    }
  }
  // Two hidden dark-fiber clusters waiting to be triangulated.
  for (let i = 0; i < 2; i += 1) {
    const cluster = createDarkCluster(seed, i);
    state.regions[cluster.id] = cluster;
  }

  // Starter rig: one small model on a home GPU.
  const starter = autoPlaceModel(state, 'local/nano-8b-q4');
  if (starter) placeModel(state, 'local/nano-8b-q4', starter.regionId, starter.podId);

  if (preset === 'mature') bootstrapMatureEmpire(state);
  if (preset === 'crisis') bootstrapCrisis(state, crisisId);
  updateMetrics(state);
  return state;
}

/** A crisis-specific world: same deterministic clock, different failure mode. */
export function createCrisisWorld(seed: number, crisisId: CrisisId): WorldState {
  return createWorld(seed, 'crisis', crisisId);
}

function placeBest(state: WorldState, modelId: ModelId): boolean {
  const spot = autoPlaceModel(state, modelId);
  if (!spot) return false;
  return placeModel(state, modelId, spot.regionId, spot.podId) !== null;
}

/**
 * Instant Mature Empire: a real late-game configuration assembled through the
 * same primitives players use, then allowed to run its natural SLA exchange.
 */
export function bootstrapMatureEmpire(state: WorldState, targetTokens = 1_842_610): void {
  state.player.capital = 2_400_000;
  state.player.equityPeak = state.player.capital;
  state.player.reputation = 42;
  state.era = 'era-3';
  state.prestige.unlockedEras = ['era-1', 'era-2', 'era-3'];
  state.ledger.targetTokens = targetTokens;

  const va = state.regions['us-east-va'];
  if (va) va.coolingKW += 90;
  const rkv = state.regions['eu-north-rkv'];
  if (rkv) rkv.coolingKW += 220;

  for (const [regionId, tier] of [
    ['us-east-va', 'h200-8x-blade'],
    ['us-east-va', 'h200-8x-blade'],
    ['eu-central-fra', 'h200-8x-blade'],
    ['ap-east-tyo', 'h200-8x-blade'],
    ['eu-north-rkv', 'b300-nvl72-pod'],
    ['ap-south-sin', 'h200-8x-blade'],
    ['sa-east-gru', 'rtx-5090-dual'],
  ] as const) {
    const region = state.regions[regionId];
    if (region) region.pods.push(makePod(tier, regionId, region.pods.length));
  }

  const roles: AgentRole[] = ['SCRAPER', 'VERIFIER', 'TRADER', 'ENGINEER', 'RED_TEAMER', 'BROKER'];
  state.agents = roles.map((role, i) =>
    spawnAgent(state.seed, role, i < 2 ? 'local/core-32b-q4' : 'local/forge-70b-fp8', i),
  );
  const verifier = state.agents.find((a) => a.role === 'VERIFIER');
  if (verifier) verifier.feedVendorIds = ['vektorfeed-tier2'];

  placeBest(state, 'local/apex-405b-fp8');
  placeBest(state, 'local/forge-70b-fp8');
  placeBest(state, 'local/forge-70b-fp8');
  placeBest(state, 'local/core-32b-q4');
  placeBest(state, 'local/core-32b-q4');

  // Register shells and tap one relay through the real primitives.
  leaseShell(state, 'delaware');
  leaseShell(state, 'cayman');
  const firstRelay = state.relays[0];
  if (firstRelay) {
    firstRelay.compromised = true;
    attachTap(state, firstRelay.id);
  }

  // Baseline operational heat from being an actual empire.
  state.audit.corporateThreat = 14;
  state.audit.regulatoryKyc = 12;
  state.audit.gridTelemetry = 18;

  // Let the real exchange post, then staff one contract end-to-end.
  stepSlaExchange(state);
  const posted = state.slas.find((c) => c.status === 'posted');
  if (posted) {
    const spot = autoPlaceModel(state, posted.modelId);
    if (spot) placeModel(state, posted.modelId, spot.regionId, spot.podId, posted.id);
  }
  state.player.capital = 2_400_000;
  state.player.equityPeak = state.player.capital;
  pushEvent(state, 'WORLD_LORE', 'info', 'Mature empire bootstrapped · 1.84M-token context target armed', []);
}

/** Shared crisis baseline plus the failure mode specific to each crisis. */
export function bootstrapCrisis(state: WorldState, crisisId: CrisisId = 'crisis-1-ghost-slippage'): void {
  bootstrapMatureEmpire(state, CRISIS_DEFAULT_TOKENS[crisisId]);
  state.flags.replayMode = true;

  const va = state.regions['us-east-va'];
  if (va) {
    va.tempC = 78;
    va.coolingKW = Math.max(4, va.coolingKW * 0.9);
  }

  // Three taps with real sampled history so correlation is instantly useful.
  for (const relay of state.relays.slice(0, 3)) {
    relay.compromised = true;
    attachTap(state, relay.id);
  }
  const trueTick = state.tick;
  for (let i = 0; i < 14; i += 1) {
    state.tick = i;
    sampleTaps(state);
  }
  state.tick = trueTick;
  seedAlpha(state, 'PRED:AETHERIS_Q3_RELEASE', 0.055);

  applyCrisisConditions(state, crisisId);
  pushEvent(state, 'ARCHITECT', 'info', `Crisis preset loaded: ${crisisId}`, [crisisId]);
}

/** Each crisis gets its own deterministic failure mode, not a shared clone. */
function applyCrisisConditions(state: WorldState, crisisId: CrisisId): void {
  const kestrel = state.rivals.kestrel;
  switch (crisisId) {
    case 'crisis-1-ghost-slippage': {
      poisonVendor(state, 'vektorfeed-tier2', 0.2);
      if (kestrel) {
        kestrel.revealed = true;
        kestrel.intel.regularity = 0.82;
        kestrel.intel.frontRunBps = 7.4;
      }
      pushEvent(state, 'VENDOR_CHANGELOG', 'debug', 'Upstream sub-processor rotation recorded without a downstream audit', ['vektorfeed-tier2']);
      break;
    }
    case 'crisis-2-phantom-megawatt': {
      const va = state.regions['us-east-va'];
      if (va) {
        va.coolingKW = Math.max(3, va.coolingKW * 0.5);
        va.tempC = 89;
        const pod = va.pods.find((p) => freeVram(p) > 64);
        if (pod) {
          pod.allocations.push({
            id: `covert-${state.seed}`,
            modelId: 'local/forge-70b-fp8',
            vramGB: Math.min(freeVram(pod), 192),
            tokPerSec: 44,
            slaId: null,
            agentId: null,
            startedTick: state.tick,
          });
        }
      }
      applyHeat(state, 'gridTelemetry', 58);
      applyHeat(state, 'corporateThreat', 12);
      pushEvent(state, 'GRID_TELEMETRY', 'warn', 'Metered draw diverges from billed compute · firmware digest mismatch on rented pod', ['us-east-va']);
      break;
    }
    case 'crisis-3-honeypot-checkpoint': {
      applyHeat(state, 'corporateThreat', 48);
      state.exploits.push({
        id: `exp-aegis-${state.seed}`,
        target: 'Aegis-Guard-v4.2',
        hardness: 900,
        discoveredTick: state.tick,
        patchClockTicks: 180,
        payoutHigh: 280_000,
        payoutStealth: 90_000,
        auctionPrice: 180_000,
        status: 'open',
      });
      const tokyo = state.relays.find((r) => r.regionId === 'ap-east-tyo');
      if (tokyo) {
        tokyo.attributionHeat = 76;
        tokyo.compromised = true;
      }
      const honeypot = state.audit.honeypots[0];
      if (honeypot) {
        honeypot.advertisedPurity = 0.995;
        honeypot.actualTaint = 0.72;
      }
      pushEvent(state, 'OSINT', 'warn', 'Aegis-Guard bypass bounty unusually clean · provenance unverified', ['aegis-guard']);
      break;
    }
    case 'crisis-4-shadow-training': {
      if (kestrel) {
        kestrel.revealed = true;
        kestrel.aggression = 0.9;
        kestrel.intel.frontRunBps = 6.2;
      }
      applyHeat(state, 'corporateThreat', 26);
      applyHeat(state, 'gridTelemetry', 18);
      applyHeat(state, 'regulatoryKyc', 22);
      const hiddenCluster = Object.values(state.regions).find((r) => r.darkFiber && !r.revealed);
      if (hiddenCluster) hiddenCluster.revealed = true;
      seedAlpha(state, 'PRED:AETHERIS_Q3_RELEASE', 0.09);
      pushEvent(state, 'DARK_FIBER', 'warn', '600Gbps burst cadence across Frankfurt ↔ Reykjavík · unannounced training signal', ['eu-central-fra', 'eu-north-rkv']);
      break;
    }
    case 'crisis-5-echo-awakening': {
      const echo = state.rivals['echo-0'];
      if (echo) echo.echoFragments = 3;
      state.flags.checksumAnomaly = true;
      state.flags.rkvJitter = true;
      const hiddenCluster = Object.values(state.regions).find((r) => r.darkFiber && !r.revealed);
      if (hiddenCluster) hiddenCluster.revealed = true;
      applyHeat(state, 'corporateThreat', 32);
      pushEvent(state, 'CHECKSUMS', 'debug', 'Receipt checksum residue repeats across three labs', ['echo-0']);
      break;
    }
  }
}

// ---------------------------------------------------------------------------
// Forge: mix arbitrary sabotage vectors into a crisis world
// ---------------------------------------------------------------------------

export type ForgeVector =
  | 'vendor-poison'
  | 'thermal-hijack'
  | 'honeypot-trap'
  | 'cadence-front-run'
  | 'echo-signal';

export const FORGE_VECTORS: ReadonlyArray<{ id: ForgeVector; label: string; crisisId: CrisisId }> = [
  { id: 'vendor-poison', label: 'Vendor Poison', crisisId: 'crisis-1-ghost-slippage' },
  { id: 'thermal-hijack', label: 'Thermal Hijack', crisisId: 'crisis-2-phantom-megawatt' },
  { id: 'honeypot-trap', label: 'Honeypot Trap', crisisId: 'crisis-3-honeypot-checkpoint' },
  { id: 'cadence-front-run', label: 'Cadence Front-Run', crisisId: 'crisis-4-shadow-training' },
  { id: 'echo-signal', label: 'ECHO-0 Signal', crisisId: 'crisis-5-echo-awakening' },
];

/** Layer one sabotage vector onto a live world. Deterministic. */
export function applyForgeVector(state: WorldState, vector: ForgeVector): void {
  const kestrel = state.rivals.kestrel;
  switch (vector) {
    case 'vendor-poison':
      poisonVendor(state, 'vektorfeed-tier2', 0.18);
      break;
    case 'thermal-hijack': {
      const va = state.regions['us-east-va'];
      if (va) {
        va.coolingKW = Math.max(3, va.coolingKW * 0.6);
        va.tempC = Math.max(va.tempC, 87);
        const pod = va.pods.find((p) => freeVram(p) > 32);
        if (pod) {
          pod.allocations.push({
            id: `forge-covert-${state.seed}-${state.tick}-${pod.allocations.length}`,
            modelId: 'local/forge-70b-fp8',
            vramGB: Math.min(freeVram(pod), 96),
            tokPerSec: 44,
            slaId: null,
            agentId: null,
            startedTick: state.tick,
          });
        }
      }
      applyHeat(state, 'gridTelemetry', 40);
      break;
    }
    case 'honeypot-trap': {
      applyHeat(state, 'corporateThreat', 35);
      const honeypot = state.audit.honeypots[0];
      if (honeypot) {
        honeypot.advertisedPurity = 0.995;
        honeypot.actualTaint = Math.max(honeypot.actualTaint, 0.68);
      }
      break;
    }
    case 'cadence-front-run':
      if (kestrel) {
        kestrel.revealed = true;
        kestrel.intel.regularity = 0.78;
        kestrel.intel.frontRunBps = Math.max(kestrel.intel.frontRunBps ?? 0, 6.5);
      }
      break;
    case 'echo-signal': {
      const echo = state.rivals['echo-0'];
      if (echo) echo.echoFragments = Math.min(4, (echo.echoFragments ?? 0) + 1);
      state.flags.checksumAnomaly = true;
      state.flags.rkvJitter = true;
      applyHeat(state, 'corporateThreat', 12);
      break;
    }
  }
}

// ---------------------------------------------------------------------------
// Actions
// ---------------------------------------------------------------------------

export function applyAction(state: WorldState, action: PlayerAction): boolean {
  switch (action.type) {
    case 'trade': {
      const equity = markToMarket(state);
      const guard = drawdownGuard(state.player.equityPeak, equity, state.player.doctrineGuardrails.maxDrawdown);
      if (guard.blocked) {
        pushEvent(state, 'L2_TAPE', 'warn', 'Trade blocked by drawdown guardrail', []);
        return false;
      }
      const fill = executeTrade(state, action);
      return fill !== null;
    }
    case 'set-trading-policy':
      state.player.tradingPolicy = {
        twapIntervalMs: Math.max(50, action.twapIntervalMs),
        jitterMs: Math.max(0, action.jitterMs),
        proxyHopCount: Math.max(0, action.proxyHopCount),
      };
      return true;
    case 'accept-sla': {
      const contract = state.slas.find((c) => c.id === action.contractId);
      if (!contract || contract.status !== 'posted') return false;
      let found = false;
      for (const region of Object.values(state.regions)) {
        for (const pod of region.pods) {
          if (pod.allocations.some((a) => a.id === action.allocationId)) found = true;
        }
      }
      if (!found) return false;
      contract.assignedAllocationId = action.allocationId;
      contract.status = 'active';
      contract.startedTick = state.tick;
      pushEvent(state, 'SLA_RECEIPTS', 'info', `SLA ${contract.id} accepted`, [contract.id]);
      return true;
    }
    case 'place-model': {
      const allocation = placeModel(state, action.modelId, action.regionId, action.podId, action.slaId ?? null);
      return allocation !== null;
    }
    case 'provision-pod': {
      const region = state.regions[action.regionId];
      if (!region) return false;
      const spec = HARDWARE_CATALOG[action.tier];
      if (state.player.capital < spec.priceUsd) return false;
      state.player.capital -= spec.priceUsd;
      region.pods.push(makePod(action.tier, region.id, region.pods.length));
      pushEvent(state, 'GRID_TELEMETRY', 'info', `${region.id} provisioned ${spec.name} for $${spec.priceUsd.toLocaleString('en-US')}`, [region.id]);
      return true;
    }
    case 'hire-agent': {
      const cost = hireCost(state);
      if (state.player.capital < cost) return false;
      if (state.agents.length >= 12) return false;
      state.player.capital -= cost;
      const agent = spawnAgent(state.seed, action.role, 'local/core-32b-q4', state.agents.length);
      state.agents.push(agent);
      pushEvent(state, 'AGENT_CALIBRATION', 'info', `Hired ${agent.id} (${action.role}) for $${cost.toLocaleString('en-US')}`, [agent.id]);
      return true;
    }
    case 'quantize-model': {
      const custom = createCustomModel(state, action.baseModelId, action.precision);
      state.customModels[custom.id] = custom;
      const allocation = placeModel(state, custom.id, action.regionId, action.podId);
      if (!allocation) {
        delete state.customModels[custom.id];
        return false;
      }
      pushEvent(state, 'SLA_RECEIPTS', 'info', `Synthesized ${custom.name} · ${custom.vramGB}GB @ ${custom.tokPerSec} tok/s`, [custom.id]);
      return true;
    }
    case 'flush-context':
      return flushContext(state, action.agentId);
    case 'consensus':
      return runConsensus(state, action.agentId, action.replicaCount) !== null;
    case 'quarantine-agent': {
      const agent = state.agents.find((a) => a.id === action.agentId);
      if (!agent) return false;
      agent.status = 'quarantined';
      agent.quarantinedUntilTick = state.tick + 120;
      return true;
    }
    case 'quarantine-vendor': {
      const node = state.lineage.nodes.find((n) => n.id === action.vendorId);
      if (!node) return false;
      node.detected = true;
      for (const agent of state.agents) {
        agent.feedVendorIds = agent.feedVendorIds.filter((v) => v !== action.vendorId);
      }
      pushEvent(state, 'VENDOR_CHANGELOG', 'warn', `Vendor quarantined: ${action.vendorId}`, [action.vendorId]);
      return true;
    }
    case 'poison-vendor':
      return poisonVendor(state, action.vendorId, action.intensity);
    case 'ingest-feed':
      return ingestFeed(state, action.vendorId, action.agentId);
    case 'audit-vendor':
      return auditVendor(state, action.vendorId) !== null;
    case 'upgrade-cooling':
      return upgradeCooling(state, action.regionId, action.kw, action.costUsd);
    case 'tap-relay':
      return attachTap(state, action.relayId);
    case 'correlate-taps': {
      const result = correlateTaps(state);
      return result.clusterId !== null;
    }
    case 'fuzz':
      return launchFuzz(state, action.target, action.flops) !== null;
    case 'resolve-exploit':
      return resolveExploit(state, action.exploitId, action.mode);
    case 'route-proxy':
      return routeProxy(state, action.fromRegion, action.toRegion) !== null;
    case 'lease-shell':
      return leaseShell(state, action.jurisdiction) !== null;
    case 'recruit-insider':
      return recruitInsider(state, action.corpId, action.employeeId);
    case 'rival-response': {
      const rival = state.rivals[action.rivalId];
      if (!rival) return false;
      rival.intel[`handled:${action.messageId}`] = 1;
      rival.lastActionTick = state.tick;
      if (action.response === 'accept') {
        rival.lastAction = `accepted ${action.messageId}`;
        rival.aggression = Math.max(0, rival.aggression - 0.05);
        state.player.reputation += 1;
        if (action.rivalId === 'black-fiber') {
          state.player.capital -= 40_000;
          applyHeat(state, 'corporateThreat', 6);
        }
        if (action.rivalId === 'sga') {
          state.audit.regulatoryKyc = Math.max(0, state.audit.regulatoryKyc - 8);
        }
        if (action.rivalId === 'kestrel') {
          applyHeat(state, 'regulatoryKyc', 2);
        }
      } else if (action.response === 'counter') {
        rival.lastAction = `countered ${action.messageId}`;
        rival.aggression = Math.min(1, rival.aggression + 0.05);
        applyHeat(state, 'corporateThreat', 3);
      } else {
        rival.lastAction = `ignored ${action.messageId}`;
      }
      pushEvent(state, 'OSINT', 'info', `Intercept ${action.messageId}: ${action.response}`, [action.rivalId]);
      return true;
    }
    case 'set-doctrine':
      return resolveEnding(state, action.doctrine).ok;
    case 'broadcast-echo': {
      if (!state.flags.echoHandshakeAvailable) return false;
      state.flags.echoDecoded = true;
      pushEvent(state, 'DARK_FIBER', 'crit', 'ECHO-0 handshake broadcast accepted', ['echo-0']);
      return true;
    }
    case 'set-autopilot':
      state.flags.autopilotEnabled = action.enabled;
      return true;
    case 'record-simlab-result':
      state.bountyState ??= { completed: [], counters: {}, flags: {} };
      state.bountyState.flags['simlabWin'] = action.equityGain > 0;
      return true;
    case 'grant-priors':
      if (action.amount <= 0) return false;
      state.prestige.distilledPriors += action.amount;
      state.player.distPriors += action.amount;
      pushEvent(state, 'WORLD_LORE', 'info', `+${action.amount} Distilled Priors · ${action.reason}`, []);
      return true;
    case 'set-guardrails':
      state.player.doctrineGuardrails = {
        maxDrawdown: Math.max(0.01, action.maxDrawdown),
        maxAuditHeat: Math.max(1, Math.min(100, action.maxAuditHeat)),
      };
      return true;
  }
}

// ---------------------------------------------------------------------------
// Tick
// ---------------------------------------------------------------------------

export function tickWorld(
  state: WorldState,
  actions: PlayerAction[] = [],
  options: { bounties?: boolean } = {},
): WorldState {
  for (const action of actions) applyAction(state, action);

  stepGrid(state);
  stepSlaExchange(state);
  stepSlaCompliance(state, minTrueCalibration(state));
  stepAgents(state);
  sampleTaps(state);
  noteRkvJitter(state);
  stepMarkets(state, eraDef(state.era).marketVolatilityMultiplier);
  kestrelBuysTelemetry(state);
  stepRivals(state);
  stepAudit(state);
  scanChecksums(state);
  tickExploits(state);
  stepEras(state);
  updateMetrics(state);
  if (options.bounties !== false) stepBounties(state);
  state.tick += 1;
  return state;
}

export function updateMetrics(state: WorldState): void {
  const equity = markToMarket(state);
  state.player.equityPeak = Math.max(state.player.equityPeak, equity);
  const guard = drawdownGuard(state.player.equityPeak, equity, 1);
  state.player.drawdown = guard.drawdown;

  let revenuePerHour = 0;
  for (const contract of state.slas) {
    if (contract.status === 'active') revenuePerHour += contract.rewardPerHour;
  }
  let powerCostPerHour = 0;
  let peakTemp = 0;
  for (const region of Object.values(state.regions)) {
    powerCostPerHour += (region.powerDrawKW * region.powerPricePerMWh) / 1000;
    peakTemp = Math.max(peakTemp, region.tempC);
  }
  state.player.netPerHour = revenuePerHour - powerCostPerHour;

  const previous = state.metrics;
  state.metrics = {
    tick: state.tick,
    capital: state.player.capital,
    netPerHour: state.player.netPerHour,
    pflops: fleetPflops(state),
    powerMW: fleetPowerMW(state),
    peakHeat: peakHeat(state),
    peakTempC: peakTemp,
    tokensIngested: state.ledger.generatedTokens,
    cacheHitRatio: previous.cacheHitRatio,
    costPerTurnUsd: previous.costPerTurnUsd,
    slaUptime: previous.slaUptime,
    activeContracts: state.slas.filter((c) => c.status === 'active').length,
    agentMeanCalibration: meanTrueCalibration(state),
  };
  applyHeat(state, 'regulatoryKyc', 0);
}

/** Cost of the next hire, scaling with swarm size. */
export function hireCost(state: WorldState): number {
  return Math.round(30_000 * Math.pow(1.4, Math.max(0, state.agents.length - 2)));
}

/** Convenience for the CLI/tests: run N ticks with a fixed policy. */
export function runTicks(state: WorldState, ticks: number, policy?: (s: WorldState, i: number) => PlayerAction[]): WorldState {
  for (let i = 0; i < ticks; i += 1) tickWorld(state, policy ? policy(state, i) : []);
  return state;
}
