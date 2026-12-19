/**
 * Three-vector Audit Heat, honeypots, shell-company dilution and multi-hop
 * stealth routing. Every heat number is a real accumulator driven by the
 * systems that generate it; nothing is nudged by hand.
 */

import { rngFor } from './prng';
import { fiberLatencyMs } from './grid';
import { pushEvent } from './log';
import type {
  Honeypot,
  ProxyRoute,
  RelayNode,
  ShellLlc,
  WorldState,
} from './types';

export function applyHeat(state: WorldState, vector: 'gridTelemetry' | 'regulatoryKyc' | 'corporateThreat', amount: number): void {
  state.audit[vector] = Math.min(100, Math.max(0, state.audit[vector] + amount));
}

export function peakHeat(state: WorldState): number {
  return Math.max(state.audit.gridTelemetry, state.audit.regulatoryKyc, state.audit.corporateThreat);
}

/** Heat the grid physically justifies: utilization spikes + hot chassis. */
export function thermalHeatTarget(state: WorldState): number {
  let utilSum = 0;
  let count = 0;
  let peakTemp = 0;
  for (const region of Object.values(state.regions)) {
    utilSum += region.utilization;
    count += 1;
    peakTemp = Math.max(peakTemp, region.tempC);
  }
  const avgUtil = count > 0 ? utilSum / count : 0;
  return Math.min(100, 0.5 * avgUtil * avgUtil * 100 + 2.5 * Math.max(0, peakTemp - 80));
}

/**
 * One audit tick. Heat rises to the physically justified level instantly and
 * decays 3%/tick for grid telemetry, 0.5%/tick for the other two vectors.
 * Enforcement fires at hard thresholds.
 */
export function stepAudit(state: WorldState): void {
  const target = thermalHeatTarget(state);
  state.audit.gridTelemetry = Math.max(target, state.audit.gridTelemetry * 0.97);
  const shellDilution = state.audit.shellCompanies.reduce((s, c) => s + c.heatDilution, 0);
  state.audit.regulatoryKyc = Math.max(0, state.audit.regulatoryKyc * 0.995 - shellDilution * 0.02);
  state.audit.corporateThreat = Math.max(0, state.audit.corporateThreat * 0.995);

  // Utility throttling: hot meters invite a cooling cap.
  if (state.audit.gridTelemetry > 85) {
    const hottest = Object.values(state.regions).sort((a, b) => b.tempC - a.tempC)[0];
    if (hottest && hottest.tempC > 82) {
      hottest.coolingKW = Math.max(2, hottest.coolingKW * 0.985);
      pushEvent(state, 'GRID_TELEMETRY', 'warn', `Utility meter flag in ${hottest.id}: cooling capped`, [hottest.id]);
    }
  }

  // Regulatory freeze.
  if (state.audit.regulatoryKyc > 90) {
    const freeze = state.player.capital * 0.05;
    state.player.capital -= freeze;
    state.audit.regulatoryKyc *= 0.85;
    pushEvent(state, 'OSINT', 'crit', `Account freeze: $${freeze.toFixed(0)} held by compliance`, []);
  }

  // Corporate red-team probe.
  if (state.audit.corporateThreat > 90) {
    const rng = rngFor(state.seed, state.tick, 'red-team');
    const target = rng.pick(state.agents);
    if (target) {
      target.status = 'quarantined';
      target.quarantinedUntilTick = state.tick + 90;
      target.trueCalibration = Math.max(0, target.trueCalibration - 0.04);
      pushEvent(state, 'OSINT', 'crit', `Counter-probe quarantined agent ${target.id}`, [target.id]);
    }
    state.audit.corporateThreat *= 0.8;
  }

  // Hourly shell-company upkeep.
  if (state.tick % 60 === 0) {
    const upkeep = state.audit.shellCompanies.reduce((s, c) => s + c.upkeepPerHour, 0);
    state.player.capital -= upkeep;
  }
}

// ---------------------------------------------------------------------------
// Honeypots
// ---------------------------------------------------------------------------

export function createHoneypots(seed: number): Honeypot[] {
  const rng = rngFor(seed, 0, 'honeypots');
  const vendors = ['helios-clean', 'openweight-lora', 'sable-synthetic-v2'];
  return vendors.map((vendorId, i) => ({
    id: `hp-${i}`,
    vendorId,
    label: `${vendorId} premium dataset · 99.2% verified`,
    advertisedPurity: 0.992,
    actualTaint: rng.float(0.4, 0.65),
    ingested: false,
    discovered: false,
  }));
}

export function ingestFeed(state: WorldState, vendorId: string, agentId: string): boolean {
  const agent = state.agents.find((a) => a.id === agentId);
  const node = state.lineage.nodes.find((n) => n.id === vendorId);
  if (!agent || !node) return false;
  const honeypot = state.audit.honeypots.find((h) => h.vendorId === vendorId && !h.discovered);
  if (honeypot) {
    honeypot.ingested = true;
    state.flags.honeypotIngested = true;
    // Bait: advertised purity, actual taint. The agent really does get poisoned.
    node.purity = Math.min(node.purity, 1 - honeypot.actualTaint);
    pushEvent(state, 'AGENT_CALIBRATION', 'warn', `${agent.id} ingested ${vendorId} feed · observed purity ${honeypot.advertisedPurity.toFixed(3)}`, [vendorId, agent.id]);
  } else {
    pushEvent(state, 'VENDOR_CHANGELOG', 'info', `${agent.id} subscribed to ${vendorId}`, [vendorId, agent.id]);
  }
  if (!agent.feedVendorIds.includes(vendorId)) agent.feedVendorIds.push(vendorId);
  return true;
}

