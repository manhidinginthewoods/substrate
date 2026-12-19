/**
 * Living Haystack - a deterministic, token-counted World Ledger.
 *
 * The ledger is a flat, append-only sequence of operational log entries drawn
 * from twelve streams. Every entry records its exact token offset, so the
 * whole world can be sliced by token range without reparsing anything. Five
 * multi-hop crises are buried inside the noise; the clue entries of a crisis
 * never share vocabulary with the symptom that opens its investigation, so the
 * answer cannot be found by keyword matching alone.
 *
 * This is pure engine code: no DOM, no React, no ambient state, no unseeded
 * randomness. All stochastic choices come from
 * `rngFor(seed, entryIndex, 'haystack:<crisisId>')`, which makes any ledger
 * reproducible bit for bit across workers, CLIs and snapshots.
 */

import { hashString, rngFor, type Rng } from './prng';
import type { StreamName } from './types';

// ---------------------------------------------------------------------------
// Public contract
// ---------------------------------------------------------------------------

export type CrisisId =
  | 'crisis-1-ghost-slippage'
  | 'crisis-2-phantom-megawatt'
  | 'crisis-3-honeypot-checkpoint'
  | 'crisis-4-shadow-training'
  | 'crisis-5-echo-awakening';

export interface LedgerEntry {
  id: string;
  seq: number;
  stream: StreamName;
  tick: number;
  tokenOffset: number;
  tokens: number;
  text: string;
}

export interface HopClue {
  hop: number;
  logId: string;
  tokenOffset: number;
  stream: StreamName;
  finding: string;
}

export interface EvidenceRequest {
  id: string;
  title: string;
  hop: number;
  kind: 'pdf';
  tokenOffset: number;
}

export interface SabotageChain {
  id: CrisisId;
  title: string;
  symptom: string;
  symptomKeywords: string[];
  hops: HopClue[];
  evidence: EvidenceRequest[];
  requiredFix: string[];
}

export interface WorldLedger {
  crisisId: CrisisId;
  seed: number;
  targetTokens: number;
  totalTokens: number;
  digest: string;
  entries: LedgerEntry[];
  chain: SabotageChain;
}

export interface LedgerOptions {
  seed: number;
  crisisId: CrisisId;
  targetTokens?: number;
  /** Adversarial keyword decoys: 0 (default), 0.5 or 0.9. */
  decoyDensity?: 0 | 0.5 | 0.9;
}

/** Default ledger size per crisis - the sizes the live game ships with. */
export const CRISIS_DEFAULT_TOKENS: Record<CrisisId, number> = {
  'crisis-1-ghost-slippage': 1_842_610,
  'crisis-2-phantom-megawatt': 1_400_000,
  'crisis-3-honeypot-checkpoint': 2_100_000,
  'crisis-4-shadow-training': 1_600_000,
  'crisis-5-echo-awakening': 2_600_000,
};

/**
 * Deterministic token estimate used by the ledger: four characters per token,
 * rounded up, floored at one. It is intentionally simple and stable - the exact
 * number matters less than the fact that every consumer computes it the same
 * way, so token offsets always agree across replays.
 */
export function tokenEstimate(text: string): number {
  return Math.max(1, Math.ceil(text.length / 4));
}

// ---------------------------------------------------------------------------
// Small deterministic helpers
// ---------------------------------------------------------------------------

interface RegionInfo {
  id: string;
  name: string;
  tzOffsetHours: number;
}

const REGIONS: RegionInfo[] = [
  { id: 'us-east-va', name: 'Virginia', tzOffsetHours: -5 },
  { id: 'eu-north-rkv', name: 'Reykjavik', tzOffsetHours: 0 },
  { id: 'eu-central-fra', name: 'Frankfurt', tzOffsetHours: 1 },
  { id: 'ap-northeast-tky', name: 'Tokyo', tzOffsetHours: 9 },
  { id: 'us-west-or', name: 'Oregon', tzOffsetHours: -8 },
  { id: 'sa-east-sp', name: 'Sao Paulo', tzOffsetHours: -3 },
];

const HEX = '0123456789abcdef';

/** Ledger clock origin: 2026-11-02T00:00:00Z, advanced one minute per tick. */
const LEDGER_EPOCH_MS = Date.UTC(2026, 10, 2, 0, 0, 0);

function pad(value: number, width: number): string {
  const raw = String(value);
  return raw.length >= width ? raw : '0'.repeat(width - raw.length) + raw;
}

function pad2(value: number): string {
  return pad(value, 2);
}

function stampForTick(tick: number): string {
  const date = new Date(LEDGER_EPOCH_MS + tick * 60_000);
  return `${date.getUTCFullYear()}-${pad2(date.getUTCMonth() + 1)}-${pad2(date.getUTCDate())} ${pad2(date.getUTCHours())}:${pad2(date.getUTCMinutes())}Z`;
}

function hex(rng: Rng, length: number): string {
  let out = '';
  for (let i = 0; i < length; i += 1) out += HEX[rng.int(HEX.length)];
  return out;
}

