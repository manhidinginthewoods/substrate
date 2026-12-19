/**
 * Adversarial L2 order books, short-lived alpha, and risk primitives.
 *
 * Books are real price-level ladders that get walked on fills. Alpha is a
 * decaying edge that shrinks both with time and with the notional you trade
 * against it. Kestrel's front-running is read from rival intel and widens
 * your realized slippage when your cadence is predictable.
 */

import { rngFor } from './prng';
import { pushEvent } from './log';
import type {
  FillReport,
  InstrumentMeta,
  OrderBook,
  PlayerAction,
  Position,
  PriceLevel,
  TradeSide,
  WorldState,
} from './types';

export interface TradeOrder {
  instrument: string;
  side: TradeSide;
  qty: number;
  orderKind: 'market' | 'limit';
  limitPrice?: number;
  /** Randomized execution delay in ms; defeats cadence profiling. */
  jitterMs?: number;
  /** Relay chain used for execution; hides flow from the HFT feed. */
  proxyRoute?: string[];
}

export const INSTRUMENT_CATALOG: readonly InstrumentMeta[] = [
  {
    id: 'PRED:AETHERIS_Q3_RELEASE',
    kind: 'prediction',
    name: 'Aetheris Q3 Release before Sep',
    basePrice: 0.62,
    volatility: 0.04,
    underpinning: 'Aetheris frontier model release cadence',
    fairValue: 0.62,
  },
  {
    id: 'PRED:EU_FLOP_CAP',
    kind: 'prediction',
    name: 'EU FLOP cap tightens in 2026',
    basePrice: 0.41,
    volatility: 0.035,
    underpinning: 'Sovereign Grid Authority policy risk',
    fairValue: 0.41,
  },
  {
    id: 'PRED:2NM_YIELD_MISS',
    kind: 'prediction',
    name: '2nm yield misses target',
    basePrice: 0.28,
    volatility: 0.045,
    underpinning: 'Fabrication yield rumors',
    fairValue: 0.28,
  },
  {
    id: 'PRED:GRID_RATION_VA',
    kind: 'prediction',
    name: 'Virginia grid rationing',
    basePrice: 0.33,
    volatility: 0.05,
    underpinning: 'Data-center load vs. utility headroom',
    fairValue: 0.33,
  },
  {
    id: 'FUT:VA_MWH',
    kind: 'futures',
    name: 'Virginia power · $/MWh',
    basePrice: 48,
    volatility: 0.6,
    underpinning: 'Spot tariff in us-east-va',
    fairValue: 48,
  },
  {
    id: 'FUT:H200_SPOT',
    kind: 'futures',
    name: 'H200 blade spot',
    basePrice: 2_400_000,
    volatility: 18_000,
    underpinning: 'Secondary compute market clearing price',
    fairValue: 2_400_000,
  },
  {
    id: 'EQ:AETH',
    kind: 'equity',
    name: 'Aetheris Labs',
    basePrice: 341,
    volatility: 3.2,
    underpinning: 'Frontier lab margins',
    fairValue: 341,
  },
  {
    id: 'EQ:KSTL',
    kind: 'equity',
    name: 'Kestrel Quantitative',
    basePrice: 212,
    volatility: 2.8,
    underpinning: 'HFT desk performance',
    fairValue: 212,
  },
  {
    id: 'EQ:VRTX',
    kind: 'equity',
    name: 'Vertex Fabrication',
    basePrice: 128,
    volatility: 1.9,
    underpinning: 'Accelerator supply',
    fairValue: 128,
  },
  {
    id: 'EQ:HELI',
    kind: 'equity',
    name: 'Helios Energy',
    basePrice: 88,
    volatility: 1.4,
    underpinning: 'Merchant power fleet',
    fairValue: 88,
  },
];

export function instrumentTickSize(meta: InstrumentMeta): number {
  switch (meta.kind) {
    case 'prediction':
      return 0.01;
    case 'futures':
      return meta.basePrice > 100_000 ? 100 : 0.5;
    case 'equity':
      return 0.25;
  }
}

function roundTo(value: number, tick: number): number {
  return Math.round(value / tick) * tick;
}

function buildSide(
  mid: number,
  tickSize: number,
  levels: number,
  baseSize: number,
  rng: ReturnType<typeof rngFor>,
  isBid: boolean,
): PriceLevel[] {
  const out: PriceLevel[] = [];
  for (let i = 1; i <= levels; i += 1) {
    const offset = tickSize * i * (1 + rng.int(2));
    const price = roundTo(mid + (isBid ? -offset : offset), tickSize);
    const size = baseSize * (0.6 + rng.next() * 1.4) * (1 + i * 0.15);
    out.push({ price: Math.max(tickSize, price), size: Math.round(size * 100) / 100 });
  }
  return out;
}

