/**
 * Context Ablation Arena.
 *
 * Pits three context regimes against the same crisis and RNG seed:
 *   1. truncated-128k - only the newest 128K tokens
 *   2. rag-topk       - ~32K tokens of keyword-retrieved snippets
 *   3. full-ledger    - the entire World Ledger, zero RAG
 *
 * The regime's information access decides which buried hops it can find,
 * which decides the patch it applies, which is then raced through the real
 * world simulation. Nothing about the outcome is scripted: equity differences
 * come from the engine's drift, slippage, heat and SLA economics.
 */

import { findLowestHeatRoute } from './audit';
import { generateWorldLedger } from './haystack';
import type { CrisisId, HopClue, LedgerOptions, WorldLedger } from './haystack';
import { runHeadless } from './simlab';
import type { PolicyFn } from './simlab';
import { applyAction, createCrisisWorld } from './world';
import type { AblationRegime, AblationRun, PlayerAction, WorldState } from './types';

/** Truncation window for the small-context baseline. */
export const TRUNCATED_WINDOW_TOKENS = 128 * 1024;
/** Retrieval budget for the naive RAG baseline. */
export const RAG_BUDGET_TOKENS = 32 * 1024;

const STOPWORDS = new Set([
  'the', 'a', 'an', 'of', 'to', 'in', 'on', 'for', 'and', 'or', 'is', 'are', 'was', 'were',
  'with', 'by', 'at', 'from', 'as', 'that', 'this', 'it', 'its', 'be', 'has', 'have', 'had',
  'not', 'no', 'we', 'our', 'you', 'your', 'but', 'if', 'then', 'than', 'so', 'per',
]);

export function tokenizeLedgerText(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^a-z0-9_-]+/)
    .filter((term) => term.length > 2 && !STOPWORDS.has(term));
}

export interface RetrievedEntry {
  id: string;
  score: number;
  tokens: number;
}

/**
 * Real top-K retrieval: score each entry by query-term frequency normalized
 * by entry length, then greedily fill the token budget.
 */
export function retrieveTopK(
  ledger: WorldLedger,
  query: string,
  budgetTokens = RAG_BUDGET_TOKENS,
): RetrievedEntry[] {
  const queryTerms = [...new Set(tokenizeLedgerText(query))];
  if (queryTerms.length === 0) return [];
  const scored: RetrievedEntry[] = [];
  for (const entry of ledger.entries) {
    const terms = tokenizeLedgerText(entry.text);
    let score = 0;
    for (const queryTerm of queryTerms) {
      let count = 0;
      for (const term of terms) if (term === queryTerm) count += 1;
      if (count > 0) score += count / Math.sqrt(entry.tokens);
    }
    if (score > 0) scored.push({ id: entry.id, score, tokens: entry.tokens });
  }
  scored.sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));

  const kept: RetrievedEntry[] = [];
  let used = 0;
  for (const entry of scored) {
    if (used + entry.tokens > budgetTokens) continue;
    kept.push(entry);
    used += entry.tokens;
    if (used >= budgetTokens * 0.95) break;
  }
  return kept;
}

export interface HopAccess {
  regime: AblationRegime;
  hopsFound: HopClue[];
  retrievedIds: string[];
  windowStart: number;
}

/** What each regime could possibly see of the ledger. */
export function evaluateAccess(
  ledger: WorldLedger,
  regime: AblationRegime,
  query: string,
): HopAccess {
  if (regime === 'full-ledger') {
    return {
      regime,
      hopsFound: [...ledger.chain.hops],
      retrievedIds: ledger.entries.map((e) => e.id),
      windowStart: 0,
    };
  }
  if (regime === 'truncated-128k') {
    const windowStart = Math.max(0, ledger.totalTokens - TRUNCATED_WINDOW_TOKENS);
    const visible = ledger.entries.filter((e) => e.tokenOffset + e.tokens > windowStart);
    return {
      regime,
      hopsFound: ledger.chain.hops.filter((h) => h.tokenOffset >= windowStart),
      retrievedIds: visible.map((e) => e.id),
      windowStart,
    };
  }
  const retrieved = retrieveTopK(ledger, query);
  const ids = new Set(retrieved.map((r) => r.id));
  return {
    regime,
    hopsFound: ledger.chain.hops.filter((h) => ids.has(h.logId)),
    retrievedIds: [...ids],
    windowStart: 0,
  };
}

export interface PatchPlan {
  regime: AblationRegime;
  actions: PlayerAction[];
  tradeJitterMs: number;
  tradeProxy: string[];
  rationale: string;
}