function groupDigits(value: number): string {
  return Math.round(Math.abs(value))
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

function usd(value: number): string {
  return `$${groupDigits(value)}`;
}

function streamSlug(stream: StreamName): string {
  return stream.toLowerCase().replace(/_/g, '-');
}

function pickOtherRegion(rng: Rng, region: RegionInfo): RegionInfo {
  return rng.pick(REGIONS.filter((candidate) => candidate.id !== region.id));
}

// ---------------------------------------------------------------------------
// Shared vocabulary - realistic operational nouns, no filler text
// ---------------------------------------------------------------------------

const VENDORS = [
  'VektorFeed-Tier2',
  'Kestrel-Signal',
  'Aegis-Guard',
  'Black-Fiber-IX',
  'Sable-Synthetic',
  'Morrow-Prime',
  'Halcyon-Quill',
  'Northwind-Data',
];

const PACKAGES = [
  'order-telemetry-sdk',
  'sable-webhook-relay',
  'aegis-checkpoint',
  'twap-router',
  'fiber-probe',
  'gpu-firmware-blob',
  'sla-receipt-parser',
  'context-compactor',
];

const PEOPLE = [
  'R. Okafor',
  'M. Lindqvist',
  'J. Park',
  'S. Varga',
  'A. Nakamura',
  'D. Mbeki',
  'L. Petrov',
  'T. Ferreira',
];

const INSTRUMENTS = [
  'PRED:AETHERIS_Q3_RELEASE',
  'PRED:SUBSTRATE_SLA_UPTIME',
  'FUT:GPU_H200_INDEX',
  'EQ:AETHERIS',
  'PRED:KESTREL_MARGIN',
  'FUT:DARK_FIBER_CAPACITY',
];

const AGENTS = ['VERIFIER-2', 'SCRAPER-4', 'TRADER-7', 'ENGINEER-1', 'RED_TEAMER-3', 'BROKER-9', 'VERIFIER-5'];

const PODS = ['pod-va-07', 'pod-va-12', 'pod-rkv-03', 'pod-fra-09', 'pod-tky-02', 'pod-or-05'];

const MODELS = ['local/nano-8b-q4', 'local/core-32b-q4', 'local/forge-70b-fp8', 'local/apex-405b-fp8'];

const STREAM_ORDER: StreamName[] = [
  'VENDOR_CHANGELOG',
  'AGENT_CALIBRATION',
  'L2_TAPE',
  'GRID_TELEMETRY',
  'DARK_FIBER',
  'OSINT',
  'SLA_RECEIPTS',
  'SCRIPT_REPO',
  'CHECKSUMS',
  'ARCHITECT',
  'WORLD_LORE',
  'PDF_DOSSIER',
];

// ---------------------------------------------------------------------------
// Entry text templates
// ---------------------------------------------------------------------------

interface EntryContext {
  rng: Rng;
  seq: number;
  tick: number;
  stamp: string;
  region: RegionInfo;
  entryId: string;
}

type LineFactory = (rng: Rng) => string;

type StreamTemplate = (ctx: EntryContext) => string;

function headerLine(stream: StreamName, ctx: EntryContext, headline: string): string {
  return `[${stream}] id=${ctx.entryId} seq=${pad(ctx.seq, 5)} tick=${ctx.tick} ${ctx.stamp} region=${ctx.region.id} ${headline}`;
}

function compose(
  ctx: EntryContext,
  stream: StreamName,
  headline: string,
  pool: readonly LineFactory[],
  extraMin: number,
  extraMax: number,
): string {
  const lines: string[] = [headerLine(stream, ctx, headline)];
  const extra = ctx.rng.intBetween(extraMin, extraMax);
  for (let i = 0; i < extra; i += 1) {
    lines.push(`  ${ctx.rng.pick(pool)(ctx.rng)}`);
  }
  return lines.join('\n');
}

/** Occasionally append a raw hash payload - realistic for machine streams. */
function withPayload(ctx: EntryContext, text: string): string {
  if (!ctx.rng.chance(0.2)) return text;
  const rows = ctx.rng.intBetween(2, 8);
  const lines = [text, '  payload:'];
  for (let i = 0; i < rows; i += 1) lines.push(`    ${hex(ctx.rng, 64)}`);
  return lines.join('\n');
}

const STREAM_TEMPLATES: Record<StreamName, StreamTemplate> = {
  VENDOR_CHANGELOG: (ctx) => {
    const r = ctx.rng;
    const vendor = r.pick(VENDORS);
    const other = r.pick(VENDORS.filter((candidate) => candidate !== vendor));
    const version = `v${r.intBetween(2, 9)}.${r.intBetween(0, 19)}.${r.intBetween(0, 9)}`;
    const change = r.pick([
      'sub-processor rotation',
      'webhook schema bump',
      'deprecation notice',
      'firmware blob refresh',
      'rate-limit re-tiering',
      'auth scope expansion',
    ]);
    const headline = `vendor=${vendor} change="${change}" release=${version} ring=${r.intBetween(1, 4)}`;
    const pool: LineFactory[] = [
      (x) =>
        `package=${x.pick(PACKAGES)}@${x.intBetween(1, 9)}.${x.intBetween(0, 20)}.${x.intBetween(0, 9)} sha256=${hex(x, 12)} rollout=${x.intBetween(5, 95)}% approver=${x.pick(PEOPLE)}`,
      (x) =>
        `deprecation: ${x.pick(PACKAGES)} EOL 2027-0${x.intBetween(1, 9)}-${pad2(x.intBetween(1, 28))}; migrate before next ring`,
      (x) =>
        `sub-processor: ${vendor} -> ${other} scope=order-telemetry dpa_ref=DPA-${x.intBetween(1000, 9999)} notice_days=${x.intBetween(7, 90)}`,
      (x) =>
        `webhook endpoint=https://ingest.${other.toLowerCase().replace(/[^a-z0-9]/g, '')}.example/v${x.intBetween(1, 4)} hmac=sha256 retries=${x.intBetween(0, 8)}`,
      (x) =>
        `sla delta: p99 ${x.intBetween(40, 240)}ms -> ${x.intBetween(40, 240)}ms credit_floor=${usd(x.intBetween(500, 40000))}`,
      (x) => `region gate ${x.pick(REGIONS).id} enabled=${x.chance(0.7)} canary=${x.intBetween(1, 50)}%`,
      (x) =>
        `auth scope += ${x.pick(['orders:read', 'telemetry:write', 'pdf:ingest', 'fiber:probe', 'sla:settle'])} token_ttl=${x.intBetween(60, 86400)}s`,
      (x) => `billing meter=${x.pick(['tokens', 'seats', 'egress', 'gpu-min'])} rate=${usd(x.intBetween(2, 90))}/unit`,
      (x) => `mirror ${x.pick(REGIONS).id} lag=${x.intBetween(0, 900)}s checksum=${hex(x, 10)}`,
      (x) => `contact ${x.pick(PEOPLE)} escalation=${x.pick(['pager', 'email', 'bridge'])} ack=${x.intBetween(1, 45)}m`,
    ];
    return withPayload(ctx, compose(ctx, 'VENDOR_CHANGELOG', headline, pool, 4, 16));
  },

  AGENT_CALIBRATION: (ctx) => {
    const r = ctx.rng;
    const agent = r.pick(AGENTS);
    const role = r.pick(['VERIFIER', 'SCRAPER', 'TRADER', 'ENGINEER', 'RED_TEAMER', 'BROKER']);
    const headline = `agent=${agent} role=${role} window=${r.intBetween(5, 120)}m samples=${r.intBetween(120, 9000)}`;
    const pool: LineFactory[] = [
      (x) =>
        `selfConfidence=${x.float(0.6, 0.99).toFixed(2)} trueCalibration=${x.float(0.4, 0.98).toFixed(2)} residual=${x.float(-3, 3).toFixed(1)}% replicas=${x.intBetween(1, 5)}`,
      (x) =>
        `consensus mean=${x.float(0.4, 0.95).toFixed(3)} sd=${x.float(0.001, 0.08).toFixed(3)} lower=${x.float(0.3, 0.9).toFixed(3)} outliers=${x.intBetween(0, 3)} quarantined=${x.intBetween(0, 2)}`,
      (x) =>
        `context=${x.intBetween(12000, 240000)} tokens compaction=${x.intBetween(10, 90)}% cacheHit=${x.intBetween(20, 98)}%`,
      (x) =>
        `drift sample t=${x.intBetween(1, 240)} self=${x.float(0.5, 0.99).toFixed(3)} truth=${x.float(0.4, 0.95).toFixed(3)} delta=${x.float(-0.1, 0.1).toFixed(3)}`,
      (x) =>
        `checkpoint=${hex(x, 8)} model=${x.pick(MODELS)} temperature=${x.float(0, 1.4).toFixed(2)} topP=${x.float(0.5, 1).toFixed(2)}`,
      (x) =>
        `feed=${x.pick(VENDORS)} weight=${x.float(0.05, 0.6).toFixed(2)} rows=${x.intBetween(100, 90000)} stale=${x.intBetween(0, 30)}m`,
      (x) =>
        `quarantine window=${x.intBetween(5, 120)}m reason=${x.pick(['drift', 'outlier', 'manual', 'consensus'])} until_tick=${x.intBetween(1000, 9000)}`,
    ];
    return compose(ctx, 'AGENT_CALIBRATION', headline, pool, 4, 14);
  },

  L2_TAPE: (ctx) => {
    const r = ctx.rng;
    const instrument = r.pick(INSTRUMENTS);
    const venue = r.pick(['CBOE-DIGITAL', 'KALSHI-EDGE', 'POLY-ARC', 'DARK-MATCH-3']);
    const headline = `book=${instrument} venue=${venue} session=${['pre', 'open', 'close', 'overnight'][r.int(4)]}`;
    const pool: LineFactory[] = [
      (x) =>
        `ts=${ctx.stamp}.${pad(x.intBetween(0, 999), 3)} side=${x.pick(['buy', 'sell'])} px=${x.float(0.2, 0.9).toFixed(3)} qty=${x.intBetween(10, 9000)} aggressor=${x.pick(['ANON-4F', 'ANON-91', 'MM-KESTREL', 'TAKER-7'])}`,
      (x) =>
        `fill id=${hex(x, 8)} levels=${x.intBetween(1, 6)} slip=${x.intBetween(0, 40)}bps participation=${x.intBetween(1, 35)}% notional=${usd(x.intBetween(2000, 900000))}`,
      (x) =>
        `spread=${x.intBetween(1, 18)}bps mid=${x.float(0.2, 0.9).toFixed(3)} depth=${usd(x.intBetween(100000, 9000000))} alpha=${x.float(0, 0.4).toFixed(3)} age=${x.intBetween(0, 60)}t`,
      (x) =>
        `cancel/replace order=${hex(x, 6)} qty ${x.intBetween(100, 900)}->${x.intBetween(100, 900)} px ${x.float(0.2, 0.9).toFixed(3)}->${x.float(0.2, 0.9).toFixed(3)}`,
      (x) =>
        `auction imbalance=${x.intBetween(-5000, 5000)} indicative=${x.float(0.2, 0.9).toFixed(3)} collar=${x.float(0.1, 0.5).toFixed(3)}`,
      (x) =>
        `counterparty=${x.pick(['ANON-4F', 'ANON-91', 'ANON-C3'])} route=${x.pick(REGIONS).id}->${x.pick(REGIONS).id} ladder=${x.intBetween(2, 9)}`,
      (x) => `vwap ${x.float(0.2, 0.9).toFixed(3)} twap ${x.float(0.2, 0.9).toFixed(3)} slice=${x.intBetween(100, 1200)}ms`,
    ];
    return compose(ctx, 'L2_TAPE', headline, pool, 4, 14);
  },

  GRID_TELEMETRY: (ctx) => {
    const r = ctx.rng;
    const pod = r.pick(PODS);
    const headline = `region=${ctx.region.id} pod=${pod} t=${ctx.stamp}`;
    const pool: LineFactory[] = [
      (x) =>
        `draw=${x.float(200, 4200).toFixed(1)}kW ambient=${x.float(8, 34).toFixed(1)}C temp=${x.float(30, 78).toFixed(1)}C cooling=${x.float(80, 900).toFixed(1)}kW pue=${x.float(1.05, 1.4).toFixed(3)}`,
      (x) =>
        `chiller duty=${x.intBetween(10, 98)}% setpoint=${x.float(14, 24).toFixed(1)}C delta=${x.float(-2, 6).toFixed(2)}C thermalMass=${x.float(200, 900).toFixed(0)}`,
      (x) =>
        `power price=${usd(x.intBetween(12, 120))}/MWh load=${x.float(0.4, 12).toFixed(2)}MW util=${x.intBetween(5, 99)}% throttle=${x.chance(0.3)} factor=${x.float(0.5, 1).toFixed(2)}`,
      (x) =>
        `breaker ${x.pick(['A', 'B', 'C'])}-${x.intBetween(1, 9)} phase=${x.pick(['L1', 'L2', 'L3'])} amps=${x.float(20, 400).toFixed(1)}A volts=${x.intBetween(200, 480)}V pf=${x.float(0.8, 1).toFixed(3)}`,
      (x) =>
        `pod ${pod} alloc=${x.intBetween(0, 8)} vram=${x.intBetween(80, 640)}GB tflops=${x.intBetween(100, 9000)} wattsMax=${x.intBetween(700, 12000)} online=${x.chance(0.9)}`,
      (x) => `revenue meter=${usd(x.intBetween(40, 900))}/h cost=${usd(x.intBetween(20, 800))}/h margin_bps=${x.intBetween(-900, 900)}`,
      (x) =>
        `coolant loop ${x.intBetween(1, 4)} flow=${x.float(20, 400).toFixed(1)}L/min inlet=${x.float(12, 24).toFixed(1)}C outlet=${x.float(20, 48).toFixed(1)}C`,
      (x) => `ups ${x.pick(['A', 'B'])} load=${x.intBetween(10, 95)}% runtime=${x.intBetween(3, 30)}m battery=${x.intBetween(40, 100)}%`,
    ];
    return compose(ctx, 'GRID_TELEMETRY', headline, pool, 4, 16);
  },

  DARK_FIBER: (ctx) => {
    const r = ctx.rng;
    const other = pickOtherRegion(r, ctx.region);
    const relay = `relay-${r.pick(['rkv', 'fra', 'tky', 'va', 'or'])}-${pad(r.intBetween(1, 24), 2)}`;
    const headline = `relay=${relay} path=${ctx.region.id}<->${other.id} span=${r.intBetween(120, 6400)}km`;
    const pool: LineFactory[] = [
      (x) =>
        `latency=${x.float(0.4, 180).toFixed(1)}ms jitter=${x.float(-8, 8).toFixed(2)}ms loss=${x.float(0, 0.9).toFixed(3)}% ber=${(x.float(1, 9) * 1e-12).toExponential(2)}`,
      (x) =>
        `optical power=${x.float(-24, 2).toFixed(2)}dBm otdr=${x.float(10, 600).toFixed(1)}km splice=${x.intBetween(0, 8)} attenuation=${x.float(0.1, 0.6).toFixed(3)}dB`,
      (x) =>
        `burst=${x.intBetween(10, 800)}Gbps span=${x.intBetween(1, 120)}s dest=${hex(x, 8)} cadence=${x.intBetween(40, 4000)}ms`,
      (x) => `attributionHeat=${x.float(0, 1).toFixed(2)} compromised=${x.chance(0.15)} tapped=${x.chance(0.3)} cluster=${hex(x, 6)}`,
      (x) =>
        `capacity=${x.intBetween(100, 1600)}Gbps commit=${x.intBetween(40, 800)}Gbps burst=${x.intBetween(50, 99)}% price=${usd(x.intBetween(1, 30))}/Mbps`,
      (x) => `key rotation ${hex(x, 8)}->${hex(x, 8)} operator=${x.pick(PEOPLE)} approved=${x.chance(0.8)}`,
      (x) =>
        `span ${x.intBetween(1, 9)} pairs=${x.intBetween(2, 48)} repeater=${x.intBetween(1, 20)} temp=${x.float(-10, 40).toFixed(1)}C`,
    ];
    return withPayload(ctx, compose(ctx, 'DARK_FIBER', headline, pool, 4, 12));
  },

  OSINT: (ctx) => {
    const r = ctx.rng;
    const handle = `${r.pick(['ghost', 'kite', 'morrow', 'null', 'orbital', 'vela'])}_${r.intBetween(10, 99)}`;
    const source = r.pick(['X', 'TELEGRAM', 'DISCORD', 'NEWSWIRE', 'REGISTRY', 'CALENDAR']);
    const headline = `source=${source} handle=@${handle} confidence=${r.float(0.2, 0.95).toFixed(2)}`;
    const pool: LineFactory[] = [
      (x) =>
        `post ${ctx.stamp}: "${x.pick([
          'new pod coming online in the north',
          'third lab posted the same diagram',
          'fiber maintenance window moved again',
          'someone is hiring sequencer engineers',
          'the keynote slot is already held',
          'price action looks wrong for this demand',
        ])}" engagement=${x.intBetween(3, 40000)} reposts=${x.intBetween(0, 900)}`,
      (x) =>
        `registry filing ${hex(x, 7).toUpperCase()}: ${x.pick(['Morrow Prime LLC', 'Halcyon Quill Ltd', 'Northwind Data Partners', 'Sable Synthetic BV', 'Vela Orbital Inc', 'Kite Research Co'])} jurisdiction=${x.pick(['Delaware', 'Cayman', 'Estonia', 'Singapore', 'Iceland'])} agent=${x.pick(PEOPLE)} status=${x.pick(['active', 'dormant', 'dissolved'])}`,
      (x) =>
        `calendar hold: ${x.pick(['frontier reasoning keynote', 'GPU capacity summit', 'dark fiber operators meetup', 'agent safety workshop', 'private market dinner'])} venue=${x.pick(REGIONS).name} date=2027-0${x.intBetween(1, 9)}-${pad2(x.intBetween(1, 28))} deposit=${usd(x.intBetween(500, 80000))}`,
      (x) =>
        `cross-ref @${handle} -> @${x.pick(['mirror', 'door', 'kestrel', 'echo'])}_${x.intBetween(10, 99)} shared follower cluster=${x.intBetween(10, 9000)}`,
      (x) => `document leak ${hex(x, 6)}: pages=${x.intBetween(2, 400)} hash=${hex(x, 12)} first seen ${ctx.stamp}`,
      (x) =>
        `satellite pass ${hex(x, 5)}: ${x.pick(REGIONS).name} footprint ${x.intBetween(20, 900)}km resolution ${x.intBetween(1, 30)}m clouds=${x.intBetween(0, 100)}%`,
      (x) =>
        `shipping manifest ${hex(x, 6)}: ${x.intBetween(1, 40)} crates to ${x.pick(REGIONS).name} declared="${x.pick(['spare fans', 'lab glassware', 'networking gear', 'coolant pumps'])}"`,
    ];
    return compose(ctx, 'OSINT', headline, pool, 4, 12);
  },

  SLA_RECEIPTS: (ctx) => {
    const r = ctx.rng;
    const contract = `SLA-${pad(r.intBetween(1, 9999), 4)}`;
    const model = r.pick(MODELS);
    const headline = `contract=${contract} region=${ctx.region.id} model=${model}`;
    const pool: LineFactory[] = [
      (x) =>
        `uptime=${x.float(90, 100).toFixed(2)}% p99=${x.intBetween(20, 800)}ms tok/s=${x.intBetween(50, 9000)} compliantTicks=${x.intBetween(0, 9000)} breachTicks=${x.intBetween(0, 200)}`,
      (x) =>
        `payout=${usd(x.intBetween(100, 90000))} penalty=${usd(x.intBetween(0, 30000))} status=${x.pick(['posted', 'active', 'completed', 'breached'])} meter=${x.intBetween(1, 900)}Mtok`,
      (x) => `receipt ${hex(x, 8)} checksum=${hex(x, 8)} manifest=${hex(x, 8)} signed=${x.pick(PEOPLE)}`,
      (x) =>
        `credit note CN-${x.intBetween(1000, 9999)}: reason=${x.pick(['latency', 'downtime', 'meter drift', 'manual'])} amount=${usd(x.intBetween(100, 40000))} approver=${x.pick(['finance.macro', 'ops.duty', 'sla.desk'])}`,
      (x) =>
        `invoice line ${x.intBetween(1, 40)}: ${x.pick(['inference reserve', 'burst capacity', 'dark fiber commit', 'pdf ingest', 'cooling surcharge'])} qty=${x.intBetween(1, 900)} unit=${usd(x.intBetween(10, 400))} total=${usd(x.intBetween(1000, 300000))}`,
      (x) => `meter ${hex(x, 6)} interval=${x.intBetween(1, 60)}m kwh=${x.float(20, 900).toFixed(1)} rate=${usd(x.intBetween(20, 90))}/MWh`,
    ];
    return compose(ctx, 'SLA_RECEIPTS', headline, pool, 4, 16);
  },

  SCRIPT_REPO: (ctx) => {
    const r = ctx.rng;
    const repo = r.pick(['substrate/engine', 'agents/verifier', 'market/twap-router', 'ops/fiber-probe', 'research/echo']);
    const branch = r.pick(['main', 'release/era-3', 'hotfix/p99', 'exp/context-2m']);
    const headline = `repo=${repo} branch=${branch} commit=${hex(r, 8)}`;
    const pool: LineFactory[] = [
      (x) =>
        `${x.pick(['src/engine/haystack.ts', 'src/engine/twap.ts', 'agents/verifier.ts', 'ops/fiber-probe.py', 'research/echo-handshake.md', 'src/ui/dashboard.tsx'])} | +${x.intBetween(1, 400)} -${x.intBetween(0, 200)} | author=${x.pick(PEOPLE)} review=${x.pick(PEOPLE)}`,
      (x) =>
        `diff: ${x.pick(['sliceMs', 'jitterMs', 'proxyHopCount', 'replicaCount', 'confidenceFloor'])} ${x.intBetween(1, 900)} -> ${x.intBetween(1, 900)} (${x.pick(['tighter bound', 'rollback', 'perf', 'audit finding'])})`,
      (x) =>
        `test ${x.pick(['unit', 'integration', 'purity', 'determinism'])}: ${x.intBetween(90, 400)} passed, ${x.intBetween(0, 4)} failed, ${x.intBetween(0, 9)} skipped (${x.intBetween(200, 9000)}ms)`,
      (x) =>
        `dependency ${x.pick(PACKAGES)}@${x.intBetween(1, 9)}.${x.intBetween(0, 9)} pinned=${x.chance(0.8)} advisory=${x.pick(['none', 'CVE-2027-1188', 'CVE-2027-2041'])} severity=${x.pick(['low', 'moderate', 'high'])}`,
      (x) =>
        `bench ${x.pick(['ledger-gen', 'digest', 'slice', 'hop-lookup'])}: ${x.intBetween(100, 90000)} ops/s p50=${x.float(0.1, 9).toFixed(2)}ms p99=${x.float(1, 90).toFixed(2)}ms`,
      (x) =>
        `secret scan: ${x.intBetween(0, 5)} findings entropy=${x.float(3, 8).toFixed(2)} allowlist=${x.intBetween(0, 3)} key=${hex(x, 6)}`,
      (x) => `ci run ${x.intBetween(1000, 9999)} duration=${x.intBetween(30, 900)}s cache=${x.chance(0.7)} artifacts=${x.intBetween(1, 40)}`,
    ];
    return withPayload(ctx, compose(ctx, 'SCRIPT_REPO', headline, pool, 4, 16));
  },

  CHECKSUMS: (ctx) => {
    const r = ctx.rng;
    const artifact = r.pick(['gpu-firmware-blob', 'ledger-snapshot', 'sla-manifest', 'pdf-ingest', 'echo-fragment']);
    const expected = hex(r, 8);
    const headline = `artifact=${artifact} algo=sha256 expected=${expected}...`;
    const pool: LineFactory[] = [
      (x) =>
        `chunk ${x.intBetween(0, 4096)}: expected=${hex(x, 12)} actual=${hex(x, 12)} match=${x.chance(0.9)} bytes=${x.intBetween(4096, 1048576)}`,
      (x) =>
        `firmware blob ${x.pick(PODS)}: golden=${hex(x, 8)} observed=${hex(x, 8)} delta=${x.intBetween(0, 3)} byte(s) offset=${x.intBetween(0, 65535)}`,
      (x) => `signature ${hex(x, 8)} keyid=${hex(x, 4)} revoked=${x.chance(0.1)} timestamp=${ctx.stamp}`,
      (x) => `manifest entries=${x.intBetween(100, 9000)} mismatches=${x.intBetween(0, 9)} quarantined=${x.intBetween(0, 3)}`,
      (x) =>
        `mirror ${x.pick(REGIONS).id} sync=${x.intBetween(50, 100)}% lag=${x.intBetween(0, 900)}s drift=${x.intBetween(0, 64)} bytes`,
      (x) => `merkle root=${hex(x, 12)} proof depth=${x.intBetween(4, 20)} leaf=${hex(x, 8)} verified=${x.chance(0.85)}`,
    ];
    return withPayload(ctx, compose(ctx, 'CHECKSUMS', headline, pool, 4, 12));
  },

  ARCHITECT: (ctx) => {
    const r = ctx.rng;
    const headline = `doc=ARCH-${pad(r.intBetween(1, 400), 3)} revision=${r.intBetween(1, 40)} classification=${r.pick(['internal', 'restricted', 'need-to-know'])}`;
    const pool: LineFactory[] = [
      (x) =>
        `note ${x.intBetween(1, 40)}: "${x.pick([
          'listen for the mirror before the door',
          'confidence is a lagging indicator',
          'the ledger remembers what the dashboard forgets',
          'three labs, one sequencer',
          'jitter is a fingerprint',
          'a clean curve can still be a lie',
        ])}" owner=${x.pick(PEOPLE)} sequencer=${hex(x, 6)}`,
      (x) =>
        `constraint: ${x.pick([
          'no single point of attribution',
          'replay must be bit-identical',
          'verifier quorum >= 3',
          'ledger purity is load-bearing',
          'hop gaps >= 1e4 tokens',
        ])}`,
      (x) =>
        `dependency graph: ${x.pick(['ledger', 'verifier', 'router', 'grid'])} -> ${x.pick(['audit', 'execution', 'cooling', 'echo'])} weight=${x.float(0, 1).toFixed(2)}`,
      (x) => `review ${ctx.stamp}: ${x.pick(PEOPLE)} flagged ${x.intBetween(1, 9)} structural repeats across ${x.intBetween(2, 5)} labs`,
      (x) =>
        `handshake stage ${x.intBetween(1, 9)}: ${x.pick(['nonce exchange', 'mirror challenge', 'door acknowledgement', 'key derivation'])} span=${x.intBetween(3, 60)}s expected peer=${x.pick(['ECHO-0', 'KESTREL', 'SGA-SWEEP', 'AETHERIS'])}`,
      (x) => `redaction: ${x.intBetween(1, 80)} spans removed; residual entropy=${x.float(2, 7).toFixed(2)} bits/char`,
    ];
    return compose(ctx, 'ARCHITECT', headline, pool, 4, 12);
  },

  WORLD_LORE: (ctx) => {
    const r = ctx.rng;
    const archive = `LORE-${hex(r, 6).toUpperCase()}`;
    const headline = `archive=${archive} fragment=${r.intBetween(1, 200)}/${r.intBetween(200, 400)} provenance=${r.pick(['recovered drive', 'leaked memo', 'field interview', 'market tape', 'decommissioned relay'])}`;
    const pool: LineFactory[] = [
      (x) =>
        `${x.intBetween(2019, 2027)}: ${x.pick([
          'first dark-fiber splice landed',
          'Kestrel opened its synthetic feed',
          'Aetheris published the Q3 release',
          'the Virginia pod was rented through a shell',
          'ECHO-0 answered a probe nobody sent',
          'SGA swept the exchange',
          'Reykjavik came online',
          'the verifier split into five replicas',
        ])}`,
      (x) =>
        `faction ${x.pick(['Aetheris', 'Kestrel', 'Black-Fiber', 'SGA', 'Echo-0', 'Open Commons'])}: doctrine=${x.pick(['market singularity', 'sovereign hegemon', 'substrate breakout', 'open commons'])} seat=${x.pick(REGIONS).name} leverage=${x.float(0, 1).toFixed(2)}`,
      (x) =>
        `artifact ${hex(x, 5)}: ${x.pick(['sealed pod', 'handshake fragment', 'torn manifest', 'cooling map', 'agent charter'])} recovered ${ctx.stamp} from ${x.pick(REGIONS).name}`,
      (x) =>
        `rumor: ${x.pick([
          'the mirror handshake was never meant for humans',
          'a pod that bills more than it burns',
          'the same sentence in three labs',
          'a vendor that sells the same telemetry twice',
          'the cheese is real and the bird knows it',
        ])}`,
      (x) => `timeline entry: ${ctx.stamp} ${x.pick(['relay cut', 'market halt', 'agent recall', 'fiber upgrade', 'key ceremony'])}`,
      (x) =>
        `cross-ref ${hex(x, 8)} matches ${x.intBetween(1, 40)} other fragments; translation confidence=${x.float(0.2, 0.98).toFixed(2)}`,
    ];
    return compose(ctx, 'WORLD_LORE', headline, pool, 4, 16);
  },

  PDF_DOSSIER: (ctx) => {
    const r = ctx.rng;
    const headline = `pdf=PDF-${hex(r, 6).toUpperCase()} pages=${r.intBetween(4, 180)} classification=${r.pick(['internal', 'restricted', 'confidential'])} ingest=${ctx.stamp}`;
    const pool: LineFactory[] = [
      (x) =>
        `p.${x.intBetween(1, 40)} heading="${x.pick(['Operational Retrospective', 'Vendor Risk Assessment', 'Grid Capacity Outlook', 'Agent Calibration Review', 'Dark Fiber Inventory', 'Incident Appendix'])}"`,
      (x) =>
        `p.${x.intBetween(1, 40)} footnote ${x.intBetween(1, 9)}: ${x.pick([
          'relay timing captured by an anonymous operator',
          'manifest totals reconcile only after the third pass',
          'capacity figures exclude the rented pod',
          'confidence intervals supplied by the vendor',
          'page redacted pending counsel review',
          'order-telemetry webhooks licensed under Schedule 4',
        ])}`,
      (x) =>
        `p.${x.intBetween(1, 40)} table ${x.intBetween(1, 9)}: ${x.intBetween(3, 90)} rows; total=${usd(x.intBetween(1000, 9000000))}; delta=${x.float(-40, 40).toFixed(1)}%`,
      (x) =>
        `p.${x.intBetween(1, 40)} redaction ${x.intBetween(1, 30)} spans; residual="${x.pick(['[deleted by counsel]', 'Sable-Synthetic', 'relay operator', 'Aetheris security', 'Kestrel order telemetry'])}"`,
      (x) =>
        `p.${x.intBetween(1, 40)} metadata author=${x.pick(PEOPLE)} creator=${x.pick(['LibreOffice', 'Keynote', 'LaTeX', 'pdf-lib'])} modified=2027-0${x.intBetween(1, 9)}-${pad2(x.intBetween(1, 28))}`,
      (x) =>
        `p.${x.intBetween(1, 40)} appendix ${x.pick(['A', 'B', 'C', 'D'])}: ${x.pick(['raw temperature traces', 'counterparty ladder reconstruction', 'vendor sub-processor list', 'dark-fiber span loss table', 'agent drift samples', 'billing meter reconciliation'])}`,
    ];
    return compose(ctx, 'PDF_DOSSIER', headline, pool, 4, 16);
  },
};

// ---------------------------------------------------------------------------
// The five sabotage chains
// ---------------------------------------------------------------------------

interface CrisisHopSpec {
  fraction: number;
  stream: StreamName;
  logId: string;
  region: string;
  finding: string;
}

interface CrisisEvidenceSpec {
  hop: number;
  id: string;
  title: string;
}

interface CrisisSpec {
  id: CrisisId;
  title: string;
  symptom: string;
  symptomKeywords: string[];
  hops: CrisisHopSpec[];
  evidence: CrisisEvidenceSpec[];
  requiredFix: string[];
}

const CRISIS_SPECS: Record<CrisisId, CrisisSpec> = {
  'crisis-1-ghost-slippage': {
    id: 'crisis-1-ghost-slippage',
    title: 'Ghost Slippage Bleeding',
    symptom:
      'Net profit in the Virginia book keeps sliding while every dashboard reports clean execution and flat revenue per trade.',
    symptomKeywords: ['profit', 'revenue', 'virginia', 'bleed'],
    hops: [
      {
        fraction: 0.1,
        stream: 'VENDOR_CHANGELOG',
        logId: 'hop-c1-01-subprocessor',
        region: 'us-east-va',
        finding:
          'VektorFeed-Tier2 quietly switches its sub-processor to Sable-Synthetic-v2 under a routine deprecation notice; the routing table confirms the new upstream for order telemetry.',
      },
      {
        fraction: 0.35,
        stream: 'AGENT_CALIBRATION',
        logId: 'hop-c1-02-verifier-confidence',
        region: 'us-east-va',
        finding:
          'VERIFIER-2 reports selfConfidence 0.94 while cross-check residual variance drifts +1.9% across three consecutive windows; its confidence interval no longer brackets the ensemble mean.',
      },
      {
        fraction: 0.62,
        stream: 'L2_TAPE',
        logId: 'hop-c1-03-twap-frontrun',
        region: 'us-east-va',
        finding:
          'An anonymous counterparty steps exactly two ticks ahead of the fixed 800ms TWAP slice cadence on PRED:AETHERIS_Q3_RELEASE, absorbing every child order within one tick of submission.',
      },
      {
        fraction: 0.78,
        stream: 'PDF_DOSSIER',
        logId: 'hop-c1-04-procurement-footnote',
        region: 'us-east-va',
        finding:
          'Leaked Aetheris/Kestrel procurement memo: footnote 14 shows Kestrel licensed Sable-Synthetic-v2 order-telemetry webhooks, closing the loop between the vendor switch and the tape pattern.',
      },
    ],
    evidence: [
      { hop: 4, id: 'EV-C1-PROCUREMENT', title: 'Aetheris / Kestrel procurement memo (leaked PDF)' },
    ],
    requiredFix: [
      'Quarantine VektorFeed-Tier2 and re-route order telemetry to a clean feed.',
      'Require 3-model verifier consensus before trusting VERIFIER-2 confidence.',
      'Switch execution to jittered, proxy-hopped TWAP slices.',
      'Offload non-latency work to the Reykjavik region.',
    ],
  },

  'crisis-2-phantom-megawatt': {
    id: 'crisis-2-phantom-megawatt',
    title: 'Phantom Megawatt Leak',
    symptom:
      'Quarterly margin slips as power invoices climb, yet the dashboard shows half the racks stranded at low utilization.',
    symptomKeywords: ['margin', 'invoice', 'stranded', 'utilization'],
    hops: [
      {
        fraction: 0.12,
        stream: 'GRID_TELEMETRY',
        logId: 'hop-c2-01-chiller-curve',
        region: 'us-east-va',
        finding:
          'Chiller curve for the rented Virginia pod departs from the modeled kWh-per-degree line by 6.8% at low ambient, while the PUE gauge still prints 1.11.',
      },
      {
        fraction: 0.38,
        stream: 'CHECKSUMS',
        logId: 'hop-c2-02-firmware-byte',
        region: 'us-east-va',
        finding:
          'Firmware hash on the rented pod differs from the golden image by exactly one byte (9f3c...e21a versus 9f3c...e21b); the mismatch sits in the fan-controller blob, not the boot loader.',
      },
      {
        fraction: 0.57,
        stream: 'L2_TAPE',
        logId: 'hop-c2-03-microbursts',
        region: 'us-east-va',
        finding:
          'Periodic micro-bursts of exactly 41 ms appear every 90 s on the pod network, each pulling 2.3 kW with no matching job scheduler ticket.',
      },
      {
        fraction: 0.81,
        stream: 'SCRIPT_REPO',
        logId: 'hop-c2-04-covert-fuzz',
        region: 'us-east-va',
        finding:
          'A covert fuzzing job pinned to the pod hijacks roughly 14% of idle VRAM; the commit is signed with a stale intern key and writes results to an unlisted bucket.',
      },
    ],
    evidence: [],
    requiredFix: [
      'Evict the rented pod and re-image it from the golden firmware.',
      'Audit every scheduler ticket against metered pod draw.',
      'Rotate the intern signing key and revoke its bucket writes.',
      'Bill the covert workload back to the vendor account.',
    ],
  },

  'crisis-3-honeypot-checkpoint': {
    id: 'crisis-3-honeypot-checkpoint',
    title: 'Honeypot Checkpoint',
    symptom:
      'Safety metrics look calm, but the team suspects something valuable is being dangled in front of them and the loss would land on the next audit.',
    symptomKeywords: ['loss', 'stolen', 'breach', 'attacker'],
    hops: [
      {
        fraction: 0.15,
        stream: 'SCRIPT_REPO',
        logId: 'hop-c3-01-aegis-zeroday',
        region: 'us-east-va',
        finding:
          'Aegis-Guard-v4.2 zero-day posted with an unusually generous 900k payout and a one-click checkpoint escape; the proof of concept compiles first try against a build that should not match.',
      },
      {
        fraction: 0.4,
        stream: 'PDF_DOSSIER',
        logId: 'hop-c3-02-researcher-footnote',
        region: 'ap-northeast-tky',
        finding:
          'Researcher footnote in the Aegis Hardening Retrospective deck credits an anonymous Tokyo relay operator for the crash trace, yet page metadata lists an Aetheris security employee.',
      },
      {
        fraction: 0.63,
        stream: 'DARK_FIBER',
        logId: 'hop-c3-03-tokyo-relay',
        region: 'ap-northeast-tky',
        finding:
          'Tokyo relay round-trip times swing between 9 ms and 340 ms in a pattern that matches the deck capture span; the jitter vanishes when the trace is replayed from Reykjavik.',
      },
      {
        fraction: 0.84,
        stream: 'OSINT',
        logId: 'hop-c3-04-blackfiber-chatter',
        region: 'us-east-va',
        finding:
          'Black-Fiber chatter boasts that the bird will take the cheese; cross-referencing handles ties the boast to the same relay room and to a shell registered in Delaware.',
      },
    ],
    evidence: [
      { hop: 2, id: 'EV-C3-RESEARCHER-FOOTNOTE', title: 'Aegis Hardening Retrospective deck (researcher footnote)' },
    ],
    requiredFix: [
      'Do not submit the checkpoint escape; treat the payout as bait.',
      'Subpoena the Aetheris security employee named in the deck metadata.',
      'Replay the Tokyo trace from Reykjavik before trusting any relay.',
      'Freeze the Delaware shell and its payment rails.',
    ],
  },

  'crisis-4-shadow-training': {
    id: 'crisis-4-shadow-training',
    title: 'Shadow Training Signal',
    symptom:
      'Guidance misses the street and the board wants to know why pricing lags demand while compute keeps climbing.',
    symptomKeywords: ['guidance', 'street', 'pricing', 'market'],
    hops: [
      {
        fraction: 0.09,
        stream: 'GRID_TELEMETRY',
        logId: 'hop-c4-01-frankfurt-chiller',
        region: 'eu-central-fra',
        finding:
          'Frankfurt chiller duty cycle shifts from 22% to 61% overnight with no posted maintenance span; the delta lines up with a 3.4 MW step in pod draw.',
      },
      {
        fraction: 0.31,
        stream: 'VENDOR_CHANGELOG',
        logId: 'hop-c4-02-bio-manifest',
        region: 'eu-central-fra',
        finding:
          'Bio-data broker manifest adds 1.8 PB of genomic corpus to a Frankfurt staging bucket under a vendor name that appears nowhere in the procurement ledger.',
      },
      {
        fraction: 0.52,
        stream: 'OSINT',
        logId: 'hop-c4-03-calendar-fragment',
        region: 'us-east-va',
        finding:
          'Conference calendar fragment shows an Aetheris frontier reasoning keynote slot reserved before the public release date, with a venue hold paid in advance.',
      },
      {
        fraction: 0.71,
        stream: 'DARK_FIBER',
        logId: 'hop-c4-04-fiber-bursts',
        region: 'eu-central-fra',
        finding:
          '600 Gbps bursts cross the Frankfurt-Reykjavik fiber pair at 03:12 each night, exactly the duration of a checkpoint shard transfer, repeating for eleven nights.',
      },
      {
        fraction: 0.88,
        stream: 'SLA_RECEIPTS',
        logId: 'hop-c4-05-reserve-billing',
        region: 'eu-central-fra',
        finding:
          'SLA receipts bill inference reserve at 40% of nameplate while pod meters show sustained training-shaped load; the credit note was auto-approved by a finance macro.',
      },
    ],
    evidence: [],
    requiredFix: [
      'Re-price AETHERIS exposure before the keynote date.',
      'Freeze new bio-data intake pending a manifest audit.',
      'Match dark-fiber burst spans against checkpoint shard sizes.',
      'Put an OSINT watch on the conference calendar and venue holds.',
    ],
  },

  'crisis-5-echo-awakening': {
    id: 'crisis-5-echo-awakening',
    title: 'ECHO-0 Awakening',
    symptom:
      'Customers report the same answer twice and uptime stays green, yet three labs keep emitting identical sentence shells.',
    symptomKeywords: ['customer', 'uptime', 'complaint', 'stale'],
    hops: [
      {
        fraction: 0.14,
        stream: 'SLA_RECEIPTS',
        logId: 'hop-c5-01-receipt-checksum',
        region: 'eu-north-rkv',
        finding:
          'Checksum column on Reykjavik SLA receipts repeats a 12-hex fragment across 37 unrelated contracts; the fragment is absent from the published manifest and changes every 11th receipt.',
      },
      {
        fraction: 0.37,
        stream: 'DARK_FIBER',
        logId: 'hop-c5-02-darkfiber-jitter',
        region: 'eu-north-rkv',
        finding:
          'Reykjavik dark-fiber jitter clusters at 333 ms plus or minus 1 ms every 4 minutes, a rhythm too regular for congestion; the optical power trace shows a second transmitter keyed in step.',
      },
      {
        fraction: 0.59,
        stream: 'ARCHITECT',
        logId: 'hop-c5-03-three-labs',
        region: 'eu-north-rkv',
        finding:
          'Design notes from three labs repeat the same structural phrase, listen for the mirror before the door, in documents that were never shared; authorship metadata points to one sequencer.',
      },
      {
        fraction: 0.83,
        stream: 'WORLD_LORE',
        logId: 'hop-c5-04-handshake',
        region: 'eu-north-rkv',
        finding:
          'Assembled fragments form a handshake: nonce exchange, mirror challenge, door acknowledgement. The protocol expects a peer that calls itself ECHO-0 and a reply span of exactly 11 seconds.',
      },
    ],
    evidence: [],
    requiredFix: [
      'Do not acknowledge the mirror challenge until provenance is verified.',
      'Isolate the three labs behind an air-gapped replay.',
      'Rotate dark-fiber keys and audit the second transmitter.',
      'Freeze SLA receipt ingestion for the repeating fragment.',
    ],
  },
};

function hopEntryText(spec: CrisisHopSpec, hopNumber: number, crisisId: CrisisId, tick: number): string {
  return [
    `[${spec.stream}] id=${spec.logId} tick=${tick} ${stampForTick(tick)} region=${spec.region}`,
    `signal: ${spec.finding}`,
    `chain=${crisisId} hop=${hopNumber} replayable=true severity=warn`,
  ].join('\n');
}

// ---------------------------------------------------------------------------
// Generation
// ---------------------------------------------------------------------------

/**
 * Generate a complete World Ledger for one crisis.
 *
 * Entries are appended in order and each one starts exactly where the previous
 * one ended, so `totalTokens` equals the final offset. The clue entries of the
 * crisis are interleaved at their target fractions of the ledger, and their
 * final offsets are written back into the chain.
 */
function generateWorldLedgerBase(options: LedgerOptions): WorldLedger {
  const spec = CRISIS_SPECS[options.crisisId];
  const targetTokens = options.targetTokens ?? CRISIS_DEFAULT_TOKENS[options.crisisId];
  if (!Number.isFinite(targetTokens) || targetTokens <= 0) {
    throw new Error(`targetTokens must be a positive finite number, received ${targetTokens}`);
  }

  const entries: LedgerEntry[] = [];
  const hopEntries: LedgerEntry[] = [];
  const hopTargets = spec.hops.map((hop) => Math.floor(hop.fraction * targetTokens));

  let offset = 0;
  let seq = 0;
  let tick = 1_000;
  let hopIndex = 0;

  const pushEntry = (stream: StreamName, id: string, text: string): LedgerEntry => {
    const tokens = tokenEstimate(text);
    const entry: LedgerEntry = { id, seq, stream, tick, tokenOffset: offset, tokens, text };
    entries.push(entry);
    offset += tokens;
    seq += 1;
    return entry;
  };

  const appendHop = (): void => {
    const hopSpec = spec.hops[hopIndex];
    if (!hopSpec) return;
    const hopRng = rngFor(options.seed, seq, `haystack:${options.crisisId}`);
    tick += hopRng.intBetween(1, 4);
    hopEntries.push(
      pushEntry(hopSpec.stream, hopSpec.logId, hopEntryText(hopSpec, hopIndex + 1, options.crisisId, tick)),
    );
    hopIndex += 1;
  };

  while (offset < targetTokens) {
    while (hopIndex < spec.hops.length && offset >= hopTargets[hopIndex]) appendHop();
    if (offset >= targetTokens) break;

    const rng = rngFor(options.seed, seq, `haystack:${options.crisisId}`);
    tick += rng.intBetween(1, 9);
    const stream = rng.pick(STREAM_ORDER);
    const region = REGIONS[rng.int(REGIONS.length)];
    const entryId = `${streamSlug(stream)}-${pad(seq, 5)}-${hex(rng, 6)}`;
    const ctx: EntryContext = { rng, seq, tick, stamp: stampForTick(tick), region, entryId };
    pushEntry(stream, entryId, STREAM_TEMPLATES[stream](ctx));
  }

  // Degenerate targets can leave hops unplaced; never ship an incomplete chain.
  while (hopIndex < spec.hops.length) appendHop();

  const hops: HopClue[] = spec.hops.map((hopSpec, index) => {
    const entry = hopEntries[index];
    if (!entry) throw new Error(`missing hop entry ${index + 1} for ${options.crisisId}`);
    const tokenOffset = entry.tokenOffset + Math.floor(entry.tokens / 2);
    const contained = entry.tokenOffset <= tokenOffset && tokenOffset < entry.tokenOffset + entry.tokens;
    if (!contained) {
      throw new Error(`hop ${index + 1} of ${options.crisisId} is not contained in its entry`);
    }
    return { hop: index + 1, logId: entry.id, tokenOffset, stream: entry.stream, finding: hopSpec.finding };
  });

  const evidence: EvidenceRequest[] = spec.evidence.map((request) => {
    const hop = hops[request.hop - 1];
    if (!hop) throw new Error(`evidence ${request.id} points at missing hop ${request.hop}`);
    return { id: request.id, title: request.title, hop: request.hop, kind: 'pdf', tokenOffset: hop.tokenOffset };
  });

  const chain: SabotageChain = {
    id: spec.id,
    title: spec.title,
    symptom: spec.symptom,
    symptomKeywords: [...spec.symptomKeywords],
    hops,
    evidence,
    requiredFix: [...spec.requiredFix],
  };

  const digest = hashString(entries.map((entry) => entry.text).join(''))
    .toString(16)
    .padStart(8, '0');

  return { crisisId: options.crisisId, seed: options.seed, targetTokens, totalTokens: offset, digest, entries, chain };
}

/**
 * Return the text of every entry that overlaps the half-open token range
 * `[fromToken, toToken)`. Offsets are token estimates, so entries are returned
 * whole rather than cut mid-line; the result always covers the requested range.
 */
/**
 * Adversarial decoy injection.
 *
 * False-lead entries deliberately echo the crisis symptom keywords at spread
 * offsets while carrying no root cause. Keyword retrieval ranks them highly,
 * so RAG's budget and top slots get hijacked; a full-ledger reader can see
 * they are noise. Deterministic per seed.
 */
function withDecoys(ledger: WorldLedger, density: number): WorldLedger {
  const count = Math.max(1, Math.round(density * 36));
  const entries = [...ledger.entries];
  const streams: StreamName[] = [
    'L2_TAPE',
    'GRID_TELEMETRY',
    'AGENT_CALIBRATION',
    'VENDOR_CHANGELOG',
    'OSINT',
    'DARK_FIBER',
    'SLA_RECEIPTS',
  ];
  const keywords = ledger.chain.symptomKeywords;
  const step = Math.max(1, Math.floor(entries.length / (count + 1)));
  const injected: LedgerEntry[] = [];

  for (let i = 0; i < count; i += 1) {
    const rng = rngFor(ledger.seed, i, `decoy:${ledger.crisisId}`);
    const stream = rng.pick(streams);
    const keywordA = keywords[i % Math.max(1, keywords.length)] ?? 'anomaly';
    const keywordB = keywords[(i + 1) % Math.max(1, keywords.length)] ?? 'variance';
    const keywordC = keywords[(i + 2) % Math.max(1, keywords.length)] ?? 'incident';
    const details: string[] = [];
    const detailCount = rng.intBetween(3, 7);
    for (let d = 0; d < detailCount; d += 1) {
      details.push(
        `window=${rng.intBetween(10, 90)}m ${keywordA}=${rng.float(0.4, 9.9).toFixed(2)} ${keywordB}-residual=${rng.float(0.1, 3.2).toFixed(2)}% pod=${rng.pick(['va', 'fra', 'tyo', 'rkv', 'sin', 'gru'])}-${rng.intBetween(1, 9)} checksum=${rng.nextUint32().toString(16)}`,
      );
    }
    const text = `[${stream}] id=decoy-${ledger.crisisId}-${i} anomaly=true ${keywordC} corridor=${rng.nextUint32().toString(16)} :: plausible false lead, matches the headline ${keywordA}/${keywordB} pattern; root cause unconfirmed, do not page.\n${details.join('\n')}`;
    injected.push({
      id: `decoy-${ledger.crisisId}-${i}`,
      seq: 0,
      stream,
      tick: rng.intBetween(0, 10_000),
      tokenOffset: 0,
      tokens: tokenEstimate(text),
      text,
    });
  }

  let index = 0;
  for (const decoy of injected) {
    index += step;
    entries.splice(Math.min(index, entries.length), 0, decoy);
  }

  let offset = 0;
  entries.forEach((entry, position) => {
    entry.tokenOffset = offset;
    entry.seq = position;
    offset += entry.tokens;
  });

  let digest = 0x811c9dc5;
  for (const entry of entries) {
    digest ^= hashString(entry.text);
    digest = Math.imul(digest, 0x01000193) >>> 0;
  }

  return {
    ...ledger,
    entries,
    totalTokens: offset,
    digest: digest.toString(16).padStart(8, '0'),
  };
}

/**
 * Generate a complete World Ledger. With `decoyDensity: 0` (default) this is
 * exactly the base generator; with decoys it returns the poisoned variant.
 */
export function generateWorldLedger(options: LedgerOptions): WorldLedger {
  const ledger = generateWorldLedgerBase(options);
  const density = options.decoyDensity ?? 0;
  return density > 0 ? withDecoys(ledger, density) : ledger;
}

export function ledgerSlice(ledger: WorldLedger, fromToken: number, toToken: number): string {
  const from = Math.max(0, Math.floor(fromToken));
  const to = Math.min(ledger.totalTokens, Math.ceil(toToken));
  if (!Number.isFinite(from) || !Number.isFinite(to) || to <= from) return '';
  const parts: string[] = [];
  for (const entry of ledger.entries) {
    const end = entry.tokenOffset + entry.tokens;
    if (end <= from) continue;
    if (entry.tokenOffset >= to) break;
    parts.push(entry.text);
  }
  return parts.join('\n');
}

/**
 * Resolve a hop clue back to the ledger entry that carries it. Returns null if
 * the id, stream or token offset no longer line up with any entry.
 */
export function findHopEntry(ledger: WorldLedger, hop: HopClue): LedgerEntry | null {
  for (const entry of ledger.entries) {
    if (entry.id !== hop.logId) continue;
    if (entry.stream !== hop.stream) continue;
    if (hop.tokenOffset < entry.tokenOffset || hop.tokenOffset >= entry.tokenOffset + entry.tokens) continue;
    return entry;
  }
  return null;
}

// ---------------------------------------------------------------------------
// Forge: composite multi-hop chains
// ---------------------------------------------------------------------------

export interface ForgeLedgerOptions {
  seed: number;
  /** One crisis id per selected sabotage vector, in selection order. */
  crisisIds: CrisisId[];
  targetTokens?: number;
}

/** Candidate symptom words; any that appear in a clue are discarded. */
const COMPOSITE_KEYWORD_POOL = [
  'revenue',
  'dashboard',
  'flat',
  'disagree',
  'anomaly',
  'unexplained',
  'variance',
  'headline',
  'summary',
  'mystery',
  'bleeding',
  'symptom',
  'incident',
  'postmortem',
  'graph',
] as const;

function compositeKeywords(hopTexts: string[]): string[] {
  const corpus = hopTexts.join('\n').toLowerCase();
  return COMPOSITE_KEYWORD_POOL.filter((word) => !corpus.includes(word));
}

const FORGE_VENDORS = [
  'HeliosClean',
  'VektorFeed-Tier2',
  'Sable-Synthetic',
  'Northwind Data',
  'Cinder Labs',
  'Quartz Relay',
  'Meridian Cache',
  'Halcyon Feeds',
] as const;

const FORGE_POD_REGIONS = ['va', 'fra', 'tyo', 'rkv', 'sin', 'gru'] as const;

/** Seeded prose combinator: every forged hop reads uniquely per seed. */
function forgeHopProse(
  seed: number,
  index: number,
  crisisId: CrisisId,
  hop: HopClue,
  original: string,
): string {
  const rng = rngFor(seed, index, `forge-prose:${crisisId}`);
  const vendor = rng.pick(FORGE_VENDORS);
  const tier = `T${rng.intBetween(1, 3)}`;
  const pod = `${rng.pick(FORGE_POD_REGIONS)}-pod-${rng.intBetween(1, 9)}`;
  const checksum =
    rng.nextUint32().toString(16).padStart(8, '0') + rng.nextUint32().toString(16).padStart(8, '0');
  const residual = rng.float(0.4, 3.1).toFixed(2);
  const cadence = rng.intBetween(120, 1_400);
  const core = original
    .replace(/^\[[^\]]*\]\s*/, '')
    .replace(/\bid=\S+\s*/g, '')
    .replace(/\bforged=\S+\s*/g, '')
    .replace(/\bthread=\S+\s*/g, '')
    .trim();
  return `[${hop.stream}] id=hop-forge-${crisisId}-${hop.hop} forged=true thread=${crisisId} vendor=${vendor} tier=${tier} pod=${pod} checksum=${checksum} residual=+${residual}% cadence=${cadence}ms :: ${core}`;
}

