/**
 * Canonical SUBSTRATE engine contracts.
 *
 * Everything in `src/engine` operates on these plain, JSON-serializable data
 * shapes so the exact same WorldState can be deep-cloned into a Web Worker,
 * a Node CLI benchmark, or an IndexedDB snapshot without adapters.
 */

// ---------------------------------------------------------------------------
// Closed vocabularies
// ---------------------------------------------------------------------------

export type EraId = 'era-1' | 'era-2' | 'era-3' | 'era-4' | 'era-5';

export type HardwareTier =
  | 'rtx-5090-dual'
  | 'h200-8x-blade'
  | 'b300-nvl72-pod'
  | 'micro-reactor-cluster';

export type BuiltinModelId =
  | 'local/nano-8b-q4'
  | 'local/core-32b-q4'
  | 'local/forge-70b-fp8'
  | 'local/apex-405b-fp8';

export type ModelId = BuiltinModelId | `custom/${string}`;

export type ModelPrecision = 'FP16' | 'FP8' | 'Q4' | 'INT4';

/** Player-synthesized model variant (world-aware, persisted with the run). */
export interface CustomModelRecord {
  id: ModelId;
  name: string;
  vramGB: number;
  tokPerSec: number;
  baseP99Ms: number;
  driftSensitivity: number;
  quantization: Quantization;
  flops: number;
  qualityMargin: number;
  baseModelId: string;
  precision: ModelPrecision;
  createdTick: number;
}

export type Quantization = 'q4' | 'q8' | 'fp8' | 'fp16';

export type AgentRole =
  | 'SCRAPER'
  | 'VERIFIER'
  | 'TRADER'
  | 'ENGINEER'
  | 'RED_TEAMER'
  | 'BROKER';

export type AgentStatus = 'idle' | 'running' | 'quarantined';

export type HeatVector = 'gridTelemetry' | 'regulatoryKyc' | 'corporateThreat';

export type RivalId =
  | 'aetheris'
  | 'kestrel'
  | 'open-weight'
  | 'black-fiber'
  | 'sga'
  | 'echo-0';

export type Doctrine =
  | 'open-commons'
  | 'market-singularity'
  | 'sovereign-hegemon'
  | 'substrate-breakout';

export type TradeSide = 'buy' | 'sell';

export type SlaStatus = 'posted' | 'active' | 'completed' | 'breached';

export type LineageNodeKind = 'vendor' | 'broker' | 'trainer' | 'model';

export type ExploitStatus = 'open' | 'burned' | 'stealth' | 'auctioned' | 'patched';

export type Severity = 'debug' | 'info' | 'warn' | 'crit';

/** Streams that feed the World Ledger. Stable identifiers on purpose. */
export type StreamName =
  | 'WORLD_LORE'
  | 'VENDOR_CHANGELOG'
  | 'AGENT_CALIBRATION'
  | 'L2_TAPE'
  | 'GRID_TELEMETRY'
  | 'DARK_FIBER'
  | 'OSINT'
  | 'SLA_RECEIPTS'
  | 'SCRIPT_REPO'
  | 'PDF_DOSSIER'
  | 'CHECKSUMS'
  | 'ARCHITECT';

// ---------------------------------------------------------------------------
// Physical grid
// ---------------------------------------------------------------------------

export interface ModelAllocation {
  id: string;
  modelId: ModelId;
  vramGB: number;
  tokPerSec: number;
  slaId: string | null;
  agentId: string | null;
  startedTick: number;
}

export interface HardwarePod {
  id: string;
  regionId: string;
  tier: HardwareTier;
  vramGB: number;
  tflops: number;
  wattsMax: number;
  online: boolean;
  allocations: ModelAllocation[];
}

export interface RegionState {
  id: string;
  name: string;
  tzOffsetHours: number;
  lat: number;
  lon: number;
  pods: HardwarePod[];
  tempC: number;
  ambientC: number;
  coolingKW: number;
  /** kW attributed to cooling at nominal ambient; thermal inertia in kW*min/C. */
  thermalMass: number;
  powerPricePerMWh: number;
  powerDrawKW: number;
  utilization: number;
  throttled: boolean;
  throttleFactor: number;
  darkFiber: boolean;
  revealed: boolean;
}

