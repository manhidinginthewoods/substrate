/**
 * Virtual /scripts filesystem.
 *
 * Every path in the VFS is absolute and lives under /scripts. Relative
 * inputs are prefixed, duplicate slashes and '.' segments are collapsed,
 * and any path containing '..' is rejected outright - the sandbox must not
 * be able to escape its namespace through the file API.
 */

export interface VfsFile {
  path: string;
  content: string;
  updatedTick: number;
}

export interface Vfs {
  read(path: string): string | null;
  write(path: string, content: string, tick?: number): void;
  delete(path: string): boolean;
  list(prefix?: string): string[];
  snapshot(): Record<string, string>;
  load(files: Record<string, string>, tick?: number): void;
}

const ROOT = '/scripts';

/** Normalize any input path to an absolute path under /scripts. */
function normalizePath(input: string): string {
  if (typeof input !== 'string' || input.trim() === '') {
    throw new Error('vfs: path must be a non-empty string');
  }
  const raw = input.trim().replace(/\\/g, '/');
  // Refuse traversal before doing anything else. '..' is rejected wherever
  // it appears: no legitimate path in this namespace needs it.
  if (raw.includes('..')) {
    throw new Error(`vfs: path traversal is not allowed: ${input}`);
  }
  const segments = raw.split('/').filter((segment) => segment !== '' && segment !== '.');
  // Accept both '/scripts/x' and 'scripts/x' as already-rooted input.
  if (segments[0] === 'scripts') segments.shift();
  return segments.length === 0 ? ROOT : `${ROOT}/${segments.join('/')}`;
}

class ScriptVfs implements Vfs {
  private readonly files = new Map<string, VfsFile>();

  constructor(initial?: Record<string, string>, tick = 0) {
    if (initial) this.load(initial, tick);
  }

  read(path: string): string | null {
    const file = this.files.get(normalizePath(path));
    return file ? file.content : null;
  }

  write(path: string, content: string, tick = 0): void {
    const normalized = normalizePath(path);
    this.files.set(normalized, { path: normalized, content, updatedTick: tick });
  }

  delete(path: string): boolean {
    return this.files.delete(normalizePath(path));
  }

  list(prefix?: string): string[] {
    const root = prefix === undefined || prefix.trim() === '' ? ROOT : normalizePath(prefix);
    return [...this.files.keys()].filter((path) => path.startsWith(root)).sort();
  }