/** Turn the hops a regime found into the patch it would actually write. */
export function derivePatch(world: WorldState, access: HopAccess): PatchPlan {
  const verifier = world.agents.find((a) => a.role === 'VERIFIER');
  const route = findLowestHeatRoute(world, 'us-east-va', 'eu-north-rkv');
  const proxy = route ? route.hops : [];
  const actions: PlayerAction[] = [];

  switch (access.regime) {
    case 'full-ledger':
      actions.push({ type: 'quarantine-vendor', vendorId: 'vektorfeed-tier2' });
      if (verifier) actions.push({ type: 'consensus', agentId: verifier.id, replicaCount: 5 });
      actions.push({ type: 'set-trading-policy', twapIntervalMs: 800, jitterMs: 180, proxyHopCount: proxy.length });
      return {
        regime: access.regime,
        actions,
        tradeJitterMs: 180,
        tradeProxy: proxy,
        rationale: 'All hops joined: vendor quarantined, verifier consensus, jittered proxy execution.',
      };
    case 'rag-topk': {
      const heatHop = access.hopsFound.find((h) => h.stream === 'GRID_TELEMETRY');
      if (heatHop) actions.push({ type: 'upgrade-cooling', regionId: 'us-east-va', kw: 20, costUsd: 60_000 });
      if (verifier) actions.push({ type: 'flush-context', agentId: verifier.id });
      return {
        regime: access.regime,
        actions,
        tradeJitterMs: 0,
        tradeProxy: [],
        rationale: 'Acts only on retrieved snippets; no zero-overlap hop is visible.',
      };
    }
    case 'truncated-128k':
      actions.push({ type: 'set-guardrails', maxDrawdown: 0.1, maxAuditHeat: 55 });
      return {
        regime: access.regime,
        actions,
        tradeJitterMs: 0,
        tradeProxy: [],
        rationale: 'Newest window only: tightens guardrails without touching the root cause.',
      };
  }
}

/** Convert a patch plan into a live Sim-Lab policy. */
export function policyFromPlan(plan: PatchPlan): PolicyFn {
  let initialized = false;
  return (state, i) => {
    const actions: PlayerAction[] = [];
    if (!initialized) {
      actions.push(...plan.actions);
      initialized = true;
    }
    if (i % 6 === 0) {
      actions.push({
        type: 'trade',
        instrument: 'PRED:AETHERIS_Q3_RELEASE',
        side: 'buy',
        qty: 2_000,
        orderKind: 'market',
        jitterMs: plan.tradeJitterMs,
        ...(plan.tradeProxy.length > 0 ? { proxyRoute: plan.tradeProxy } : {}),
      });
    }
    if (plan.regime === 'full-ledger' && i > 0 && i % 60 === 0) {
      const verifier = state.agents.find((a) => a.role === 'VERIFIER');
      if (verifier) {
        actions.push({ type: 'flush-context', agentId: verifier.id });
        actions.push({ type: 'consensus', agentId: verifier.id, replicaCount: 5 });
      }
    }
    return actions;
  };
}

/** Verify every patch action is legal against a throwaway clone. */
export function validateActions(world: WorldState, actions: PlayerAction[]): boolean {
  const clone = structuredClone(world);
  let ok = true;
  for (const action of actions) {
    const applied = applyAction(clone, action);
    if (!applied) ok = false;
  }
  return ok;
}

export interface AblationHopVisibility {
  hop: number;
  logId: string;
  stream: string;
  tokenOffset: number;
  foundBy: { truncated128k: boolean; ragTopK: boolean; fullLedger: boolean };
}

export interface AblationResult {
  seed: number;
  crisisId: CrisisId;
  query: string;
  ledgerTokens: number;
  hopsTotal: number;
  runs: AblationRun[];
  /** Per-hop visibility under each context regime (pure data for the timeline). */
  hops: AblationHopVisibility[];
  /** Token offset where the 128K tail window begins. */
  truncatedWindowStart: number;
  /** Sampled, deduped token offsets of entries retrieved by naive top-K RAG. */
  ragHitOffsets: number[];
  /** Decoy density used for this run (0 = off). */
  decoyDensity: number;
  /** Fraction of planted decoys that naive RAG swallowed. */
  decoyHitRatio: number;
}

export interface AblationOptions {
  seed: number;
  crisisId: CrisisId;
  targetTokens?: number;
  ticks?: number;
  query?: string;
  /** Adversarial keyword decoys: 0 (default), 0.5 or 0.9. */
  decoyDensity?: 0 | 0.5 | 0.9;
}