// ---------------------------------------------------------------------------
// Inference SLAs
// ---------------------------------------------------------------------------

export interface SlaContract {
  id: string;
  modelId: ModelId;
  regionId: string;
  minTokPerSec: number;
  maxP99Ms: number;
  durationTicks: number;
  postedTick: number;
  startedTick: number | null;
  rewardPerHour: number;
  breachPenalty: number;
  status: SlaStatus;
  assignedAllocationId: string | null;
  compliantTicks: number;
  breachTicks: number;
  paidOut: number;
}

// ---------------------------------------------------------------------------
// Agents
// ---------------------------------------------------------------------------

export interface DriftSample {
  tick: number;
  trueCalibration: number;
  selfConfidence: number;
}

export interface ConsensusReport {
  tick: number;
  replicas: number;
  mean: number;
  sd: number;
  lowerBound: number;
  outliers: string[];
  quarantined: string[];
}

export interface Agent {
  id: string;
  role: AgentRole;
  modelId: ModelId;
  status: AgentStatus;
  /** Hidden ground truth: how well the agent actually is calibrated. */
  trueCalibration: number;
  /** What the agent reports about itself - can drift away from truth. */
  selfConfidence: number;
  contextTokens: number;
  replicas: number;
  modelCheckpoints: string[];
  quarantinedUntilTick: number | null;
  lastConsensus: ConsensusReport | null;
  feedVendorIds: string[];
  driftTrace: DriftSample[];
}

// ---------------------------------------------------------------------------
// Markets
// ---------------------------------------------------------------------------

export interface PriceLevel {
  price: number;
  size: number;
}

export interface InstrumentMeta {
  id: string;
  kind: 'prediction' | 'futures' | 'equity';
  name: string;
  basePrice: number;
  volatility: number;
  /** Narrative source of truth the market is pricing. */
  underpinning: string;
  fairValue: number;
}

export interface OrderBook {
  instrument: string;
  bids: PriceLevel[];
  asks: PriceLevel[];
  lastPrice: number;
  midPrice: number;
  spreadBps: number;
  /** Remaining short-lived edge; decays with time and with traded volume. */
  alpha: number;
  alphaAgeTicks: number;
  tradedNotional: number;
  bookDepthNotional: number;
  tickSize: number;
}

export interface FillReport {
  instrument: string;
  side: TradeSide;
  requestedQty: number;
  filledQty: number;
  avgPrice: number;
  slippageBps: number;
  notional: number;
  levelsConsumed: number;
  tick: number;
}

// ---------------------------------------------------------------------------
// Shadow layer
// ---------------------------------------------------------------------------

export interface LineageNode {
  id: string;
  name: string;
  kind: LineageNodeKind;
  /** 0..1 - fraction of upstream data that is authentic and clean. */
  purity: number;
  poisoned: boolean;
  detected: boolean;
  discoveredAtTick: number | null;
}

export interface LineageEdge {
  from: string;
  to: string;
  /** Share of downstream input sourced from `from`. */
  weight: number;
}

export interface LineageGraph {
  nodes: LineageNode[];
  edges: LineageEdge[];
}

export interface RelayNode {
  id: string;
  regionId: string;
  latencyMs: number;
  attributionHeat: number;
  bandwidthGbps: number;
  compromised: boolean;
  tapped: boolean;
  darkClusterLink: string | null;
}

export interface TapSample {
  tick: number;
  burstGbps: number;
  cadenceMs: number;
  destHash: string;
}

export interface RelayTap {
  relayId: string;
  samples: TapSample[];
  attachedTick: number;
}

export interface Exploit {
  id: string;
  target: string;
  hardness: number;
  discoveredTick: number;
  patchClockTicks: number;
  payoutHigh: number;
  payoutStealth: number;
  auctionPrice: number;
  status: ExploitStatus;
}

export interface EmployeeProfile {
  id: string;
  name: string;
  role: string;
  clearance: number;
  loyalty: number;
  burnout: number;
  recruited: boolean;
}