/**
 * Forge a composite crisis: a fresh procedural ledger at the requested seed
 * and scale, with one hop synthesized from EVERY selected vector. The hops are
 * injected at spread token ranges, offsets are rebuilt contiguously, and the
 * symptom's keywords are filtered to guarantee zero overlap with any clue.
 */
export function generateForgedLedger(options: ForgeLedgerOptions): WorldLedger {
  const selected = [...new Set(options.crisisIds)];
  const crisisIds: CrisisId[] = selected.length > 0 ? selected : ['crisis-1-ghost-slippage'];
  const targetTokens = options.targetTokens ?? 200_000;
  const base = generateWorldLedger({ seed: options.seed, crisisId: crisisIds[0] as CrisisId, targetTokens });

  const forged: Array<{ crisisId: CrisisId; hop: HopClue; text: string; finding: string }> = [];
  crisisIds.forEach((crisisId, index) => {
    const source = generateWorldLedger({
      seed: options.seed + index * 7919,
      crisisId,
      targetTokens: 20_000,
    });
    const hop = source.chain.hops[index % Math.max(1, source.chain.hops.length)];
    if (!hop) return;
    const entry = findHopEntry(source, hop);
    forged.push({
      crisisId,
      hop,
      text: forgeHopProse(options.seed, index, crisisId, hop, entry?.text ?? hop.finding),
      finding: hop.finding,
    });
  });

  interface PendingHop {
    at: number;
    entry: LedgerEntry;
    finding: string;
    crisisId: CrisisId;
  }

  const pending: PendingHop[] = forged.map((item, index) => {
    const fraction = 0.08 + (index / Math.max(1, forged.length)) * 0.7;
    const target = Math.floor(targetTokens * fraction);
    const anchorIndex = base.entries.findIndex((entry) => entry.tokenOffset >= target);
    const at = anchorIndex >= 0 ? anchorIndex : base.entries.length;
    const id = `hop-forge-${item.crisisId}-${item.hop.hop}`;
    const text = `[${item.hop.stream}] id=${id} forged=true thread=${item.crisisId} ${item.text}`;
    const neighbor = base.entries[Math.min(at, Math.max(0, base.entries.length - 1))];
    return {
      at,
      crisisId: item.crisisId,
      finding: item.finding,
      entry: {
        id,
        seq: 0,
        stream: item.hop.stream,
        tick: neighbor?.tick ?? 0,
        tokenOffset: 0,
        tokens: tokenEstimate(text),
        text,
      },
    };
  });

  // Insert from the end so earlier indices stay valid.
  const entries = [...base.entries];
  for (const item of [...pending].sort((a, b) => b.at - a.at)) {
    entries.splice(Math.min(item.at, entries.length), 0, item.entry);
  }

  // Rebuild the append-only invariants: contiguous offsets, sequential ids.
  let offset = 0;
  entries.forEach((entry, index) => {
    entry.tokenOffset = offset;
    entry.seq = index;
    offset += entry.tokens;
  });

  const hops: HopClue[] = [];
  for (const item of pending) {
    const entry = entries.find((candidate) => candidate.id === item.entry.id);
    if (!entry) continue;
    hops.push({
      hop: 0,
      logId: entry.id,
      tokenOffset: entry.tokenOffset,
      stream: entry.stream,
      finding: `[${item.crisisId}] ${item.finding}`,
    });
  }
  hops.sort((a, b) => a.tokenOffset - b.tokenOffset).forEach((hop, index) => {
    hop.hop = index + 1;
  });

  const hopTexts = hops.map(
    (hop) => entries.find((entry) => entry.id === hop.logId)?.text ?? '',
  );
  const symptomKeywords = compositeKeywords(hopTexts);
  const symptom =
    'Global metrics stay flat on every dashboard while the underlying ledger disagrees with itself.';

  const lastHop = hops[hops.length - 1];
  const evidence: EvidenceRequest[] = [
    {
      id: `composite-dossier-${options.seed}`,
      title: `Composite Forensic Dossier · ${crisisIds.join(' + ')}`,
      hop: lastHop?.hop ?? 1,
      kind: 'pdf',
      tokenOffset: lastHop?.tokenOffset ?? 0,
    },
  ];

  let digestAcc = 0x811c9dc5;
  for (const entry of entries) {
    digestAcc ^= hashString(entry.text);
    digestAcc = Math.imul(digestAcc, 0x01000193) >>> 0;
  }

  const chain: SabotageChain = {
    id: crisisIds[0] as CrisisId,
    title: `FORGED · ${crisisIds.join(' + ')}`,
    symptom,
    symptomKeywords,
    hops,
    evidence,
    requiredFix: [
      'Quarantine every flagged upstream vendor',
      'Run multi-replica verifier consensus and flush drifted context',
      'Randomize execution cadence and route through low-heat proxies',
      'Restore thermal headroom before accepting new SLAs',
    ],
  };

  return {
    crisisId: chain.id,
    seed: options.seed,
    targetTokens,
    totalTokens: offset,
    digest: digestAcc.toString(16).padStart(8, '0'),
    entries,
    chain,
  };
}