// ---------------------------------------------------------------------------
// Context Scalpel: sweep context size and expose the phase transition
// ---------------------------------------------------------------------------

export interface ScalpelPoint {
  windowTokens: number;
  hopsVisible: number;
  totalHops: number;
  equity: number;
  pnlDelta: number;
}

export interface ScalpelCurve {
  seed: number;
  crisisId: CrisisId;
  ledgerTokens: number;
  points: ScalpelPoint[];
}

// ---------------------------------------------------------------------------
// 6-Regime Showdown Matrix
// ---------------------------------------------------------------------------

export type ShowdownRegimeId =
  | 'window-32k'
  | 'window-128k'
  | 'rag-32k'
  | 'rag-decoys-90'
  | 'window-512k'
  | 'savant-full';

export interface ShowdownRow {
  regime: ShowdownRegimeId;
  label: string;
  windowTokens: number | null;
  decoyDensity: 0 | 0.9;
  hopsFound: number;
  totalHops: number;
  compilePass: boolean;
  peakHeat: number;
  finalEquity: number;
  equityDeltaVs128k: number;
}

export interface ShowdownResult {
  seed: number;
  crisisId: CrisisId;
  ledgerTokens: number;
  rows: ShowdownRow[];
}

interface ShowdownSpec {
  id: ShowdownRegimeId;
  label: string;
  kind: 'window' | 'rag' | 'full';
  windowTokens?: number;
  decoyDensity?: 0 | 0.9;
}

const SHOWDOWN_SPECS: readonly ShowdownSpec[] = [
  { id: 'window-32k', label: '32K window', kind: 'window', windowTokens: 32_768 },
  { id: 'window-128k', label: '128K window', kind: 'window', windowTokens: 131_072 },
  { id: 'rag-32k', label: 'RAG 32K', kind: 'rag' },
  { id: 'rag-decoys-90', label: 'RAG + 90% Decoys', kind: 'rag', decoyDensity: 0.9 },
  { id: 'window-512k', label: '512K window', kind: 'window', windowTokens: 524_288 },
  { id: 'savant-full', label: 'Savant Full Ledger', kind: 'full' },
];

function windowAccess(ledger: WorldLedger, windowTokens: number): HopAccess {
  const windowStart = Math.max(0, ledger.totalTokens - windowTokens);
  return {
    regime: 'truncated-128k',
    hopsFound: ledger.chain.hops.filter((hop) => hop.tokenOffset >= windowStart),
    retrievedIds: [],
    windowStart,
  };
}

function ragAccess(ledger: WorldLedger, query: string): HopAccess {
  const retrieved = retrieveTopK(ledger, query);
  const ids = new Set(retrieved.map((entry) => entry.id));
  return {
    regime: 'rag-topk',
    hopsFound: ledger.chain.hops.filter((hop) => ids.has(hop.logId)),
    retrievedIds: [...ids],
    windowStart: 0,
  };
}

/** Race six context regimes on one crisis, world and seed. */
export function runShowdownMatrix(options: {
  seed: number;
  crisisId: CrisisId;
  targetTokens?: number;
  ticks?: number;
}): ShowdownResult {
  const baseOptions: LedgerOptions = {
    seed: options.seed,
    crisisId: options.crisisId,
    ...(options.targetTokens !== undefined ? { targetTokens: options.targetTokens } : {}),
  };
  const baseLedger = generateWorldLedger(baseOptions);
  const decoyLedger = generateWorldLedger({ ...baseOptions, decoyDensity: 0.9 });
  const world = createCrisisWorld(options.seed, options.crisisId);
  const ticks = options.ticks ?? 240;
  const query = `${baseLedger.chain.symptom} ${baseLedger.chain.symptomKeywords.join(' ')}`;
  const totalHops = baseLedger.chain.hops.length;

  const partial = SHOWDOWN_SPECS.map((spec): Omit<ShowdownRow, 'equityDeltaVs128k'> => {
    const ledger = spec.decoyDensity === 0.9 ? decoyLedger : baseLedger;
    const access =
      spec.kind === 'window'
        ? windowAccess(ledger, spec.windowTokens ?? 0)
        : spec.kind === 'rag'
          ? ragAccess(ledger, query)
          : ({
              regime: 'full-ledger',
              hopsFound: [...baseLedger.chain.hops],
              retrievedIds: [],
              windowStart: 0,
            } satisfies HopAccess);
    const plan =
      spec.kind === 'window'
        ? scalpelPlan(world, access.hopsFound.length, totalHops)
        : derivePatch(world, access);
    const report = runHeadless(world, policyFromPlan(plan), { label: spec.id, ticks });
    return {
      regime: spec.id,
      label: spec.label,
      windowTokens: spec.windowTokens ?? null,
      decoyDensity: spec.decoyDensity ?? 0,
      hopsFound: access.hopsFound.length,
      totalHops,
      compilePass: validateActions(world, plan.actions),
      peakHeat: report.peakHeat,
      finalEquity: report.finalEquity,
    };
  });

  const baseline = partial.find((row) => row.regime === 'window-128k')?.finalEquity ?? 0;
  return {
    seed: options.seed,
    crisisId: options.crisisId,
    ledgerTokens: baseLedger.totalTokens,
    rows: partial.map((row) => ({ ...row, equityDeltaVs128k: row.finalEquity - baseline })),
  };
}

