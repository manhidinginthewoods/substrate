/**
 * Shadow layer: data-lineage DAG poisoning, passive fiber taps with real
 * correlation math, adversarial fuzzing, and the corporate human layer.
 */

import { hashString, rngFor } from './prng';
import { applyHeat } from './audit';
import { pushEvent } from './log';
import type {
  CorpOsint,
  EmployeeProfile,
  Exploit,
  LineageEdge,
  LineageGraph,
  LineageNode,
  RelayNode,
  RelayTap,
  WorldState,
} from './types';

// ---------------------------------------------------------------------------
// Data lineage DAG
// ---------------------------------------------------------------------------

interface LineageSeed {
  id: string;
  name: string;
  kind: LineageNode['kind'];
  purity: number;
}

const LINEAGE_SEEDS: readonly LineageSeed[] = [
  { id: 'vektorfeed-tier2', name: 'VektorFeed-Tier2', kind: 'broker', purity: 0.97 },
  { id: 'sable-synthetic-v2', name: 'Sable-Synthetic-v2', kind: 'vendor', purity: 0.99 },
  { id: 'helios-clean', name: 'HeliosClean Data', kind: 'vendor', purity: 0.99 },
  { id: 'openweight-lora', name: 'OpenWeight-LoRA Commons', kind: 'vendor', purity: 0.95 },
  { id: 'aetheris-train', name: 'Aetheris Training Pipeline', kind: 'trainer', purity: 1 },
  { id: 'kestrel-quant', name: 'Kestrel Quant Research', kind: 'trainer', purity: 1 },
  { id: 'aegis-guard', name: 'Aegis Guard v4.2', kind: 'model', purity: 1 },
  { id: 'helix-risk', name: 'Helix Risk Models', kind: 'model', purity: 1 },
];

const LINEAGE_EDGES: ReadonlyArray<readonly [string, string, number]> = [
  ['sable-synthetic-v2', 'vektorfeed-tier2', 0.55],
  ['vektorfeed-tier2', 'aetheris-train', 0.4],
  ['helios-clean', 'aetheris-train', 0.5],
  ['openweight-lora', 'helix-risk', 0.7],
  ['aetheris-train', 'aegis-guard', 0.8],
  ['kestrel-quant', 'helix-risk', 0.5],
];

export function createLineageGraph(): LineageGraph {
  return {
    nodes: LINEAGE_SEEDS.map((s) => ({
      id: s.id,
      name: s.name,
      kind: s.kind,
      purity: s.purity,
      poisoned: false,
      detected: false,
      discoveredAtTick: null,
    })),
    edges: LINEAGE_EDGES.map(([from, to, weight]) => ({ from, to, weight })),
  };
}

/** Kahn topological sort; returns ids in dependency order. */
export function topoOrder(graph: LineageGraph): string[] {
  const indegree = new Map<string, number>();
  for (const node of graph.nodes) indegree.set(node.id, 0);
  for (const edge of graph.edges) indegree.set(edge.to, (indegree.get(edge.to) ?? 0) + 1);
  const queue: string[] = [];
  for (const [id, deg] of indegree) if (deg === 0) queue.push(id);
  const order: string[] = [];
  while (queue.length > 0) {
    const id = queue.shift() as string;
    order.push(id);
    for (const edge of graph.edges) {
      if (edge.from !== id) continue;
      const next = (indegree.get(edge.to) ?? 1) - 1;
      indegree.set(edge.to, next);
      if (next === 0) queue.push(edge.to);
    }
  }
  // Cycles are not expected, but degrade gracefully.
  for (const node of graph.nodes) if (!order.includes(node.id)) order.push(node.id);
  return order;
}

/** Effective purity flowing out of every node, computed from the DAG. */
export function effectivePurity(graph: LineageGraph): Map<string, number> {
  const out = new Map<string, number>();
  const order = topoOrder(graph);
  const incoming = new Map<string, LineageEdge[]>();
  for (const edge of graph.edges) {
    const list = incoming.get(edge.to) ?? [];
    list.push(edge);
    incoming.set(edge.to, list);
  }
  for (const id of order) {
    const node = graph.nodes.find((n) => n.id === id);
    const own = node ? node.purity : 1;
    const upstream = incoming.get(id) ?? [];
    const totalWeight = upstream.reduce((s, e) => s + e.weight, 0);
    if (totalWeight <= 0) {
      out.set(id, own);
      continue;
    }
    let weighted = 0;
    for (const edge of upstream) weighted += (out.get(edge.from) ?? 1) * edge.weight;
    out.set(id, Math.max(0, Math.min(1, own * (weighted / totalWeight))));
  }
  return out;
}