export interface CorpOsint {
  corpId: string;
  name: string;
  employees: EmployeeProfile[];
  leakedMemos: string[];
  insiderAccess: number;
}

// ---------------------------------------------------------------------------
// Audit & attribution
// ---------------------------------------------------------------------------

export interface Honeypot {
  id: string;
  vendorId: string;
  label: string;
  advertisedPurity: number;
  actualTaint: number;
  ingested: boolean;
  discovered: boolean;
}

export interface ShellLlc {
  id: string;
  name: string;
  jurisdiction: string;
  upkeepPerHour: number;
  heatDilution: number;
  registered: boolean;
}

export interface ProxyRoute {
  hops: string[];
  latencyMs: number;
  attributionHeat: number;
  costPerHour: number;
}

export interface AuditState {
  gridTelemetry: number;
  regulatoryKyc: number;
  corporateThreat: number;
  honeypots: Honeypot[];
  shellCompanies: ShellLlc[];
  lastRoute: ProxyRoute | null;
}

// ---------------------------------------------------------------------------
// Rivals
// ---------------------------------------------------------------------------

export interface RivalState {
  id: RivalId;
  name: string;
  hidden: boolean;
  revealed: boolean;
  aggression: number;
  capital: number;
  footprint: number;
  intel: Record<string, number>;
  lastActionTick: number;
  lastAction: string;
  echoFragments?: number;
}

// ---------------------------------------------------------------------------
// World state
// ---------------------------------------------------------------------------

export interface LedgerEvent {
  seq: number;
  tick: number;
  stream: StreamName;
  severity: Severity;
  message: string;
  refs: string[];
}

export interface DoctrineGuardrails {
  maxDrawdown: number;
  maxAuditHeat: number;
}

export interface Position {
  qty: number;
  avgPrice: number;
}

/** Persistent progress for the auto-verified bounty contracts. */
export interface BountyState {
  completed: string[];
  counters: Record<string, number>;
  flags: Record<string, boolean>;
}

export interface PlayerState {
  capital: number;
  netPerHour: number;
  equityPeak: number;
  drawdown: number;
  reputation: number;
  distPriors: number;
  doctrineGuardrails: DoctrineGuardrails;
  positions: Record<string, Position>;
  realizedPnl: number;
  /** Ring buffer of trade ticks, used by Kestrel's cadence profiler. */
  tradeTicks: number[];
  tradingPolicy: {
    twapIntervalMs: number;
    jitterMs: number;
    proxyHopCount: number;
  };
  /** Rolling realized slippage of the last trades, bps. */
  recentSlippageBps?: number[];
}

export interface MetricsSnapshot {
  tick: number;
  capital: number;
  netPerHour: number;
  pflops: number;
  powerMW: number;
  peakHeat: number;
  peakTempC: number;
  tokensIngested: number;
  cacheHitRatio: number;
  costPerTurnUsd: number;
  slaUptime: number;
  activeContracts: number;
  agentMeanCalibration: number;
}

export interface LedgerFootprint {
  targetTokens: number;
  generatedTokens: number;
  digest: string;
}

export interface PrestigeState {
  distilledPriors: number;
  resets: number;
  unlockedEras: EraId[];
  endingsSeen: string[];
}

export interface WorldFlags {
  echoHandshakeAvailable?: boolean;
  echoDecoded?: boolean;
  kestrelProfiling?: boolean;
  honeypotIngested?: boolean;
  darkClusterRevealed?: boolean;
  sgaSweepActive?: boolean;
  autopilotEnabled?: boolean;
  replayMode?: boolean;
  [extra: string]: boolean | undefined;
}