export function auditVendor(state: WorldState, vendorId: string): { purity: number; honeypot: boolean } | null {
  const node = state.lineage.nodes.find((n) => n.id === vendorId);
  if (!node) return null;
  const honeypot = state.audit.honeypots.find((h) => h.vendorId === vendorId);
  if (honeypot) honeypot.discovered = true;
  node.detected = true;
  node.discoveredAtTick = state.tick;
  pushEvent(state, 'OSINT', 'info', `Vendor audit complete: ${vendorId} purity ${(node.purity * 100).toFixed(1)}%`, [vendorId]);
  return { purity: node.purity, honeypot: Boolean(honeypot) };
}

// ---------------------------------------------------------------------------
// Shell companies
// ---------------------------------------------------------------------------

const JURISDICTIONS: Record<string, { dilution: number; setup: number; upkeep: number }> = {
  delaware: { dilution: 0.15, setup: 18_000, upkeep: 300 },
  cayman: { dilution: 0.35, setup: 42_000, upkeep: 700 },
  estonia: { dilution: 0.2, setup: 22_000, upkeep: 380 },
  singapore: { dilution: 0.25, setup: 30_000, upkeep: 520 },
};

export function leaseShell(state: WorldState, jurisdiction: string): ShellLlc | null {
  const spec = JURISDICTIONS[jurisdiction] ?? JURISDICTIONS.delaware;
  if (!spec || state.player.capital < spec.setup) return null;
  state.player.capital -= spec.setup;
  const shell: ShellLlc = {
    id: `shell-${jurisdiction}-${state.audit.shellCompanies.length}`,
    name: `${jurisdiction.toUpperCase()} HOLDINGS ${state.audit.shellCompanies.length + 1}`,
    jurisdiction,
    upkeepPerHour: spec.upkeep,
    heatDilution: spec.dilution,
    registered: true,
  };
  state.audit.shellCompanies.push(shell);
  pushEvent(state, 'OSINT', 'info', `Shell registered: ${shell.name}`, [shell.id]);
  return shell;
}

// ---------------------------------------------------------------------------
// Multi-hop stealth routing
// ---------------------------------------------------------------------------

interface RouteCandidate {
  hops: RelayNode[];
  latencyMs: number;
  score: number;
}

/**
 * Enumerate simple paths up to 4 relays and score:
 *   score = latency + 0.6 · maxHeat · 0.75^hops
 * Attribution dilutes geometrically with hops while latency accumulates
 * linearly - the real trade-off behind proxy chains.
 */
export function findLowestHeatRoute(state: WorldState, fromRegion: string, toRegion: string): ProxyRoute | null {
  const relays = state.relays;
  const candidates: RouteCandidate[] = [];

  const visit = (path: RelayNode[], latency: number): void => {
    if (path.length > 4) return;
    const last = path[path.length - 1];
    if (last) {
      const arrival = path.length > 1
        ? fiberLatencyMs(last.regionId, toRegion) / 2
        : fiberLatencyMs(fromRegion, toRegion);
      const maxHeat = Math.max(...path.map((r) => r.attributionHeat));
      const hops = path.length;
      const totalLatency = latency + Math.max(2, arrival);
      candidates.push({
        hops: [...path],
        latencyMs: Math.round(totalLatency),
        score: totalLatency + 0.6 * maxHeat * Math.pow(0.75, hops),
      });
    }
    for (const next of relays) {
      if (path.some((r) => r.id === next.id)) continue;
      if (path.length > 0 && next.regionId === last?.regionId) continue;
      const leg = path.length === 0
        ? fiberLatencyMs(fromRegion, next.regionId) / 2 + next.latencyMs
        : fiberLatencyMs(last?.regionId ?? fromRegion, next.regionId) / 2 + next.latencyMs;
      visit([...path, next], latency + Math.max(2, leg));
      if (path.length === 0) break; // first hop choices only matter once each
    }
  };
  visit([], 0);

  if (candidates.length === 0) return null;
  candidates.sort((a, b) => a.score - b.score || a.latencyMs - b.latencyMs);
  const best = candidates[0];
  if (!best) return null;
  const maxHeat = Math.max(...best.hops.map((r) => r.attributionHeat));
  return {
    hops: best.hops.map((r) => r.id),
    latencyMs: best.latencyMs,
    attributionHeat: Math.round(maxHeat * Math.pow(0.75, best.hops.length) * 100) / 100,
    costPerHour: best.hops.length * 45,
  };
}

export function routeProxy(state: WorldState, fromRegion: string, toRegion: string): ProxyRoute | null {
  const route = findLowestHeatRoute(state, fromRegion, toRegion);
  if (!route) return null;
  state.audit.lastRoute = route;
  // Attribution dilution lowers KYC pressure; hop latency is the price.
  state.audit.regulatoryKyc = Math.max(0, state.audit.regulatoryKyc * 0.85);
  pushEvent(
    state,
    'DARK_FIBER',
    'info',
    `Proxy route ${route.hops.length} hops · ${route.latencyMs}ms · attrib ${route.attributionHeat.toFixed(1)}`,
    route.hops,
  );
  return route;
}

export function upgradeCooling(state: WorldState, regionId: string, kw: number, costUsd: number): boolean {
  const region = state.regions[regionId];
  if (!region || kw <= 0 || state.player.capital < costUsd) return false;
  state.player.capital -= costUsd;
  region.coolingKW += kw;
  pushEvent(state, 'GRID_TELEMETRY', 'info', `${regionId} cooling upgraded +${kw}kW`, [regionId]);
  return true;
}