/**
 * Inject poison upstream. Purity propagates downstream and sloppy ratios risk
 * a corporate threat-intel response - the larger the injection, the sooner.
 */
export function poisonVendor(state: WorldState, vendorId: string, intensity: number): boolean {
  const node = state.lineage.nodes.find((n) => n.id === vendorId);
  if (!node) return false;
  const clamped = Math.max(0, Math.min(1, intensity));
  node.poisoned = true;
  node.purity = Math.max(0, node.purity - clamped);
  applyHeat(state, 'corporateThreat', clamped * 18);
  pushEvent(
    state,
    'VENDOR_CHANGELOG',
    clamped > 0.35 ? 'warn' : 'info',
    `${node.name} upstream composition changed · integrity index ${(node.purity * 100).toFixed(1)}`,
    [node.id],
  );
  if (clamped > 0.35) {
    pushEvent(
      state,
      'OSINT',
      'crit',
      `Downstream audit variance on ${node.name} exceeds tolerance band`,
      [node.id],
    );
  }
  return true;
}

export interface LineageAuditReport {
  flagged: Array<{ id: string; name: string; purity: number }>;
  worstNodeId: string | null;
  worstPurity: number;
  poisonedDetected: number;
}

/** Cross-check the whole DAG; flags nodes whose effective purity is unsafe. */
export function auditLineage(state: WorldState): LineageAuditReport {
  const effective = effectivePurity(state.lineage);
  const flagged: LineageAuditReport['flagged'] = [];
  let worstNodeId: string | null = null;
  let worstPurity = 1;
  let poisonedDetected = 0;
  for (const node of state.lineage.nodes) {
    const purity = effective.get(node.id) ?? node.purity;
    if (purity < worstPurity) {
      worstPurity = purity;
      worstNodeId = node.id;
    }
    if (purity < 0.85) {
      flagged.push({ id: node.id, name: node.name, purity });
      if (!node.detected) {
        node.detected = true;
        node.discoveredAtTick = state.tick;
        if (node.poisoned) poisonedDetected += 1;
      }
    }
  }
  if (flagged.length > 0) {
    pushEvent(
      state,
      'OSINT',
      'warn',
      `Lineage audit: ${flagged.length} node(s) below purity floor · worst ${worstPurity.toFixed(3)}`,
      flagged.map((f) => f.id),
    );
  }
  return { flagged, worstNodeId, worstPurity, poisonedDetected };
}

// ---------------------------------------------------------------------------
// Fiber taps
// ---------------------------------------------------------------------------

const RELAY_REGIONS = ['us-east-va', 'eu-central-fra', 'ap-east-tyo', 'eu-north-rkv', 'ap-south-sin', 'sa-east-gru'];

export function createRelays(seed: number): RelayNode[] {
  const relays: RelayNode[] = [];
  let index = 0;
  for (const regionId of RELAY_REGIONS) {
    const count = regionId === 'eu-north-rkv' ? 2 : 1;
    for (let i = 0; i < count; i += 1) {
      const rng = rngFor(seed, index, `relay:${regionId}`);
      relays.push({
        id: `relay-${regionId}-${i}`,
        regionId,
        latencyMs: 4 + rng.int(18),
        attributionHeat: rng.int(30),
        bandwidthGbps: 100 + rng.int(700),
        compromised: false,
        tapped: false,
        darkClusterLink: null,
      });
      index += 1;
    }
  }
  return relays;
}

/** Attach a passive listener to a compromised relay. */
export function attachTap(state: WorldState, relayId: string): boolean {
  const relay = state.relays.find((r) => r.id === relayId);
  if (!relay || !relay.compromised || relay.tapped) return false;
  relay.tapped = true;
  const tap: RelayTap = { relayId, samples: [], attachedTick: state.tick };
  state.taps.push(tap);
  applyHeat(state, 'corporateThreat', 4);
  pushEvent(state, 'DARK_FIBER', 'info', `Passive listener attached at ${relayId}`, [relayId]);
  return true;
}

/**
 * Sample tapped flows. Bursts share a hidden global traffic signal, so
 * genuinely correlated relays show up as correlated series with real noise.
 */
