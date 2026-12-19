/**
 * SUBSTRATE SDK · authoritative SubstrateContext contract.
 *
 * This ambient declaration file is injected into Monaco and into every
 * sandboxed script. It is the source of truth: `src/runtime/sandbox.ts` must
 * implement `SubstrateContext` exactly, and a consistency test asserts the
 * runtime exposes every member declared here.
 *
 * Design rule: views never leak hidden engine state. An agent's
 * `trueCalibration` is not here; a payload vendor's real purity is `null`
 * until an audit discovers it; rival `intel` is not here.
 */

// ---------------------------------------------------------------------------
// Views
// ---------------------------------------------------------------------------

type SubstrateRegionId = string;
type SubstrateModelId =
  | 'local/nano-8b-q4'
  | 'local/core-32b-q4'
  | 'local/forge-70b-fp8'
  | 'local/apex-405b-fp8'
  | `custom/${string}`;
type SubstrateAgentRole = 'SCRAPER' | 'VERIFIER' | 'TRADER' | 'ENGINEER' | 'RED_TEAMER' | 'BROKER';
type SubstrateAgentStatus = 'idle' | 'running' | 'quarantined';
type SubstrateTradeSide = 'buy' | 'sell';
type SubstrateRivalId = 'aetheris' | 'kestrel' | 'open-weight' | 'black-fiber' | 'sga' | 'echo-0';

interface SubstrateAllocation {
  id: string;
  modelId: SubstrateModelId;
  vramGB: number;
  tokPerSec: number;
  slaId: string | null;
  startedTick: number;
}

interface SubstratePod {
  id: string;
  regionId: SubstrateRegionId;
  tier: string;
  vramGB: number;
  freeVramGB: number;
  tflops: number;
  wattsMax: number;
  online: boolean;
  allocations: SubstrateAllocation[];
}

interface SubstrateRegion {
  id: SubstrateRegionId;
  name: string;
  tzOffsetHours: number;
  lat: number;
  lon: number;
  powerPricePerMWh: number;
  powerDrawKW: number;
  utilization: number;
  tempC: number;
  ambientC: number;
  coolingKW: number;
  throttled: boolean;
  throttleFactor: number;
  darkFiber: boolean;
  revealed: boolean;
  pods: SubstratePod[];
}

interface SubstrateModel {
  id: SubstrateModelId;
  name: string;
  vramGB: number;
  tokPerSec: number;
  baseP99Ms: number;
  quantization: string;
}

interface SubstrateSla {
  id: string;
  modelId: SubstrateModelId;
  regionId: SubstrateRegionId;
  minTokPerSec: number;
  maxP99Ms: number;
  durationTicks: number;
  postedTick: number;
  startedTick: number | null;
  rewardPerHour: number;
  breachPenalty: number;
  status: 'posted' | 'active' | 'completed' | 'breached';
  assignedAllocationId: string | null;
  compliantTicks: number;
  breachTicks: number;
  paidOut: number;
}

interface SubstrateConsensus {
  tick: number;
  replicas: number;
  mean: number;
  sd: number;
  lowerBound: number;
  outliers: string[];
  quarantined: string[];
}

interface SubstrateAgent {
  id: string;
  role: SubstrateAgentRole;
  modelId: SubstrateModelId;
  status: SubstrateAgentStatus;
  /** What the agent says about itself - not ground truth. */
  selfConfidence: number;
  /** Honest player-facing estimate: consensus lower bound when fresh, else self-report. */
  reportedCalibration: number;
  contextTokens: number;
  replicas: number;
  quarantinedUntilTick: number | null;
  lastConsensus: SubstrateConsensus | null;
  feedVendorIds: string[];
}

interface SubstrateLevel {
  price: number;
  size: number;
}

interface SubstrateBook {
  instrument: string;
  bids: SubstrateLevel[];
  asks: SubstrateLevel[];
  lastPrice: number;
  midPrice: number;
  spreadBps: number;
  alpha: number;
  alphaAgeTicks: number;
  tradedNotional: number;
  tickSize: number;
}

interface SubstrateInstrument {
  id: string;
  kind: 'prediction' | 'futures' | 'equity';
  name: string;
  fairValue: number;
}

interface SubstrateFill {
  instrument: string;
  side: SubstrateTradeSide;
  requestedQty: number;
  filledQty: number;
  avgPrice: number;
  slippageBps: number;
  notional: number;
  levelsConsumed: number;
  tick: number;
}

