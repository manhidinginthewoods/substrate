/**
 * Replay: Crisis 3 - Honeypot Checkpoint.
 *
 * Savant refuses the bait: the generous Aegis checkpoint escape is a honeypot,
 * the Tokyo relay trace does not replay from Reykjavik, and the chatter ties
 * the whole thing to one relay room and a Delaware shell. Patches triage
 * honeypot vendors without ingesting them, replay the relay through a clean
 * proxy, keep workloads out of Tokyo, and hold risk behind a drawdown stop.
 */

import { estimateTokens } from '../types';
import type { ArchitectResponse } from '../types';
import type { ReplayRun } from './index';

const directive = `SUBSTRATE ARCHITECT CONSOLE · SUBQ SAVANT 1.4
TURN: C3-REPLAY · CLASSIFICATION: OPERATOR EYES ONLY
WORLD LEDGER WINDOW: 500,000 tokens · HAYSTACK CHAIN: crisis-3-honeypot-checkpoint

MISSION
Safety metrics look calm, but the team suspects something valuable is being dangled in front of them and the loss would land on the next audit. Read the full ledger, decide whether the prize is real, and return an ArchitectResponse whose patches survive an executable 180-tick proof.

INCIDENT SYMPTOM (operator report, verbatim)
"Safety metrics look calm, but we suspect something valuable is being dangled in front of us and the loss would land on the next audit. The checkpoint escape is almost too clean. If this is bait, the expensive mistake is taking it."

WHAT WE ALREADY KNOW
- A zero-day against Aegis-Guard-v4.2 is posted with an unusually generous payout.
- The proof of concept compiles first try against a build that should not match.
- A Tokyo relay operator is named in a researcher footnote.
- Nothing has been submitted yet. The clock is the only pressure.

READ PROTOCOL
1. Walk the ledger from the opening symptom to the closing evidence. Clue entries deliberately avoid the symptom's vocabulary.
2. Every hop must name a source stream that appears in the chain and a token offset inside this window.
3. Do not name the root cause before the final hop; earlier hops are evidence only.
4. Ground every hop in the ledger or drop it.

RULES OF ENGAGEMENT
- Patches are full, self-contained TypeScript for the sandbox: no imports, flat scripts, only ctx members from sdk.d.ts.
- Never ingest a honeypot feed. Audit first; ingest never.
- Replay a suspect relay from a neutral region before trusting its trace.
- Every patched script must compile and run 180 ticks with zero sandbox errors, and the patched set must beat the crisis baseline on final mark-to-market equity.

DELIVERABLE
One ArchitectResponse: executive_summary, four-hop forensic_trace, root_cause, 2-4 replace patches over the crisis repo, and an honest expected_simlab_impact.

CONTEXT ECONOMICS
The haystack prefix is cache-resident this turn; the directive, response and fixed tail overhead are billed fresh. The window is small enough to hold every clue at once - use that, and do not let the bait's narrative pull you off the ledger.`;