export function sampleTaps(state: WorldState): void {
  if (state.taps.length === 0) return;
  const shared = rngFor(state.seed, state.tick, 'dark-traffic').next();
  for (const tap of state.taps) {
    const relay = state.relays.find((r) => r.id === tap.relayId);
    if (!relay) continue;
    const rng = rngFor(state.seed, state.tick, `tap:${tap.relayId}`);
    const hidden = relay.darkClusterLink !== null;
    const burst = hidden
      ? relay.bandwidthGbps * (0.05 + 0.25 * shared) + rng.float(0, 2)
      : relay.bandwidthGbps * rng.float(0.02, 0.2);
    const sample = {
      tick: state.tick,
      burstGbps: Math.round(burst * 100) / 100,
      cadenceMs: 40 + rng.int(200),
      destHash: hashString(`dest:${relay.regionId}:${Math.floor(state.tick / 60)}`).toString(16),
    };
    tap.samples.push(sample);
    if (tap.samples.length > 32) tap.samples.shift();
  }
}

export function pearson(a: number[], b: number[]): number {
  const n = Math.min(a.length, b.length);
  if (n < 4) return 0;
  const xa = a.slice(-n);
  const xb = b.slice(-n);
  const meanA = xa.reduce((s, x) => s + x, 0) / n;
  const meanB = xb.reduce((s, x) => s + x, 0) / n;
  let num = 0;
  let da = 0;
  let db = 0;
  for (let i = 0; i < n; i += 1) {
    const va = (xa[i] as number) - meanA;
    const vb = (xb[i] as number) - meanB;
    num += va * vb;
    da += va * va;
    db += vb * vb;
  }
  if (da === 0 || db === 0) return 0;
  return num / Math.sqrt(da * db);
}

/** Pairwise Pearson r between tapped relay burst series (UI triangulation). */
export function tapCorrelations(state: WorldState): Array<{ a: string; b: string; r: number }> {
  const active = state.taps.filter((tap) => tap.samples.length >= 8);
  const out: Array<{ a: string; b: string; r: number }> = [];
  for (let i = 0; i < active.length; i += 1) {
    for (let j = i + 1; j < active.length; j += 1) {
      const left = active[i];
      const right = active[j];
      if (!left || !right) continue;
      out.push({
        a: left.relayId,
        b: right.relayId,
        r: pearson(left.samples.map((s) => s.burstGbps), right.samples.map((s) => s.burstGbps)),
      });
    }
  }
  return out.sort((x, y) => y.r - x.r);
}

/** Live probability that a fuzz allocation finds a bypass. */
export function bypassProbability(target: string, flops: number): number {
  const hardness = TARGET_HARDNESS[target] ?? 500;
  return 1 - Math.exp(-Math.max(1, flops) / hardness);
}

export interface CorrelationResult {
  clusterId: string | null;
  relays: string[];
  meanCorrelation: number;
}

/**
 * Triangulate taps. A connected group of >= 3 relays whose burst series
 * correlate above 0.75 reveals an unlisted dark-fiber compute cluster.
 */
export function correlateTaps(state: WorldState): CorrelationResult {
  const active = state.taps.filter((t) => t.samples.length >= 8);
  if (active.length < 3) return { clusterId: null, relays: [], meanCorrelation: 0 };
  const series = active.map((t) => t.samples.map((s) => s.burstGbps));
  const adjacency = new Map<number, number[]>();
  let correlationSum = 0;
  let correlationCount = 0;
  for (let i = 0; i < active.length; i += 1) {
    for (let j = i + 1; j < active.length; j += 1) {
      const r = pearson(series[i] as number[], series[j] as number[]);
      correlationSum += r;
      correlationCount += 1;
      if (r > 0.75) {
        adjacency.set(i, [...(adjacency.get(i) ?? []), j]);
        adjacency.set(j, [...(adjacency.get(j) ?? []), i]);
      }
    }
  }
  // Largest connected component.
  const seen = new Set<number>();
  let best: number[] = [];
  for (let i = 0; i < active.length; i += 1) {
    if (seen.has(i)) continue;
    const stack = [i];
    const component: number[] = [];
    while (stack.length > 0) {
      const cur = stack.pop() as number;
      if (seen.has(cur)) continue;
      seen.add(cur);
      component.push(cur);
      for (const nxt of adjacency.get(cur) ?? []) if (!seen.has(nxt)) stack.push(nxt);
    }
    if (component.length > best.length) best = component;
  }
  const meanCorrelation = correlationCount > 0 ? correlationSum / correlationCount : 0;
  if (best.length < 3) {
    return { clusterId: null, relays: best.map((i) => active[i]?.relayId ?? ''), meanCorrelation };
  }

  const relays = best.map((i) => active[i]?.relayId ?? '');
  const hiddenClusters = Object.values(state.regions).filter((r) => r.darkFiber && !r.revealed);
  const cluster = hiddenClusters[0];
  if (!cluster) return { clusterId: null, relays, meanCorrelation };

  cluster.revealed = true;
  state.flags.darkClusterRevealed = true;
  for (const tap of state.taps) {
    if (relays.includes(tap.relayId)) {
      const relay = state.relays.find((r) => r.id === tap.relayId);
      if (relay) relay.darkClusterLink = cluster.id;
    }
  }
  const touchesRkv = relays.some((id) => id.includes('eu-north-rkv'));
  if (touchesRkv) state.flags.checksumAnomaly = true;
  pushEvent(
    state,
    'DARK_FIBER',
    'crit',
    `Correlated bursts across ${relays.length} relays revealed unlisted cluster ${cluster.id} (r̄=${meanCorrelation.toFixed(2)})`,
    relays,
  );
  return { clusterId: cluster.id, relays, meanCorrelation };
}