interface SubstrateRival {
  id: SubstrateRivalId;
  name: string;
  hidden: boolean;
  revealed: boolean;
  aggression: number;
  capital: number;
  footprint: number;
  lastAction: string;
  lastActionTick: number;
}

interface SubstrateLineageNode {
  id: string;
  name: string;
  kind: 'vendor' | 'broker' | 'trainer' | 'model';
  /** Null until an audit has discovered the real number. */
  purity: number | null;
  poisoned: boolean;
  detected: boolean;
}

interface SubstrateLineageAudit {
  flagged: Array<{ id: string; name: string; purity: number }>;
  worstNodeId: string | null;
  worstPurity: number;
}

interface SubstrateRelay {
  id: string;
  regionId: SubstrateRegionId;
  latencyMs: number;
  attributionHeat: number;
  bandwidthGbps: number;
  compromised: boolean;
  tapped: boolean;
}

interface SubstrateTapSample {
  tick: number;
  burstGbps: number;
  cadenceMs: number;
  destHash: string;
}

interface SubstrateCorrelation {
  clusterId: string | null;
  relays: string[];
  meanCorrelation: number;
}

interface SubstrateExploit {
  id: string;
  target: string;
  discoveredTick: number;
  patchClockTicks: number;
  payoutHigh: number;
  payoutStealth: number;
  auctionPrice: number;
  status: 'open' | 'burned' | 'stealth' | 'auctioned' | 'patched';
}

interface SubstrateEmployee {
  id: string;
  name: string;
  role: string;
  clearance: number;
  loyalty: number;
  burnout: number;
  recruited: boolean;
}

interface SubstrateCorp {
  corpId: string;
  name: string;
  insiderAccess: number;
  employees: SubstrateEmployee[];
  leakedMemos: string[];
}

interface SubstrateHeat {
  gridTelemetry: number;
  regulatoryKyc: number;
  corporateThreat: number;
  peak: number;
}

interface SubstrateHoneypot {
  id: string;
  vendorId: string;
  label: string;
  advertisedPurity: number;
  ingested: boolean;
  discovered: boolean;
}

interface SubstrateShell {
  id: string;
  name: string;
  jurisdiction: string;
  upkeepPerHour: number;
  heatDilution: number;
}

interface SubstrateRoute {
  hops: string[];
  latencyMs: number;
  attributionHeat: number;
  costPerHour: number;
}

interface SubstrateMetrics {
  tick: number;
  capital: number;
  netPerHour: number;
  pflops: number;
  powerMW: number;
  peakHeat: number;
  peakTempC: number;
  activeContracts: number;
}

interface SubstrateHudPanel {
  type: 'sparkline' | 'gauge' | 'table' | 'alert';
  title: string;
  data:
    | number[]
    | Array<[string, string | number]>
    | { value: number; max: number; unit?: string }
    | string;
}

// ---------------------------------------------------------------------------
// Services
// ---------------------------------------------------------------------------

interface SubstrateGridService {
  regions(): SubstrateRegion[];
  region(id: SubstrateRegionId): SubstrateRegion | null;
  pods(regionId?: SubstrateRegionId): SubstratePod[];
  powerPrice(regionId: SubstrateRegionId): number;
  temperature(regionId: SubstrateRegionId): number;
  fiberLatency(a: SubstrateRegionId, b: SubstrateRegionId): number;
  localHour(regionId: SubstrateRegionId): number;
}

interface SubstrateSlaService {
  contracts(status?: SubstrateSla['status']): SubstrateSla[];
  models(): SubstrateModel[];
  accept(contractId: string, allocationId: string): Promise<boolean>;
  placeModel(
    modelId: SubstrateModelId,
    options?: { regionId?: SubstrateRegionId; podId?: string; slaId?: string },
  ): Promise<SubstrateAllocation | null>;
}

interface SubstrateAgentService {
  list(): SubstrateAgent[];
  get(id: string): SubstrateAgent | null;
  consensus(id: string, replicas?: number): Promise<SubstrateConsensus | null>;
  flushContext(id: string): Promise<boolean>;
  quarantine(id: string): Promise<boolean>;
}

interface SubstrateMarketService {
  instruments(): SubstrateInstrument[];
  book(instrument: string): SubstrateBook | null;
  alpha(instrument: string): number;
  trade(
    instrument: string,
    side: SubstrateTradeSide,
    qty: number,
    options?: {
      orderKind?: 'market' | 'limit';
      limitPrice?: number;
      jitterMs?: number;
      proxyRoute?: string[];
    },
  ): Promise<SubstrateFill | null>;
}

