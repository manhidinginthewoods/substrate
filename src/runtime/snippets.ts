/**
 * Starter script snippets for the Monaco deck.
 *
 * Each snippet is a complete, self-contained /scripts file that only uses
 * real `ctx.*` members from sdk.d.ts. They are intentionally short enough to
 * read in one screen and safe to run against a live world.
 */

export interface ScriptSnippet {
  id: string;
  name: string;
  path: string;
  description: string;
  source: string;
}

const diurnalPowerArbitrage = `/**
 * Diurnal Power Arbitrage
 * Watches regional spot tariffs and surfaces the cheapest hub to shift work to.
 */
ctx.events.on('tick', () => {
  if (ctx.tick % 30 !== 0) return;
  const regions = ctx.grid.regions();
  if (regions.length === 0) return;
  const cheapest = [...regions].sort((a, b) => a.powerPricePerMWh - b.powerPricePerMWh)[0];
  if (!cheapest) return;
  ctx.log.info(
    'cheapest hub: ' + cheapest.id +
    ' $' + cheapest.powerPricePerMWh.toFixed(1) + '/MWh' +
    ' at ' + ctx.grid.localHour(cheapest.id).toFixed(1) + 'h local',
  );
  ctx.hud.panel('diurnal-power', {
    type: 'table',
    title: 'DIURNAL POWER',
    data: regions.map((region) => [
      region.id,
      '$' + region.powerPricePerMWh.toFixed(0) + '/MWh · ' + region.tempC.toFixed(0) + 'C',
    ]),
  });
});
`;

const autoFlushDriftingVerifiers = `/**
 * Auto-Flush Drifting Verifiers
 * Consensus-checks verifiers and flushes context when self-confidence outruns consensus.
 */
ctx.events.on('tick', async () => {
  if (ctx.tick % 15 !== 0) return;
  for (const agent of ctx.agents.list()) {
    if (agent.role !== 'VERIFIER') continue;
    const report = await ctx.agents.consensus(agent.id, 3);
    if (!report) continue;
    const gap = agent.selfConfidence - report.lowerBound;
    if (gap > 0.08) {
      await ctx.agents.flushContext(agent.id);
      ctx.log.warn(
        'flushed ' + agent.id + ': self ' + agent.selfConfidence.toFixed(2) +
        ' vs consensus ' + report.lowerBound.toFixed(2),
      );
    }
  }
});
`;

const jitteredTwapTrader = `/**
 * Jittered TWAP Trader
 * Kelly-sized slices with randomized timing and proxy routing to defeat cadence profiling.
 */
ctx.events.on('tick', async () => {
  if (ctx.tick % 20 !== 0) return;
  const instrument = 'PRED:AETHERIS_Q3_RELEASE';
  const book = ctx.market.book(instrument);
  if (!book) return;
  const route = ctx.net.findLowestHeatRoute('us-east-va', 'eu-north-rkv');
  const kelly = ctx.risk.fractionalKelly(0.58, 1.2, 0.25, 0.08);
  const qty = Math.max(1, Math.min(12, Math.round((kelly * ctx.capital) / Math.max(0.01, book.midPrice))));
  const jitterMs = 90 + ((ctx.tick * 37) % 210);
  await ctx.market.trade(instrument, 'buy', qty, {
    orderKind: 'market',
    jitterMs,
    ...(route ? { proxyRoute: route.hops } : {}),
  });
  ctx.log.info('TWAP slice ' + qty + ' jitter ' + jitterMs + 'ms hops ' + (route ? route.hops.length : 0));
});
`;

const auditHeatGuardrail = `/**
 * Audit Heat Guardrail
 * Watches the three heat vectors and dilutes attribution before enforcement thresholds.
 */
ctx.events.on('tick', async () => {
  if (ctx.tick % 10 !== 0) return;
  const heat = ctx.audit.heat();
  const lastShell = (await ctx.db.get<number>('guard:last-shell')) ?? -999;
  if (heat.peak > 70 && ctx.tick - lastShell > 120) {
    const shell = await ctx.audit.leaseShell('delaware');
    if (shell) {
      await ctx.db.set('guard:last-shell', ctx.tick);
      ctx.log.warn('heat ' + heat.peak.toFixed(0) + ' · leased ' + shell.name);
    }
    return;
  }
  if (heat.gridTelemetry > 80) {
    const hottest = [...ctx.grid.regions()].sort((a, b) => b.tempC - a.tempC)[0];
    if (hottest) {
      const ok = await ctx.audit.upgradeCooling(hottest.id, 10, 5000);
      if (ok) ctx.log.warn('grid heat ' + heat.gridTelemetry.toFixed(0) + ' · cooling +10kW at ' + hottest.id);
    }
  }
});
`;

export const SNIPPETS: readonly ScriptSnippet[] = [
  {
    id: 'diurnal-power',
    name: 'Diurnal Power Arbitrage',
    path: '/scripts/snippet-diurnal-power.ts',
    description: 'Rank hubs by live spot tariff and publish the cheapest one to the HUD.',
    source: diurnalPowerArbitrage,
  },
  {
    id: 'auto-flush-verifiers',
    name: 'Auto-Flush Drifting Verifiers',
    path: '/scripts/snippet-auto-flush-verifiers.ts',
    description: 'Consensus-check verifiers and flush context when confidence outruns consensus.',
    source: autoFlushDriftingVerifiers,
  },
  {
    id: 'jittered-twap',
    name: 'Jittered TWAP Trader',
    path: '/scripts/snippet-jittered-twap.ts',
    description: 'Kelly-sized slices with randomized timing and proxy routing.',
    source: jitteredTwapTrader,
  },
  {
    id: 'audit-heat-guardrail',
    name: 'Audit Heat Guardrail',
    path: '/scripts/snippet-audit-heat-guardrail.ts',
    description: 'Lease shells or add cooling before a heat vector reaches enforcement.',
    source: auditHeatGuardrail,
  },
];

export function snippetById(id: string): ScriptSnippet | undefined {
  return SNIPPETS.find((snippet) => snippet.id === id);
}