// ---------------------------------------------------------------------------
// Adversarial fuzzing
// ---------------------------------------------------------------------------

const TARGET_HARDNESS: Record<string, number> = {
  'Aegis-Guard-v4.2': 900,
  'Helios-Risk-v7': 650,
};

export function launchFuzz(state: WorldState, target: string, flops: number): Exploit | null {
  const hardness = TARGET_HARDNESS[target] ?? 500;
  const budget = Math.max(1, flops);
  const rng = rngFor(state.seed, state.tick, `fuzz:${target}`);
  const chance = 1 - Math.exp(-budget / hardness);
  applyHeat(state, 'corporateThreat', 3 + (budget / hardness) * 5);
  pushEvent(
    state,
    'DARK_FIBER',
    'debug',
    `Fuzz allocation ${budget.toFixed(0)} PFLOP-min against ${target} · bypass probability ${(chance * 100).toFixed(1)}%`,
    [target],
  );
  if (!rng.chance(chance)) return null;
  const payoutScale = 90 + hardness * 0.35;
  const exploit: Exploit = {
    id: `exp-${target.replace(/[^a-zA-Z0-9]/g, '-')}-${state.tick}`,
    target,
    hardness,
    discoveredTick: state.tick,
    patchClockTicks: 240,
    payoutHigh: Math.round(payoutScale * 3.2),
    payoutStealth: Math.round(payoutScale * 1.1),
    auctionPrice: Math.round(payoutScale * 2.1),
    status: 'open',
  };
  state.exploits.push(exploit);
  pushEvent(state, 'DARK_FIBER', 'warn', `Zero-day bypass discovered in ${target} · patch clock armed`, [exploit.id]);
  return exploit;
}

export function resolveExploit(state: WorldState, exploitId: string, mode: 'stealth' | 'burn' | 'auction'): boolean {
  const exploit = state.exploits.find((e) => e.id === exploitId);
  if (!exploit || exploit.status !== 'open') return false;
  if (mode === 'stealth') {
    exploit.status = 'stealth';
    state.player.capital += exploit.payoutStealth;
    applyHeat(state, 'corporateThreat', 8);
  } else if (mode === 'burn') {
    exploit.status = 'burned';
    state.player.capital += exploit.payoutHigh;
    applyHeat(state, 'corporateThreat', 35);
    state.flags.globalHotfix = true;
  } else {
    exploit.status = 'auctioned';
    state.player.capital += exploit.auctionPrice;
    const blackFiber = state.rivals['black-fiber'];
    if (blackFiber) {
      blackFiber.intel.weaponBuys = (blackFiber.intel.weaponBuys ?? 0) + 1;
      blackFiber.aggression = Math.min(1, blackFiber.aggression + 0.05);
    }
  }
  pushEvent(state, 'DARK_FIBER', 'info', `Exploit ${exploit.id} resolved via ${mode}`, [exploit.id]);
  return true;
}

export function tickExploits(state: WorldState): void {
  for (const exploit of state.exploits) {
    if (exploit.status !== 'open') continue;
    exploit.patchClockTicks -= 1;
    if (exploit.patchClockTicks <= 0) {
      exploit.status = 'patched';
      pushEvent(state, 'DARK_FIBER', 'warn', `Patch shipped for ${exploit.target}; bypass burned`, [exploit.id]);
    }
  }
}