interface SubstrateRiskService {
  fractionalKelly(winProb: number, netOdds: number, fraction?: number, maxFraction?: number): number;
  varEstimate(notional: number, sigma: number, confidence?: number, horizonTicks?: number): number;
  drawdownGuard(maxDrawdown?: number): { blocked: boolean; drawdown: number };
  markToMarket(): number;
}

interface SubstrateDataService {
  lineage(): SubstrateLineageNode[];
  purity(nodeId: string): number | null;
  audit(): Promise<SubstrateLineageAudit>;
  ingest(vendorId: string, agentId: string): Promise<boolean>;
  poison(vendorId: string, intensity: number): Promise<boolean>;
  quarantine(vendorId: string): Promise<boolean>;
}

interface SubstrateTapService {
  relays(): SubstrateRelay[];
  attach(relayId: string): Promise<boolean>;
  correlate(): Promise<SubstrateCorrelation>;
  samples(relayId: string): SubstrateTapSample[];
}

interface SubstrateExploitService {
  targets(): string[];
  fuzz(target: string, flops: number): Promise<SubstrateExploit | null>;
  open(): SubstrateExploit[];
  resolve(id: string, mode: 'stealth' | 'burn' | 'auction'): Promise<boolean>;
}

interface SubstrateOsintService {
  corps(): SubstrateCorp[];
  employees(corpId: string): SubstrateEmployee[];
  recruit(corpId: string, employeeId: string): Promise<boolean>;
  auditVendor(vendorId: string): Promise<{ purity: number; honeypot: boolean } | null>;
}

interface SubstrateAuditService {
  heat(): SubstrateHeat;
  honeypots(): SubstrateHoneypot[];
  shells(): SubstrateShell[];
  leaseShell(jurisdiction: string): Promise<SubstrateShell | null>;
  upgradeCooling(regionId: SubstrateRegionId, kw: number, costUsd: number): Promise<boolean>;
}

interface SubstrateNetService {
  findLowestHeatRoute(from: SubstrateRegionId, to: SubstrateRegionId): SubstrateRoute | null;
  route(from: SubstrateRegionId, to: SubstrateRegionId): Promise<SubstrateRoute | null>;
}

interface SubstrateCommsService {
  rivals(): SubstrateRival[];
  message(rivalId: SubstrateRivalId, body: string): Promise<boolean>;
  broadcastEcho(): Promise<boolean>;
}

interface SubstrateRepoService {
  read(path: string): string | null;
  write(path: string, content: string): Promise<void>;
  list(prefix?: string): string[];
}

interface SubstrateDbService {
  get<T = unknown>(key: string): Promise<T | undefined>;
  set<T = unknown>(key: string, value: T): Promise<void>;
  delete(key: string): Promise<boolean>;
  keys(prefix?: string): Promise<string[]>;
}

type SubstrateEventHandler = (payload: unknown) => void | Promise<void>;

interface SubstrateEventService {
  on(event: string, handler: SubstrateEventHandler): () => void;
  once(event: string, handler: SubstrateEventHandler): () => void;
  emit(event: string, payload?: unknown): Promise<void>;
}

interface SubstrateHudService {
  panel(id: string, spec: SubstrateHudPanel): void;
  update(id: string, data: SubstrateHudPanel['data']): void;
}

interface SubstrateLogService {
  info(message: string, data?: Record<string, unknown>): void;
  warn(message: string, data?: Record<string, unknown>): void;
  crit(message: string, data?: Record<string, unknown>): void;
}

interface SubstrateContext {
  readonly tick: number;
  readonly seed: number;
  readonly era: string;
  readonly capital: number;
  readonly netPerHour: number;
  readonly metrics: SubstrateMetrics;

  grid: SubstrateGridService;
  sla: SubstrateSlaService;
  agents: SubstrateAgentService;
  market: SubstrateMarketService;
  risk: SubstrateRiskService;
  data: SubstrateDataService;
  tap: SubstrateTapService;
  exploit: SubstrateExploitService;
  osint: SubstrateOsintService;
  audit: SubstrateAuditService;
  net: SubstrateNetService;
  comms: SubstrateCommsService;
  repo: SubstrateRepoService;
  db: SubstrateDbService;
  events: SubstrateEventService;
  hud: SubstrateHudService;
  log: SubstrateLogService;

  sleep(ms: number): Promise<void>;
}

declare const ctx: SubstrateContext;