export function createBooks(state: WorldState): void {
  for (const meta of INSTRUMENT_CATALOG) {
    state.instruments[meta.id] = { ...meta };
    const rng = rngFor(state.seed, 0, `book:${meta.id}`);
    const tickSize = instrumentTickSize(meta);
    const mid = meta.basePrice;
    const baseSize = Math.max(1, Math.round(20_000 / Math.max(1, mid)));
    const book: OrderBook = {
      instrument: meta.id,
      bids: buildSide(mid, tickSize, 12, baseSize, rng, true),
      asks: buildSide(mid, tickSize, 12, baseSize, rng, false),
      lastPrice: mid,
      midPrice: mid,
      spreadBps: 0,
      alpha: 0,
      alphaAgeTicks: 0,
      tradedNotional: 0,
      bookDepthNotional: 0,
      tickSize,
    };
    refreshBookDerived(book);
    state.books[meta.id] = book;
  }
}

function refreshBookDerived(book: OrderBook): void {
  const bestBid = book.bids[0]?.price ?? book.midPrice;
  const bestAsk = book.asks[0]?.price ?? book.midPrice;
  book.midPrice = (bestBid + bestAsk) / 2;
  book.spreadBps = book.midPrice > 0 ? ((bestAsk - bestBid) / book.midPrice) * 10_000 : 0;
  let depth = 0;
  for (const level of book.bids) depth += level.price * level.size;
  for (const level of book.asks) depth += level.price * level.size;
  book.bookDepthNotional = depth;
}

/** Advance fair values and rebuild ladders. Called once per world tick. */
export function stepMarkets(state: WorldState, volatilityMultiplier = 1): void {
  for (const meta of Object.values(state.instruments)) {
    const book = state.books[meta.id];
    if (!book) continue;
    const rng = rngFor(state.seed, state.tick, `mkt:${meta.id}`);
    meta.fairValue = Math.max(
      meta.basePrice * 0.05,
      meta.fairValue * (1 + rng.gauss(0, meta.volatility * 0.01 * volatilityMultiplier)),
    );
    const pull = (meta.fairValue - book.midPrice) * 0.02;
    const noise = rng.gauss(0, meta.volatility * 0.3 * volatilityMultiplier);
    const mid = Math.max(book.tickSize, book.midPrice + pull + noise);
    const baseSize = Math.max(1, Math.round(20_000 / Math.max(1, mid)));
    book.bids = buildSide(mid, book.tickSize, 12, baseSize, rng, true);
    book.asks = buildSide(mid, book.tickSize, 12, baseSize, rng, false);
    book.alpha *= Math.exp(-0.008);
    book.alphaAgeTicks += 1;
    book.lastPrice = mid;
    refreshBookDerived(book);
  }
}

/** Fresh precursor signal: a short-lived edge appears before public repricing. */
export function seedAlpha(state: WorldState, instrument: string, alpha: number): void {
  const book = state.books[instrument];
  if (!book) return;
  book.alpha = Math.max(book.alpha, alpha);
  book.alphaAgeTicks = 0;
}

/** Decay alpha with traded notional: heavy trading burns your own edge. */
export function decayAlpha(book: OrderBook, notional: number): void {
  const depth = Math.max(1, book.bookDepthNotional);
  book.alpha *= Math.exp((-0.15 * notional) / depth);
}

function kestrelFrontRunBps(state: WorldState): number {
  const kestrel = state.rivals.kestrel;
  if (!kestrel || !kestrel.revealed) return 0;
  return Math.max(0, kestrel.intel.frontRunBps ?? 0);
}

/**
 * Execute a trade against the live ladder. Returns a full fill report.
 * Buys require capital; sells are capped at the held position.
 */