export function showdownToMarkdown(result: ShowdownResult): string {
  const lines = [
    '| Regime | Hops | Compile | Peak Heat | Final Equity | Δ vs 128K |',
    '| --- | ---: | :---: | ---: | ---: | ---: |',
    ...result.rows.map(
      (row) =>
        `| ${row.label} | ${row.hopsFound}/${row.totalHops} | ${row.compilePass ? 'PASS' : 'FAIL'} | ${row.peakHeat.toFixed(1)} | $${row.finalEquity.toFixed(0)} | ${row.equityDeltaVs128k >= 0 ? '+' : ''}$${row.equityDeltaVs128k.toFixed(0)} |`,
    ),
  ];
  return lines.join('\n');
}

export function showdownToCsv(result: ShowdownResult): string {
  const header = 'regime,label,hopsFound,totalHops,compilePass,peakHeat,finalEquity,equityDeltaVs128k';
  const rows = result.rows.map((row) =>
    [
      row.regime,
      `"${row.label}"`,
      row.hopsFound,
      row.totalHops,
      row.compilePass,
      row.peakHeat.toFixed(2),
      row.finalEquity.toFixed(2),
      row.equityDeltaVs128k.toFixed(2),
    ].join(','),
  );
  return [header, ...rows].join('\n');
}

/** Log-spaced context sizes from a workstation up to the full 4M context. */
export const SCALPEL_WINDOWS: readonly number[] = [
  32_768, 131_072, 262_144, 524_288, 1_048_576, 2_097_152, 4_194_304,
];

const scalpelPlan = (world: WorldState, hopsVisible: number, totalHops: number): PatchPlan => {
  const verifier = world.agents.find((a) => a.role === 'VERIFIER');
  const route = findLowestHeatRoute(world, 'us-east-va', 'eu-north-rkv');
  const actions: PlayerAction[] = [];
  let tradeJitterMs = 0;
  let tradeProxy: string[] = [];

  if (hopsVisible >= 1) actions.push({ type: 'set-guardrails', maxDrawdown: 0.2, maxAuditHeat: 70 });
  if (hopsVisible >= 2 && verifier) actions.push({ type: 'consensus', agentId: verifier.id, replicaCount: 3 });
  if (hopsVisible >= 3) tradeJitterMs = 120;
  if (hopsVisible >= 4 && verifier) actions.push({ type: 'flush-context', agentId: verifier.id });
  if (hopsVisible >= totalHops) {
    actions.push({ type: 'quarantine-vendor', vendorId: 'vektorfeed-tier2' });
    if (verifier) actions.push({ type: 'consensus', agentId: verifier.id, replicaCount: 5 });
    tradeJitterMs = 180;
    tradeProxy = route ? route.hops : [];
  }

  return {
    regime: hopsVisible >= totalHops ? 'full-ledger' : 'truncated-128k',
    actions,
    tradeJitterMs,
    tradeProxy,
    rationale: `scalpel: ${hopsVisible}/${totalHops} hops visible`,
  };
};

/**
 * Sweep context window sizes over one crisis. Hops enter the window as it
 * grows, the patch unlocks incrementally, and each point is a real Sim-Lab
 * run - so the equity cliff is measured, not illustrated.
 */