  snapshot(): Record<string, string> {
    const out: Record<string, string> = {};
    const entries = [...this.files.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    for (const [path, file] of entries) out[path] = file.content;
    return out;
  }

  load(files: Record<string, string>, tick = 0): void {
    for (const [path, content] of Object.entries(files)) this.write(path, content, tick);
  }
}

export function createVfs(initial?: Record<string, string>, tick = 0): Vfs {
  return new ScriptVfs(initial, tick);
}

// ---------------------------------------------------------------------------
// Preset script bundles
// ---------------------------------------------------------------------------

/**
 * Starter repo. These are deliberately naive baselines: each one is
 * plausible, compiles, and leaves an obvious opening for a rival or a crisis.
 */
export const STARTER_SCRIPTS: Record<string, string> = {
  '/scripts/trader.ts': `/**
 * TRADER - baseline TWAP slicer.
 *
 * Sends one fixed-size slice every 800ms with zero jitter. The cadence is
 * perfectly regular, which is exactly what a rival needs to front-run us:
 * this is the vulnerable baseline the Crisis build has to fix.
 */
const SLICE_INTERVAL_MS = 800;
const SLICE_QTY = 4;

ctx.events.on('tick', async () => {
  const instrument = ctx.market.instruments()[0];
  if (!instrument) return;

  const book = ctx.market.book(instrument.id);
  if (!book) return;

  const edge = ctx.market.alpha(instrument.id);
  const side = edge >= 0 ? 'buy' : 'sell';

  // Fixed 800ms clock, no jitter: the order flow is trivially fingerprintable.
  await ctx.sleep(SLICE_INTERVAL_MS);
  const fill = await ctx.market.trade(instrument.id, side, SLICE_QTY, {
    orderKind: 'market',
    jitterMs: 0,
  });

  if (fill) {
    ctx.log.info('TWAP slice filled', {
      instrument: fill.instrument,
      side: fill.side,
      qty: fill.filledQty,
      price: fill.avgPrice,
      tick: ctx.tick,
    });
  }
});
`,

  '/scripts/verifier.ts': `/**
 * VERIFIER - single-checkpoint calibration check.
 *
 * Once per tick we take one replication snapshot for the verifier agent and
 * compare the agent's self-report against the replicated mean at that
 * instant. One checkpoint is cheap, but it cannot tell drift from noise.
 */
ctx.hud.panel('verifier-calibration', {
  type: 'gauge',
  title: 'Verifier calibration',
  data: { value: 0, max: 1 },
});

ctx.events.on('tick', async () => {
  const verifier = ctx.agents.list().find((agent) => agent.role === 'VERIFIER');
  if (!verifier) return;

  // Single checkpoint: one round, no history, no trend.
  const consensus = await ctx.agents.consensus(verifier.id, 3);
  if (!consensus) return;

  const gap = verifier.selfConfidence - consensus.mean;
  if (gap > 0.15) {
    ctx.log.warn('calibration gap at checkpoint', {
      agent: verifier.id,
      gap,
      mean: consensus.mean,
      lowerBound: consensus.lowerBound,
      tick: ctx.tick,
    });
  }

  ctx.hud.update('verifier-calibration', {
    value: consensus.lowerBound,
    max: 1,
    unit: 'cal',
  });
});
`,

  '/scripts/grid.ts': `/**
 * GRID - workload balancer.
 *
 * Every COOLDOWN_TICKS we move the workload to the cheapest healthy region.
 * The last migration tick is stored in ctx.db so a briefly cheap region
 * cannot make the fleet flap between hubs.
 */
const COOLDOWN_TICKS = 30;
const COOLDOWN_KEY = 'grid.lastMigrationTick';

ctx.events.on('tick', async () => {
  const stored = await ctx.db.get(COOLDOWN_KEY);
  const last = typeof stored === 'number' ? stored : -COOLDOWN_TICKS;
  if (ctx.tick - last < COOLDOWN_TICKS) return;

  // Only consider regions we can actually see, and skip throttled chassis.
  const regions = ctx.grid.regions().filter((region) => region.revealed && !region.throttled);
  if (regions.length === 0) return;

  const cheapest = regions.reduce((best, region) =>
    region.powerPricePerMWh < best.powerPricePerMWh ? region : best,
  );

  const model = ctx.sla.models()[0];
  if (!model) return;

  const allocation = await ctx.sla.placeModel(model.id, { regionId: cheapest.id });
  if (!allocation) return;

  await ctx.db.set(COOLDOWN_KEY, ctx.tick);
  ctx.log.info('workload migrated to cheapest region', {
    region: cheapest.id,
    pricePerMWh: cheapest.powerPricePerMWh,
    allocation: allocation.id,
    tick: ctx.tick,
  });
});
`,

  '/scripts/risk.ts': `/**
 * RISK - naive fixed sizing.
 *
 * Always buys the same quantity of the first instrument. No edge estimate,
 * no volatility, no drawdown check - a baseline, not a risk system.
 */
const FIXED_QTY = 8;

ctx.events.on('tick', async () => {
  const instrument = ctx.market.instruments()[0];
  if (!instrument) return;

  const book = ctx.market.book(instrument.id);
  if (!book) return;

  // Same size every tick regardless of price, edge or exposure.
  const fill = await ctx.market.trade(instrument.id, 'buy', FIXED_QTY, {
    orderKind: 'market',
  });

  if (fill) {
    ctx.log.info('fixed-size buy filled', {
      instrument: fill.instrument,
      midPrice: book.midPrice,
      qty: fill.filledQty,
      price: fill.avgPrice,
      slippageBps: fill.slippageBps,
    });
  }
});
`,
};

/**
 * Crisis 1 repo. Same four paths as the starter set, but each script has been
 * "hardened" in a way that still leaves the specific flaw the crisis tests:
 * fixed cadence, self-reported calibration, price-only placement, and sizing
 * that computes the drawdown guard without obeying it.
 */
export const CRISIS_SCRIPTS: Record<string, string> = {
  '/scripts/trader.ts': `/**
 * TRADER - crisis build.
 *
 * Adds a spread filter and a limit price, but the slice clock is still a
 * fixed 800ms with zero jitter. Kestrel's regularity model eats this alive:
 * the cadence is the part that has not been fixed yet.
 */
const SLICE_INTERVAL_MS = 800;
const MAX_SPREAD_BPS = 25;
const SLICE_QTY = 6;

ctx.events.on('tick', async () => {
  const instrument = ctx.market.instruments()[0];
  if (!instrument) return;

  const book = ctx.market.book(instrument.id);
  if (!book) return;

  // Skip wide books, but keep the same clock and the same size.
  if (book.spreadBps > MAX_SPREAD_BPS) return;

  const side = ctx.market.alpha(instrument.id) >= 0 ? 'buy' : 'sell';

  // Still a fixed 800ms cadence with no jitter.
  await ctx.sleep(SLICE_INTERVAL_MS);
  const fill = await ctx.market.trade(instrument.id, side, SLICE_QTY, {
    orderKind: 'limit',
    limitPrice: book.midPrice,
    jitterMs: 0,
  });

  if (fill) {
    ctx.log.info('crisis slice filled', {
      instrument: fill.instrument,
      side: fill.side,
      qty: fill.filledQty,
      price: fill.avgPrice,
    });
  }
});
`,

  '/scripts/verifier.ts': `/**
 * VERIFIER - crisis build.
 *
 * Reads each verifier's own confidence report and only escalates when the
 * agent admits it is unsure. The self-report is treated as truth, so a
 * confidently wrong agent passes clean.
 */
ctx.hud.panel('verifier-confidence', {
  type: 'gauge',
  title: 'Verifier self-confidence',
  data: { value: 0, max: 1 },
});

ctx.events.on('tick', async () => {
  const verifiers = ctx.agents.list().filter((agent) => agent.role === 'VERIFIER');
  for (const verifier of verifiers) {
    // Flaw: selfConfidence is what the agent claims about itself, not truth.
    const confidence = verifier.selfConfidence;
    ctx.hud.update('verifier-confidence', { value: confidence, max: 1 });

    if (confidence < 0.7) {
      ctx.log.warn('verifier reports low confidence', {
        agent: verifier.id,
        confidence,
        tick: ctx.tick,
      });
    }
  }
});
`,

  '/scripts/grid.ts': `/**
 * GRID - crisis build.
 *
 * Keeps the db cooldown guard but ranks regions purely on power price.
 * Thermal derating is invisible here, so the fleet can pile onto a hot
 * chassis because it looks cheap on paper.
 */
const COOLDOWN_TICKS = 20;
const COOLDOWN_KEY = 'grid.lastMigrationTick';

ctx.events.on('tick', async () => {
  const stored = await ctx.db.get(COOLDOWN_KEY);
  const last = typeof stored === 'number' ? stored : -COOLDOWN_TICKS;
  if (ctx.tick - last < COOLDOWN_TICKS) return;

  const regions = ctx.grid.regions().filter((region) => region.revealed);
  if (regions.length === 0) return;

  // Flaw: price is the only ranking; thermal state is never consulted.
  const cheapest = regions.reduce((best, region) =>
    region.powerPricePerMWh < best.powerPricePerMWh ? region : best,
  );

  const model = ctx.sla.models()[0];
  if (!model) return;

  const allocation = await ctx.sla.placeModel(model.id, { regionId: cheapest.id });
  if (!allocation) return;

  await ctx.db.set(COOLDOWN_KEY, ctx.tick);
  ctx.log.info('migrated on price alone', {
    region: cheapest.id,
    pricePerMWh: cheapest.powerPricePerMWh,
    tempC: cheapest.tempC,
    allocation: allocation.id,
  });
});
`,

  '/scripts/risk.ts': `/**
 * RISK - crisis build.
 *
 * Sizes with fractional Kelly instead of a fixed lot, but consults the
 * drawdown guard only to print it. The guard never blocks a trade.
 */
const MAX_FRACTION = 0.25;

ctx.events.on('tick', async () => {
  const instrument = ctx.market.instruments()[0];
  if (!instrument) return;

  const book = ctx.market.book(instrument.id);
  if (!book || book.midPrice <= 0) return;

  const edge = ctx.market.alpha(instrument.id);
  const winProb = Math.min(0.95, Math.max(0.05, 0.5 + edge));
  const netOdds = Math.max(0.05, Math.abs(instrument.fairValue - book.midPrice) / book.midPrice);

  const fraction = ctx.risk.fractionalKelly(winProb, netOdds, 0.5, MAX_FRACTION);
  const equity = ctx.risk.markToMarket();
  const qty = Math.max(1, Math.floor((equity * fraction) / book.midPrice));

  const guard = ctx.risk.drawdownGuard(0.35);
  // Flaw: the guard's verdict is logged but never enforced.
  if (guard.blocked) {
    ctx.log.warn('drawdown guard says stop - trading anyway', { drawdown: guard.drawdown });
  }

  const side = edge >= 0 ? 'buy' : 'sell';
  const fill = await ctx.market.trade(instrument.id, side, qty, { orderKind: 'market' });
  if (fill) {
    ctx.log.info('kelly slice filled', {
      instrument: fill.instrument,
      qty: fill.filledQty,
      price: fill.avgPrice,
      fraction,
    });
  }
});
`,
};

export function vfsForPreset(preset: 'scratch' | 'crisis'): Vfs {
  return createVfs(preset === 'crisis' ? CRISIS_SCRIPTS : STARTER_SCRIPTS);
}