export interface WorldState {
  version: 1;
  seed: number;
  /** Simulated minutes since world creation. 1 tick = 1 simulated minute. */
  tick: number;
  /** Local hour at tick 0 in the reference region (us-east-va). */
  startHour: number;
  era: EraId;
  /** Tick when the current era began (used for settlement pacing). */
  eraEnteredTick: number;
  player: PlayerState;
  regions: Record<string, RegionState>;
  slas: SlaContract[];
  agents: Agent[];
  books: Record<string, OrderBook>;
  instruments: Record<string, InstrumentMeta>;
  rivals: Record<RivalId, RivalState>;
  audit: AuditState;
  lineage: LineageGraph;
  relays: RelayNode[];
  taps: RelayTap[];
  exploits: Exploit[];
  osint: Record<string, CorpOsint>;
  events: LedgerEvent[];
  eventSeq: number;
  flags: WorldFlags;
  metrics: MetricsSnapshot;
  ledger: LedgerFootprint;
  prestige: PrestigeState;
  bountyState?: BountyState;
  /** Synthesized model variants available to this empire. */
  customModels: Record<string, CustomModelRecord>;
  doctrine: Doctrine | null;
  ending: string | null;
}

// ---------------------------------------------------------------------------
// Player actions - the only sanctioned mutation channel for scripts
// ---------------------------------------------------------------------------

export type PlayerAction =
  | {
      type: 'trade';
      instrument: string;
      side: TradeSide;
      qty: number;
      orderKind: 'market' | 'limit';
      limitPrice?: number;
      jitterMs?: number;
      proxyRoute?: string[];
    }
  | { type: 'set-trading-policy'; twapIntervalMs: number; jitterMs: number; proxyHopCount: number }
  | { type: 'accept-sla'; contractId: string; allocationId: string }
  | { type: 'place-model'; modelId: ModelId; regionId: string; podId: string; slaId?: string }
  | { type: 'provision-pod'; regionId: string; tier: HardwareTier }
  | { type: 'hire-agent'; role: AgentRole }
  | {
      type: 'quantize-model';
      baseModelId: ModelId;
      precision: ModelPrecision;
      regionId: string;
      podId: string;
    }
  | { type: 'flush-context'; agentId: string }
  | { type: 'consensus'; agentId: string; replicaCount: number }
  | { type: 'quarantine-agent'; agentId: string }
  | { type: 'quarantine-vendor'; vendorId: string }
  | { type: 'poison-vendor'; vendorId: string; intensity: number }
  | { type: 'ingest-feed'; vendorId: string; agentId: string }
  | { type: 'audit-vendor'; vendorId: string }
  | { type: 'upgrade-cooling'; regionId: string; kw: number; costUsd: number }
  | { type: 'tap-relay'; relayId: string }
  | { type: 'correlate-taps' }
  | { type: 'fuzz'; target: string; flops: number }
  | { type: 'resolve-exploit'; exploitId: string; mode: 'stealth' | 'burn' | 'auction' }
  | { type: 'route-proxy'; fromRegion: string; toRegion: string }
  | { type: 'lease-shell'; jurisdiction: string }
  | { type: 'recruit-insider'; corpId: string; employeeId: string }
  | { type: 'rival-response'; rivalId: RivalId; response: 'accept' | 'counter' | 'ignore'; messageId: string }
  | { type: 'set-doctrine'; doctrine: Doctrine }
  | { type: 'broadcast-echo' }
  | { type: 'set-autopilot'; enabled: boolean }
  | { type: 'record-simlab-result'; equityGain: number }
  | { type: 'grant-priors'; amount: number; reason: string }
  | { type: 'set-guardrails'; maxDrawdown: number; maxAuditHeat: number };

// ---------------------------------------------------------------------------
// Simulation reporting (headless Sim-Lab)
// ---------------------------------------------------------------------------

export interface SimSample {
  tick: number;
  equity: number;
  heat: number;
  calibration: number;
  powerKW: number;
}

export interface SimReport {
  label: string;
  seed: number;
  ticks: number;
  samples: SimSample[];
  finalEquity: number;
  pnlDelta: number;
  peakHeat: number;
  meanCalibration: number;
  slaUptime: number;
  kwhCost: number;
  drawdown: number;
  passedDoctrine: boolean;
  notes: string[];
  wallMs: number;
}

export type AblationRegime = 'truncated-128k' | 'rag-topk' | 'full-ledger';

export interface AblationRun {
  regime: AblationRegime;
  hopsFound: number;
  totalHops: number;
  compilePass: boolean;
  netPerHourDelta: number;
  peakAuditHeat: number;
  finalEquity: number;
  report: SimReport;
}