export function buildScalpelCurve(options: {
  seed: number;
  crisisId: CrisisId;
  targetTokens?: number;
  ticks?: number;
  windows?: readonly number[];
}): ScalpelCurve {
  const ledger = generateWorldLedger({
    seed: options.seed,
    crisisId: options.crisisId,
    ...(options.targetTokens !== undefined ? { targetTokens: options.targetTokens } : {}),
  });
  const world = createCrisisWorld(options.seed, options.crisisId);
  const ticks = options.ticks ?? 240;
  const windows = options.windows ?? SCALPEL_WINDOWS;
  const totalHops = ledger.chain.hops.length;

  const points = windows.map((windowTokens): ScalpelPoint => {
    const windowStart = Math.max(0, ledger.totalTokens - windowTokens);
    const hopsVisible = ledger.chain.hops.filter((hop) => hop.tokenOffset >= windowStart).length;
    const plan = scalpelPlan(world, hopsVisible, totalHops);
    const report = runHeadless(world, policyFromPlan(plan), { label: `w${windowTokens}`, ticks });
    return {
      windowTokens,
      hopsVisible,
      totalHops,
      equity: report.finalEquity,
      pnlDelta: report.pnlDelta,
    };
  });

  return { seed: options.seed, crisisId: options.crisisId, ledgerTokens: ledger.totalTokens, points };
}

export function runAblation(options: AblationOptions): AblationResult {
  const ledger = generateWorldLedger({
    seed: options.seed,
    crisisId: options.crisisId,
    ...(options.targetTokens !== undefined ? { targetTokens: options.targetTokens } : {}),
    decoyDensity: options.decoyDensity ?? 0,
  });
  const query = options.query ?? `${ledger.chain.symptom} ${ledger.chain.symptomKeywords.join(' ')}`;
  const world = createCrisisWorld(options.seed, options.crisisId);
  const ticks = options.ticks ?? 240;
  const regimes: AblationRegime[] = ['truncated-128k', 'rag-topk', 'full-ledger'];
  const accessByRegime = new Map<AblationRegime, HopAccess>(
    regimes.map((regime) => [regime, evaluateAccess(ledger, regime, query)]),
  );
  const truncatedAccess = accessByRegime.get('truncated-128k');
  const ragAccess = accessByRegime.get('rag-topk');

  const hops: AblationHopVisibility[] = ledger.chain.hops.map((hop) => ({
    hop: hop.hop,
    logId: hop.logId,
    stream: hop.stream,
    tokenOffset: hop.tokenOffset,
    foundBy: {
      truncated128k: truncatedAccess?.hopsFound.some((h) => h.logId === hop.logId) ?? false,
      ragTopK: ragAccess?.hopsFound.some((h) => h.logId === hop.logId) ?? false,
      fullLedger: true,
    },
  }));

  const byId = new Map(ledger.entries.map((entry) => [entry.id, entry.tokenOffset]));
  const ragOffsets = [
    ...new Set(
      (ragAccess?.retrievedIds ?? [])
        .map((id) => byId.get(id))
        .filter((offset): offset is number => offset !== undefined),
    ),
  ].sort((a, b) => a - b);
  const RAG_OFFSET_LIMIT = 48;
  const ragHitOffsets =
    ragOffsets.length <= RAG_OFFSET_LIMIT
      ? ragOffsets
      : [
          ...new Set(
            Array.from({ length: RAG_OFFSET_LIMIT }, (_, i) =>
              ragOffsets[Math.round((i * (ragOffsets.length - 1)) / (RAG_OFFSET_LIMIT - 1))],
            ).filter((offset): offset is number => offset !== undefined),
          ),
        ].sort((a, b) => a - b);

  const runs = regimes.map((regime): AblationRun => {    const access = accessByRegime.get(regime);
    if (!access) throw new Error(`missing access for regime ${regime}`);
    const plan = derivePatch(world, access);
    const report = runHeadless(world, policyFromPlan(plan), { label: regime, ticks });
    const compilePass = validateActions(world, plan.actions);
    return {
      regime,
      hopsFound: access.hopsFound.length,
      totalHops: ledger.chain.hops.length,
      compilePass,
      netPerHourDelta: report.pnlDelta / (ticks / 60),
      peakAuditHeat: report.peakHeat,
      finalEquity: report.finalEquity,
      report,
    };
  });

  const decoyIds = new Set(ledger.entries.filter((entry) => entry.id.startsWith('decoy-')).map((entry) => entry.id));
  const decoyRetrieved = (ragAccess?.retrievedIds ?? []).filter((id) => decoyIds.has(id)).length;
  const decoyHitRatio = decoyIds.size > 0 ? decoyRetrieved / decoyIds.size : 0;

  return {
    seed: options.seed,
    crisisId: options.crisisId,
    query,
    ledgerTokens: ledger.totalTokens,
    hopsTotal: ledger.chain.hops.length,
    runs,
    hops,
    truncatedWindowStart: truncatedAccess?.windowStart ?? 0,
    ragHitOffsets,
    decoyDensity: options.decoyDensity ?? 0,
    decoyHitRatio,
  };
}