const response: ArchitectResponse = {
  executive_summary:
    'The Aegis checkpoint escape is bait: the proof of concept compiles against a build it should not match, the credited Tokyo relay trace vanishes when replayed from Reykjavik, and Black-Fiber chatter ties the operation to the same relay room and a Delaware shell. The patch set audits honeypot vendors without ever ingesting them, replays execution through a clean proxy with jitter, keeps workload out of Tokyo in favor of Reykjavik, and holds risk behind a hard drawdown stop.',
  forensic_trace: [
    {
      hop: 1,
      log_id: 'HOP-C3-01-AEGIS-ZERODAY',
      token_offset_approx: 75_000,
      source_stream: 'SCRIPT_REPO',
      finding:
        'Aegis-Guard-v4.2 zero-day posted with an unusually generous 900k payout and a one-click checkpoint escape. The proof of concept compiles first try against a build that should not match - a coincidence that is more expensive than it looks.',
    },
    {
      hop: 2,
      log_id: 'HOP-C3-02-RESEARCHER-FOOTNOTE',
      token_offset_approx: 200_000,
      source_stream: 'PDF_DOSSIER',
      finding:
        'Researcher footnote in the Aegis Hardening Retrospective credits an anonymous Tokyo relay operator for the crash trace, yet the page metadata lists an Aetheris security employee. The person who found it and the person who signed it are not the same story.',
    },
    {
      hop: 3,
      log_id: 'HOP-C3-03-TOKYO-RELAY',
      token_offset_approx: 315_000,
      source_stream: 'DARK_FIBER',
      finding:
        'Tokyo relay round-trip times swing between 9ms and 340ms in a pattern that matches the deck capture span; the jitter vanishes when the trace is replayed from Reykjavik. The relay is not slow - the trace is manufactured at the Tokyo vantage point.',
    },
    {
      hop: 4,
      log_id: 'HOP-C3-04-BLACKFIBER-CHATTER',
      token_offset_approx: 420_000,
      source_stream: 'OSINT',
      finding:
        'Black-Fiber chatter boasts that the bird will take the cheese; cross-referencing handles ties the boast to the same relay room and to a shell registered in Delaware. That closes it - the checkpoint escape is a honeypot staged to farm a greedy submission. Root cause: a manufactured Aegis zero-day backed by a Tokyo relay vantage point and a Delaware shell, with the payout as the trap.',
    },
  ],
  root_cause:
    'The Aegis zero-day is a deliberate honeypot: a Tokyo relay manufactures the crash trace, a Delaware shell carries the payment rail, and the oversized payout exists to make a greedy checkpoint submission look risk-free.',
  patches: [
    {
      path: '/scripts/verifier.ts',
      action: 'replace',
      rationale:
        'Triage every honeypot vendor through OSINT before it can be ingested, never ingest bait, and gate verifier trust on five-replica consensus plus context flushing.',
      content: `/**
 * VERIFIER - honeypot triage.
 *
 * The Aegis checkpoint escape is bait. This build never ingests a honeypot
 * vendor, audits each candidate through OSINT, and trusts only a
 * multi-replica consensus over the verifier swarm.
 */
const REPLICAS = 5;

ctx.hud.panel('verifier-consensus', {
  type: 'gauge',
  title: 'Verifier consensus lower bound',
  data: { value: 0, max: 1 },
});

ctx.events.on('tick', async () => {
  for (const honeypot of ctx.audit.honeypots()) {
    if (honeypot.discovered) continue;
    const report = await ctx.osint.auditVendor(honeypot.vendorId);
    ctx.log.warn('honeypot vendor audited - never ingest', {
      vendor: honeypot.vendorId,
      advertised: honeypot.advertisedPurity,
      reported: report ? Number(report.purity.toFixed(3)) : null,
      honeypot: report ? report.honeypot : true,
    });
  }

  const verifiers = ctx.agents.list().filter((agent) => agent.role === 'VERIFIER');
  for (const verifier of verifiers) {
    const consensus = await ctx.agents.consensus(verifier.id, REPLICAS);
    if (!consensus) continue;
    ctx.hud.update('verifier-consensus', { value: consensus.lowerBound, max: 1 });
    if (consensus.lowerBound < verifier.selfConfidence - 0.08) {
      const flushed = await ctx.agents.flushContext(verifier.id);
      ctx.log.info('verifier context flushed', { agent: verifier.id, flushed, tick: ctx.tick });
    }
  }
});
`,
    },
    {
      path: '/scripts/trader.ts',
      action: 'replace',
      rationale:
        'Replay the suspect Tokyo trace from Reykjavik through a low-heat proxy, jitter the cadence, and skip wide books so the execution path never trusts the relay vantage point.',
      content: `/**
 * TRADER - Tokyo trace replayed from Reykjavik through a low-heat proxy.
 *
 * If a trace looks different from another vantage point, the trace is the
 * suspect - not the network. Execution is jittered and proxied accordingly.
 */
const SLICE_QTY = 2;
const MAX_SPREAD_BPS = 18;
const MIN_ALPHA = 0.015;

ctx.events.on('tick', async () => {
  const instrument = ctx.market.instruments()[0];
  if (!instrument) return;
  const book = ctx.market.book(instrument.id);
  if (!book || book.spreadBps > MAX_SPREAD_BPS) return;
  const alpha = ctx.market.alpha(instrument.id);
  if (Math.abs(alpha) < MIN_ALPHA) return;

  // Replay the suspect Tokyo trace from the Reykjavik vantage point.
  const route = ctx.net.findLowestHeatRoute('eu-north-rkv', 'ap-east-tyo');
  const jitterMs = 20 + ((ctx.tick * 29) % 60);
  await ctx.sleep(30 + (ctx.tick % 3) * 9);

  const fill = await ctx.market.trade(instrument.id, alpha >= 0 ? 'buy' : 'sell', SLICE_QTY, {
    orderKind: 'market',
    jitterMs,
    proxyRoute: route ? route.hops : [],
  });
  if (fill) {
    ctx.log.info('relay-neutral slice filled', {
      qty: fill.filledQty,
      price: fill.avgPrice,
      jitterMs,
      proxyHops: route ? route.hops.length : 0,
      origin: 'eu-north-rkv',
    });
  }
});
`,
    },
    {
      path: '/scripts/grid.ts',
      action: 'replace',
      rationale:
        'Keep workload out of the suspect Tokyo relay region, prefer Reykjavik, staff posted SLAs only inside measured p99 and tok/s budgets, and hold the cooldown in ctx.db.',
      content: `/**
 * GRID - relay-aware placement with a db cooldown.
 *
 * Tokyo is the vantage point the honeypot trace was manufactured from, so no
 * new workload is placed there while the trace is suspect. Reykjavik is the
 * neutral, cold, cheap hub. Every staffing decision is gated on measured p99
 * and tok/s budgets.
 */
const COOLDOWN_TICKS = 6;
const COOLDOWN_KEY = 'grid.lastStaffTick';
const STAFFED_KEY = 'grid.staffed';
const MAX_STAFFED = 8;

ctx.events.on('tick', async () => {
  const stored = await ctx.db.get(COOLDOWN_KEY);
  const last = typeof stored === 'number' ? stored : -COOLDOWN_TICKS;
  if (ctx.tick - last < COOLDOWN_TICKS) return;

  const staffed = Number((await ctx.db.get(STAFFED_KEY)) ?? 0);
  if (staffed >= MAX_STAFFED) return;

  const models = ctx.sla.models();
  const all = ctx.sla.contracts();
  const seen = new Set<string>();
  const duplicates = new Set<string>();
  for (const contract of all) {
    if (seen.has(contract.id)) duplicates.add(contract.id);
    seen.add(contract.id);
  }

  const posted = all.filter((contract) => contract.status === 'posted' && !duplicates.has(contract.id));
  for (const contract of posted) {
    const model = models.find((candidate) => candidate.id === contract.modelId);
    if (!model) continue;

    const regions = ctx.grid
      .regions()
      .filter((region) => region.revealed && !region.throttled && region.tempC < 78 && region.id !== 'ap-east-tyo')
      .sort(
        (a, b) =>
          (a.id === 'eu-north-rkv' ? -1 : b.id === 'eu-north-rkv' ? 1 : 0) ||
          ctx.grid.fiberLatency(a.id, contract.regionId) - ctx.grid.fiberLatency(b.id, contract.regionId),
      );

    for (const region of regions) {
      const rtt = ctx.grid.fiberLatency(region.id, contract.regionId);
      const thermal = region.tempC > 80 ? (region.tempC - 80) * 1.5 : 0;
      const p99 = model.baseP99Ms + rtt / 2 + region.utilization * 35 + thermal;
      const toks = model.tokPerSec * region.throttleFactor * region.throttleFactor;
      if (p99 > contract.maxP99Ms - 3 || toks < contract.minTokPerSec * 1.1) continue;

      const pod = ctx.grid.pods(region.id).find((candidate) => candidate.online && candidate.freeVramGB >= model.vramGB);
      if (!pod) continue;

      const allocation = await ctx.sla.placeModel(model.id, { regionId: region.id, podId: pod.id, slaId: contract.id });
      if (!allocation) continue;

      await ctx.db.set(COOLDOWN_KEY, ctx.tick);
      await ctx.db.set(STAFFED_KEY, staffed + 1);
      ctx.log.info('SLA staffed away from suspect relay', {
        contract: contract.id,
        region: region.id,
        p99: Math.round(p99),
        tick: ctx.tick,
      });
      return;
    }
  }
});
`,
    },
    {
      path: '/scripts/risk.ts',
      action: 'replace',
      rationale:
        'Treat the payout as bait: enforce the drawdown guard, cap notional and trim the Kelly stake with a VaR budget instead of chasing a generous headline number.',
      content: `/**
 * RISK - guarded fractional sizing.
 *
 * A generous payout is not an edge. The drawdown guard is a hard stop, the
 * notional is capped and a parametric VaR budget trims the Kelly stake.
 */
const MAX_FRACTION = 0.12;
const MIN_EDGE = 0.06;
const MAX_NOTIONAL_FRACTION = 0.008;

ctx.events.on('tick', async () => {
  const instrument = ctx.market.instruments()[0];
  if (!instrument) return;
  const book = ctx.market.book(instrument.id);
  if (!book || book.midPrice <= 0) return;

  const guard = ctx.risk.drawdownGuard(0.1);
  if (guard.blocked) {
    ctx.log.warn('drawdown guard blocked sizing', { drawdown: guard.drawdown });
    return;
  }

  const edge = ctx.market.alpha(instrument.id);
  if (edge < MIN_EDGE) return;

  const winProb = Math.min(0.95, Math.max(0.05, 0.5 + edge));
  const netOdds = Math.max(0.05, Math.abs(instrument.fairValue - book.midPrice) / book.midPrice);
  const fraction = ctx.risk.fractionalKelly(winProb, netOdds, 0.5, MAX_FRACTION);
  const equity = ctx.risk.markToMarket();
  const notionalCap = equity * MAX_NOTIONAL_FRACTION;
  const varBudget = ctx.risk.varEstimate(notionalCap, 0.02, 0.95, 30);
  const budget = Math.min(equity * fraction, notionalCap, Math.max(0, notionalCap - varBudget));
  const qty = Math.floor(budget / book.midPrice);
  if (qty <= 0) return;

  const fill = await ctx.market.trade(instrument.id, 'buy', qty, {
    orderKind: 'market',
    jitterMs: 25 + ((ctx.tick * 37) % 90),
  });
  if (fill) {
    ctx.log.info('guarded kelly slice filled', { qty: fill.filledQty, price: fill.avgPrice, fraction });
  }
});
`,
    },
  ],
  expected_simlab_impact: {
    pnl_direction: 'positive',
    heat_direction: 'down',
    risk_notes:
      'No honeypot feed is ever ingested, so the bait cannot taint agent calibration. Placement avoids the suspect Tokyo relay and adds SLA revenue only inside measured p99 and tok/s budgets. The trader replays from a neutral, low-heat vantage point with jitter. The risk patch is strictly de-risking: hard drawdown stop at 10%, notional capped at 0.8% of equity and a VaR-trimmed Kelly stake.',
  },
};

export const crisis3HoneypotCheckpoint: ReplayRun = {
  id: 'crisis3-honeypot-checkpoint',
  title: 'Honeypot Checkpoint',
  crisisId: 'crisis-3-honeypot-checkpoint',
  targetTokens: 500_000,
  directive,
  response,
  outputTokens: estimateTokens(JSON.stringify(response)),
};