export function executeTrade(state: WorldState, order: TradeOrder): FillReport | null {
  const book = state.books[order.instrument];
  if (!book) return null;
  if (order.qty <= 0) return null;
  const position: Position | undefined = state.player.positions[order.instrument];
  let qty = order.qty;
  if (order.side === 'buy') {
    const mid = book.midPrice;
    const maxAffordable = mid > 0 ? state.player.capital / mid : 0;
    qty = Math.min(qty, maxAffordable);
  } else {
    qty = Math.min(qty, position?.qty ?? 0);
  }
  if (qty <= 0) return null;

  const levels = order.side === 'buy' ? book.asks : book.bids;
  // Kestrel can only front-run what it can predict: jitter and proxy hops
  // both cut its effective edge.
  const jitterFactor = 1 / (1 + Math.max(0, order.jitterMs ?? 0) / 200);
  const proxyFactor = order.proxyRoute && order.proxyRoute.length > 0 ? 0.35 : 1;
  const frontRun = (kestrelFrontRunBps(state) * jitterFactor * proxyFactor) / 10_000;
  let remaining = qty;
  let filled = 0;
  let notional = 0;
  let levelsConsumed = 0;

  for (const level of levels) {
    if (remaining <= 1e-9) break;
    if (order.orderKind === 'limit' && order.limitPrice !== undefined) {
      if (order.side === 'buy' && level.price > order.limitPrice) break;
      if (order.side === 'sell' && level.price < order.limitPrice) break;
    }
    const take = Math.min(remaining, level.size);
    if (take <= 0) continue;
    const px = level.price * (1 + (order.side === 'buy' ? frontRun : -frontRun));
    notional += take * px;
    filled += take;
    remaining -= take;
    level.size -= take;
    if (level.size <= 1e-9) levelsConsumed += 1;
  }

  if (filled <= 0) return null;
  // Remove exhausted levels.
  if (order.side === 'buy') book.asks = book.asks.filter((l) => l.size > 1e-9);
  else book.bids = book.bids.filter((l) => l.size > 1e-9);

  const avgPrice = notional / filled;
  const sign = order.side === 'buy' ? 1 : -1;
  const slippageBps = book.midPrice > 0 ? sign * ((avgPrice - book.midPrice) / book.midPrice) * 10_000 : 0;

  if (order.side === 'buy') {
    state.player.capital -= notional;
    const existing = state.player.positions[order.instrument];
    if (existing) {
      const newQty = existing.qty + filled;
      existing.avgPrice = (existing.avgPrice * existing.qty + notional) / newQty;
      existing.qty = newQty;
    } else {
      state.player.positions[order.instrument] = { qty: filled, avgPrice: avgPrice };
    }
  } else {
    state.player.capital += notional;
    if (position) {
      state.player.realizedPnl += (avgPrice - position.avgPrice) * filled;
      position.qty -= filled;
      if (position.qty <= 1e-9) delete state.player.positions[order.instrument];
    }
  }

  book.tradedNotional += notional;
  book.lastPrice = avgPrice;
  decayAlpha(book, notional);
  refreshBookDerived(book);
  state.player.tradeTicks.push(state.tick);
  if (state.player.tradeTicks.length > 64) state.player.tradeTicks.shift();
  state.player.recentSlippageBps ??= [];
  state.player.recentSlippageBps.push(slippageBps);
  if (state.player.recentSlippageBps.length > 32) state.player.recentSlippageBps.shift();

  pushEvent(
    state,
    'L2_TAPE',
    'info',
    `${order.side.toUpperCase()} ${filled.toFixed(2)} ${order.instrument} @ ${avgPrice.toFixed(4)} slip ${slippageBps.toFixed(1)}bps`,
    [order.instrument],
  );

  return {
    instrument: order.instrument,
    side: order.side,
    requestedQty: order.qty,
    filledQty: filled,
    avgPrice,
    slippageBps,
    notional,
    levelsConsumed,
    tick: state.tick,
  };
}

// ---------------------------------------------------------------------------
// Risk primitives
// ---------------------------------------------------------------------------

/** Fractional Kelly stake as a fraction of bankroll. */
export function fractionalKelly(
  winProb: number,
  netOdds: number,
  fraction = 0.25,
  maxFraction = 0.2,
): number {
  const p = Math.min(0.9999, Math.max(0.0001, winProb));
  const q = 1 - p;
  const b = Math.max(0.01, netOdds);
  const full = (p * (b + 1) - 1) / b;
  return Math.max(0, Math.min(maxFraction, full * fraction));
}

export function drawdownGuard(
  peakEquity: number,
  equity: number,
  maxDrawdown: number,
): { blocked: boolean; drawdown: number } {
  const drawdown = peakEquity > 0 ? Math.max(0, (peakEquity - equity) / peakEquity) : 0;
  return { blocked: drawdown > maxDrawdown, drawdown };
}

/** Parametric VaR (z · σ · notional · √horizon). */
export function varEstimate(
  notional: number,
  sigma: number,
  confidence = 0.95,
  horizonTicks = 60,
): number {
  const z = confidence >= 0.99 ? 2.326 : confidence >= 0.95 ? 1.645 : 1.282;
  return z * Math.abs(sigma) * Math.abs(notional) * Math.sqrt(horizonTicks / 60);
}

export function markToMarket(state: WorldState): number {
  let equity = state.player.capital;
  for (const [instrument, position] of Object.entries(state.player.positions)) {
    const book = state.books[instrument];
    const price = book ? book.midPrice : position.avgPrice;
    equity += position.qty * price;
  }
  return equity;
}