// ---------------------------------------------------------------------------
// Corporate OSINT
// ---------------------------------------------------------------------------

const FIRST_NAMES = ['Mara', 'Ilya', 'Sana', 'Dorian', 'Yuki', 'Noor', 'Pieter', 'Ana', 'Ravi', 'Lin', 'Tomas', 'Keiko'];
const LAST_NAMES = ['Voss', 'Achterberg', 'Mbeki', 'Rusk', 'Tanaka', 'Haddad', 'Kowalski', 'Ferreira', 'Iyer', 'Chen', 'Novak', 'Sato'];
const ROLES = ['SRE Lead', 'Risk Quant', 'Chip Architect', 'Compliance Officer', 'Data Broker', 'Security Researcher'];
const CORPS = [
  { id: 'aetheris', name: 'Aetheris Labs' },
  { id: 'kestrel', name: 'Kestrel Quantitative' },
  { id: 'helios', name: 'Helios Energy' },
  { id: 'vertex', name: 'Vertex Fabrication' },
];

export function createOsint(seed: number): Record<string, CorpOsint> {
  const out: Record<string, CorpOsint> = {};
  for (const corp of CORPS) {
    const rng = rngFor(seed, 0, `osint:${corp.id}`);
    const employees: EmployeeProfile[] = [];
    for (let i = 0; i < 6; i += 1) {
      employees.push({
        id: `${corp.id}-emp-${i}`,
        name: `${rng.pick(FIRST_NAMES)} ${rng.pick(LAST_NAMES)}`,
        role: rng.pick(ROLES),
        clearance: rng.intBetween(1, 5),
        loyalty: rng.float(0.25, 0.95),
        burnout: rng.float(0.05, 0.9),
        recruited: false,
      });
    }
    out[corp.id] = {
      corpId: corp.id,
      name: corp.name,
      employees,
      leakedMemos: [
        `${corp.name} internal: "do not route procurement through the Tier-2 sub-processor without audit sign-off"`,
        `${corp.name} ops: "chiller headroom in Ashburn is below the 12% planning buffer"`,
      ],
      insiderAccess: 0,
    };
  }
  return out;
}

export function recruitInsider(state: WorldState, corpId: string, employeeId: string): boolean {
  const corp = state.osint[corpId];
  if (!corp) return false;
  const employee = corp.employees.find((e) => e.id === employeeId);
  if (!employee || employee.recruited) return false;
  const rng = rngFor(state.seed, state.tick, `recruit:${employeeId}`);
  const cost = employee.clearance * 15_000;
  if (state.player.capital < cost) return false;
  state.player.capital -= cost;
  const chance = Math.min(0.9, (1 - employee.loyalty) * 0.6 + employee.burnout * 0.4);
  if (rng.chance(chance)) {
    employee.recruited = true;
    corp.insiderAccess += employee.clearance;
    applyHeat(state, 'corporateThreat', 3);
    pushEvent(state, 'OSINT', 'info', `Insider recruited at ${corp.name}: clearance ${employee.clearance}`, [employee.id]);
    return true;
  }
  applyHeat(state, 'corporateThreat', 6);
  pushEvent(state, 'OSINT', 'warn', `Recruitment approach at ${corp.name} rebuffed and reported`, [employee.id]);
  return false;
}

// ---------------------------------------------------------------------------
// Checksum forensics (ECHO-0 input)
// ---------------------------------------------------------------------------

/**
 * Scan SLA receipts for a checksum anomaly. The checksum is derived from the
 * actual paid-out amounts, so it changes only when the simulation changes.
 */
export function scanChecksums(state: WorldState): boolean {
  let acc = 0x811c9dc5;
  for (const contract of state.slas) {
    const cents = Math.round(contract.paidOut * 100);
    acc ^= cents;
    acc = Math.imul(acc, 0x01000193);
  }
  acc ^= state.tick;
  acc = Math.imul(acc, 0x01000193);
  const anomalous = (acc >>> 0) % 11 === 0;
  if (anomalous) {
    state.flags.checksumAnomaly = true;
    pushEvent(state, 'CHECKSUMS', 'debug', `Receipt checksum residue ${(acc >>> 0).toString(16)} flagged`, []);
  }
  return anomalous;
}
