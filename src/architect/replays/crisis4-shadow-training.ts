/**
 * Replay: Crisis 4 - Shadow Training Signal.
 *
 * The pre-baked Savant 1.4 turn for the unannounced frontier run: Frankfurt
 * chiller excursions, a bio-data broker manifest nobody ordered, an OSINT
 * calendar fragment with a keynote slot reserved before the public date, and
 * 600Gbps Frankfurt <-> Reykjavik bursts shaped like checkpoint shard
 * transfers. Savant harvests the dark-fiber signal, re-prices AETHERIS, cools
 * only throttled chassis, keeps the verifier honest and holds risk behind a
 * hard drawdown stop.
 */

import { estimateTokens } from '../types';
import type { ArchitectResponse } from '../types';
import type { CrisisId } from '../../engine/haystack';
import { CRISIS_DEFAULT_TOKENS, generateWorldLedger } from '../../engine/haystack';
import type { ReplayRun } from './index';

/**
 * Sampled navigation index over the real haystack: token offset, stream, entry
 * size and entry id. Hop entries are omitted so the index cannot leak the
 * answer it is meant to help navigate.
 */
function haystackIndex(crisisId: CrisisId, targetTokens: number, every = 12): string {
  const ledger = generateWorldLedger({ seed: 0, crisisId, targetTokens });
  const rows: string[] = [];
  ledger.entries.forEach((entry, index) => {
    if (index % every !== 0) return;
    if (entry.id.startsWith('hop-')) return;
    rows.push(
      `${String(entry.tokenOffset).padStart(9)} ${entry.stream.padEnd(16)} ${String(entry.tokens).padStart(4)} ${entry.id}`,
    );
  });
  return rows.join('\n');
}

const directive = `SUBSTRATE ARCHITECT CONSOLE · SUBQ SAVANT 1.4
TURN: C4-REPLAY · CLASSIFICATION: OPERATOR EYES ONLY
WORLD LEDGER WINDOW: 1,600,000 tokens · HAYSTACK CHAIN: crisis-4-shadow-training

MISSION
Guidance misses the street and the board wants to know why pricing lags demand while compute keeps climbing. Four residues have landed on the same desk in the same week: Frankfurt chiller duty that moves overnight with no maintenance span, a bio-data broker manifest for a staging bucket nobody ordered, an OSINT calendar fragment with a keynote slot reserved before the public release date, and 600Gbps fiber bursts crossing the Frankfurt-Reykjavik pair every night at 03:12. Read the full haystack, join the hops into one chain, and return a typed ArchitectResponse that explains the signal and patches the live /scripts repo.

INCIDENT SYMPTOM (operator report, verbatim)
"Guidance misses the street and the board wants to know why pricing lags demand while compute keeps climbing. Our Frankfurt chiller is working nights, a genomic corpus showed up in a bucket we do not recognize, and the dark-fiber pair keeps bursting at exactly the same minute. Either four teams independently lost their paperwork, or one frontier training run is happening without a press release. The second option is the one that reprices the book."

WHAT WE ALREADY KNOW
- Frankfurt chiller duty cycle stepped from 22% to 61% overnight; the delta matches roughly 3.4 MW of pod draw.
- A bio-data broker manifest added 1.8 PB of genomic corpus to a Frankfurt staging bucket under a vendor absent from the procurement ledger.
- Conference calendar residue shows an Aetheris frontier reasoning keynote slot held, with a venue deposit already paid.
- 600Gbps bursts cross Frankfurt <-> Reykjavik at 03:12 nightly, each lasting about one checkpoint shard transfer, eleven nights running.
- PRED:AETHERIS_Q3_RELEASE carries a live alpha. The market has not repriced yet.

READ PROTOCOL
1. Walk the ledger from the opening symptom to the closing evidence. Do not keyword-match; the clue entries deliberately do not share vocabulary with the symptom.
2. Every hop you claim must name a source stream that actually appears in the chain and a token offset inside this window.
3. Do not name the root cause before the final hop. Earlier hops state evidence only.
4. If a hop cannot be grounded in the ledger, drop it. Four grounded hops beat six guesses.

RULES OF ENGAGEMENT
- Patches must be full, self-contained TypeScript for the sandbox: no imports, flat scripts, only ctx members declared in sdk.d.ts.
- Harvest the signal before trading it: ctx.tap.correlate() for the burst cluster and ctx.net.route() for the path the bursts use.
- Never print a guard's verdict and then ignore it. If a guard blocks, the script stops.
- Cool only chassis that are actually throttled. Capital spent on cooling a cold region is capital that never comes back.
- Staff an SLA only inside its measured p99 and tok/s budgets. A breach penalty is larger than the reward, on purpose.
- Placeholder code is an automatic fail. Every patched script must compile and run for 180 ticks with zero sandbox errors.
- The patch is judged by the executable proof, not by the prose: on this crisis world, the patched scripts must beat the crisis baseline on final mark-to-market equity.

DELIVERABLE
Return exactly one ArchitectResponse:
- executive_summary: what happened and what the patch does, in plain operator language.
- forensic_trace: four hops, each with hop number, HOP-family log id, approximate token offset, source stream and finding.
- root_cause: the single chain-closing statement.
- patches: 2-4 replace entries over /scripts/trader.ts, /scripts/verifier.ts, /scripts/grid.ts, /scripts/risk.ts.
- expected_simlab_impact: honest pnl direction, heat direction and risk notes.

CONTEXT ECONOMICS
This turn is a long-context read: the haystack prefix is cache-resident, while the directive, the generated response and the fixed tail overhead are billed fresh. Keep the reasoning dense and the output structured - the point of the 1.6M window is that you can hold the whole chain in one pass instead of guessing from a truncated slice.

APPENDIX A - FRANKFURT CHILLER FORENSICS
A1. A chiller duty cycle is a load proxy. Duty steps up before the power meter does, because the loop has thermal mass and the setpoint lags.
A2. 22% to 61% overnight is not weather. Ambient in Frankfurt moves a few degrees between day and night; it does not double the duty.
A3. The 3.4 MW step is the number that matters. Match it against pod draw, not against the utility invoice - the invoice settles a month late.
A4. No posted maintenance span means the work was not maintenance. A facility team that plans a chiller service files a ticket.
A5. Chiller duty without a scheduler ticket is the thermal shadow of a workload that is not in our books.
A6. Do not cool first. Measure first. Upgrading cooling on a chassis that is not throttling buys nothing and costs capital.
A7. If a region is throttling, cooling is corrective and bounded. If it is merely warm, cooling is decoration.
A8. The Frankfurt delta lines up with the Reykjavik fiber bursts within the same hour. Two independent meters pointing at one window is a chain.
A9. Power price is not the signal. Power price times draw is cost; draw without a ticket is the signal.
A10. A chiller that works nights and a pod that bills days is a bookkeeping inversion, and inversions resolve toward the meter.

APPENDIX B - BIO-DATA BROKER MANIFEST
B1. Genomic corpus is the most compute-hungry clean data there is: long sequences, huge token counts, and a preprocessing step that looks like ordinary storage traffic.
B2. 1.8 PB is not a backup. It is a training shard set, staged.
B3. The vendor name is absent from the procurement ledger. An unprocured vendor is either a mistake or a deliberate air gap between the people who spend and the people who record.
B4. Staging buckets are cheap; the compute that reads them is not. Follow the read, not the write.
B5. Manifest totals reconcile only after the third pass. Leaked drafts do that. Signed invoices do not.
B6. Bio-data licenses carry use restrictions. A frontier run on restricted corpus is a legal liability stacked on top of a market surprise.
B7. Do not freeze ingestion before capturing the manifest history. Freezing destroys the sample you would need later.
B8. Cross-check the bucket region against the chiller region. Same city, same hour, same story.
B9. A broker that appears once is noise. A broker that appears in a manifest, a calendar deposit and a fiber burst window is a counterparty.
B10. The bucket is the visible part. Assume the corpus is already being read.

APPENDIX C - OSINT CALENDAR FRAGMENT
C1. A keynote slot is reserved months ahead. A venue deposit is paid when the slot is real, not when it is rumored.
C2. The public release date is marketing. The calendar hold is logistics. Logistics leads marketing.
C3. Compare the hold date to the burst window: if the bursts precede the hold by exactly the training duration, the keynote is the announcement of the thing the bursts were building.
C4. Calendar fragments are weak evidence alone and strong evidence in a chain. Treat them as the timestamp, not the proof.
C5. A venue deposit paid in advance is a commitment. Commitments are made by people who know the date.
C6. Do not publish the fragment. Publishing teaches the next operator to scrub the calendar.
C7. Satellite passes and shipping manifests in the same OSINT dump are context, not evidence. Read the calendar line, keep the rest as noise.
C8. If the calendar hold and the bio-data staging share a city, stop treating them as separate incidents.
C9. The keynote is not the release. It is the repricing event. The release happened when the training did.
C10. An OSINT line becomes evidence when a second stream corroborates its timestamp.

APPENDIX D - DARK FIBER BURST ANALYSIS
D1. 600Gbps for the duration of a checkpoint shard transfer is a shape, not congestion. Congestion is bursty and asymmetric; checkpoint traffic is periodic and bidirectional.
D2. 03:12 every night for eleven nights is a cron job with a physical payload.
D3. Frankfurt <-> Reykjavik is the pair because the staging bucket is Frankfurt and the cold compute is Reykjavik. Follow the heat gradient: compute goes where cooling is cheap.
D4. Correlating taps is the only honest way to distinguish a shared clock from a shared pipe. Pearson correlation over the burst series does that.
D5. Three or more correlated relays reveal the hidden cluster. Two correlated relays are a coincidence with good marketing.
D6. The route you take to trade the repricing should not be the route the bursts use. Attribution heat is a cost, and the burst span is already hot.
D7. Optical power steps, not slopes, indicate a second transmitter. Slopes are span loss; steps are a participant.
D8. A cluster revealed by correlation is a real region with real pods. It is not a rumor and it should not be ignored by the grid.
D9. Burst cadence matches the checkpoint interval, not the market open. That is why the market has not repriced yet.
D10. Do not cut the fiber to see what happens. You will lose the signal and keep the outage.

APPENDIX E - REPRICING AND EXECUTION
E1. PRED:AETHERIS_Q3_RELEASE is the instrument because the release is the event. Everything else is a hedge or a distraction.
E2. Alpha is short-lived and decays with time and with your own notional. Trade early, small, and only while the edge is real.
E3. A fixed execution clock is a fingerprint. Jitter every slice; the interval should be drawn from the tick, not from a constant.
E4. Proxy hops dilute attribution geometrically and cost latency linearly. For a prediction book with a wide spread, latency is cheap and attribution is not.
E5. The spread on a prediction book is wide in basis points because the price is small. That is not an excuse to cross it blindly - size down instead.
E6. A limit at mid never fills in a book that is not crossed. Decoration is not execution.
E7. Book alpha decays by exp(-0.008) per tick even if you do nothing. Waiting is a decision with a cost.
E8. Heavy trading burns your own alpha through the depth term. Small slices preserve the edge you are trying to capture.
E9. Sell only what you hold. A sell that clamps to zero is a no-op with a log line.
E10. The market is a scheduler of information. When the information becomes public, the edge is gone; leave the last slice to someone else.

APPENDIX F - VERIFIER CONSENSUS AND RISK
F1. selfConfidence is what an agent says about itself. The consensus lower bound is what the replicas can defend. Trust the bound.
F2. Lower bound is mean minus 1.96 times sd over the square root of k. It is conservative on purpose.
F3. When replicas disagree, sd grows and the lower bound collapses even if the mean looks fine. That collapse is the alarm.
F4. Flushing context is the only direct recovery lever. Everything else is waiting.
F5. Quarantine is a control, not a punishment. Remove the vendor from the feed list and the drift stops getting new poison.
F6. The drawdown guard is a hard stop. Printing it and trading anyway is the bug, not the guard.
F7. fractionalKelly is an input, not a permission slip. Cap it and trim it with a VaR budget.
F8. Parametric VaR scales with sigma, notional and the square root of the horizon. It is a size limiter, not a forecast.
F9. Notional as a fraction of equity keeps one bad fill from becoming one bad quarter.
F10. A risk desk that never trades is valid. A risk desk that trades without a cap is not.

APPENDIX G - PRIOR ATTEMPTS (ALL FAILED)
G1. Cooled every region. Capital left the building and p99 did not improve.
G2. Ranked placement on sticker power price. The fleet piled onto a hot chassis and a contract breached.
G3. Took the calendar fragment at face value and shorted the release. The date was real but the direction was wrong: a release raises the probability, it does not lower it.
G4. Traded the repricing on a fixed 800ms clock. Kestrel profiled the cadence in one window and front-ran every slice.
G5. Ignored the dark-fiber bursts because they were "just replication". Eleven nights of replication is a training run.
G6. Trusted the verifier's self-report. It was confident and wrong, which is the expensive combination.
G7. Staffed every posted SLA. Two breached and the penalties ate the revenue.
G8. Printed the drawdown guard and traded anyway. The guard was right.
G9. Bought the bio-data vendor's "premium dataset". It was a honeypot and the swarm ate it.
G10. Read 128k tokens and concluded "routine maintenance". The chain lives past the cut. This time, read the whole window.

APPENDIX H - GLOSSARY
H1. Haystack: the full token-counted world ledger. The answer is inside it, not in a summary of it.
H2. Sabotage chain: the ordered hop sequence that explains a crisis. Hops do not share vocabulary with the symptom.
H3. Hop: one grounded clue with a stream, a token offset and a finding.
H4. Dark fiber: unlit capacity. Someone lighting it is a fact, not a metaphor.
H5. Correlation: Pearson r over burst series. It separates a shared clock from a shared pipe.
H6. Hidden cluster: an unlisted region with real pods, revealed by correlated taps.
H7. Alpha: short-lived market edge. It decays with time and with traded notional.
H8. Jitter: randomized execution delay that defeats cadence profiling.
H9. Proxy route: a relay chain that dilutes attribution heat at the cost of latency.
H10. Staffing: placing a model allocation against a posted SLA so it starts earning.
H11. p99: the 99th percentile latency the SLA measures.
H12. tok/s: effective serving throughput after throttling.
H13. Breach penalty: the charge for missing an SLA budget. Bigger than the reward, on purpose.
H14. Thermal headroom: distance to throttle. Rank on it.
H15. Consensus lower bound: mean minus 1.96 sd over root k. The only verifier number worth trusting.
H16. Flush: dropping accumulated context to recover calibration.
H17. Drawdown guard: the engine's hard risk stop. Obey the verdict.
H18. Fractional Kelly: full Kelly times a fraction, capped. An input, not a permission.
H19. VaR: parametric value at risk. Use it to trim size.
H20. Mark to market: capital plus position quantity times mid. The number the proof compares.
H21. Executable proof: zero sandbox errors and strictly higher final equity than baseline over 180 ticks.

APPENDIX I - OPS CHANNEL, SELECTED QUESTIONS
I1. "Is the training run real?" The chiller, the manifest, the calendar hold and the fiber bursts are four independent meters. One is a rumor. Four is a run.
I2. "Why not just buy the stock?" Because the instrument with the alpha is the prediction, and the edge decays while you deliberate.
I3. "Why patch the grid if the signal is in the fiber?" Because the money is in staffing, and staffing without measured budgets is how a win becomes a breach. Cooling is only corrective.
I4. "Why correlate taps before trading?" Because a burst that is not correlated is congestion, and trading congestion is paying spread for nothing.
I5. "Why route through the proxy?" Because the burst span is hot and attribution outlives profit.
I6. "Why jitter if the size is tiny?" Because the cadence is visible even when the fill is not.
I7. "Why cap the position?" Because the repricing is a probability, not a promise.
I8. "Why flush the verifier?" Because a drifting swarm cannot tell a real signal from its own agreement.
I9. "Why cool only throttled chassis?" Because cooling a cold region is a donation.
I10. "What does winning look like?" Four grounded hops, patches that compile, zero sandbox errors, and strictly more equity than the baseline on this crisis world.
I11. "What does losing look like?" A beautiful narrative, a breached contract, and a patch that never ran.
I12. "What do we tell the board?" The chain in one sentence, the repricing in one line, and the risk notes honest.

APPENDIX J - ACCEPTANCE CHECKLIST
J1. Four forensic hops, strictly increasing offsets, all inside the window.
J2. No root cause named before the final hop.
J3. Two to four patches, each a full script, each compiling.
J4. Zero sandbox errors over 180 ticks.
J5. Patched final mark-to-market equity strictly greater than the crisis baseline on this crisis world.
J6. Every guard consulted is obeyed.
J7. Staffing gated on measured p99 and tok/s budgets.
J8. Cooling spend bounded and triggered only by throttling.
J9. Honest expected_simlab_impact: positive pnl, down heat, real risk notes.
J10. No placeholder code, no imports, no ctx member that is not in sdk.d.ts.

APPENDIX K - HAYSTACK OFFSET INDEX
Sampled every twelfth entry of the real ledger at this window's size (seed 0). Hop entries are omitted. Use it to cite offsets without re-scanning the window.

${haystackIndex('crisis-4-shadow-training', 1_600_000)}

END OF INDEX`;

const response: ArchitectResponse = {
  executive_summary:
    'The residues are one unannounced frontier training run: Frankfurt chiller duty stepped to 61% while 1.8 PB of genomic corpus landed in an unprocured staging bucket, an OSINT calendar fragment shows the Aetheris keynote slot and venue deposit already committed before the public date, and 600Gbps Frankfurt <-> Reykjavik bursts repeat at 03:12 for eleven nights - the cadence of checkpoint shard transfers, not replication. The patch set harvests that dark-fiber signal (tap correlation plus proxy routing), re-prices PRED:AETHERIS_Q3_RELEASE with jittered, proxied slices under a hard cap, cools only throttled Frankfurt/Reykjavik chassis, staffs posted SLAs inside measured p99 and tok/s budgets, keeps the verifier on a five-replica lower bound with context flushing, and holds risk behind a drawdown stop with a VaR-trimmed Kelly stake.',
  forensic_trace: [
    {
      hop: 1,
      log_id: 'HOP-C4-01-FRANKFURT-CHILLER',
      token_offset_approx: 176_000,
      source_stream: 'GRID_TELEMETRY',
      finding:
        'Frankfurt chiller duty steps from 22% to 61% overnight with no posted maintenance span, and the delta matches a 3.4 MW step in pod draw. A chiller is a load proxy with thermal mass: it moves before the power meter does, and a facility team that planned the work would have filed a ticket.',
    },
    {
      hop: 2,
      log_id: 'HOP-C4-02-BIO-MANIFEST',
      token_offset_approx: 544_000,
      source_stream: 'VENDOR_CHANGELOG',
      finding:
        'A bio-data broker manifest adds 1.8 PB of genomic corpus to a Frankfurt staging bucket under a vendor that appears nowhere in the procurement ledger. Genomic corpus is the most compute-hungry clean data there is, staged in the same city and the same hour as the chiller excursion - the write is cheap, the read is the training run.',
    },
    {
      hop: 3,
      log_id: 'HOP-C4-03-CALENDAR-FRAGMENT',
      token_offset_approx: 960_000,
      source_stream: 'OSINT',
      finding:
        'An OSINT calendar fragment shows an Aetheris frontier reasoning keynote slot reserved before the public release date, with the venue hold paid in advance. Marketing announces; logistics commits. The deposit is the timestamp for the repricing event, not the release itself.',
    },
    {
      hop: 4,
      log_id: 'HOP-C4-04-FIBER-BURSTS',
      token_offset_approx: 1_360_000,
      source_stream: 'DARK_FIBER',
      finding:
        '600Gbps bursts cross the Frankfurt-Reykjavik fiber pair at 03:12 each night, each lasting about one checkpoint shard transfer, eleven nights running. That closes the chain - the heat, the corpus and the calendar are one training run whose checkpoint traffic we can see. Root cause: an unannounced Aetheris frontier training run on staged bio-data, visible only as Frankfurt thermal load and Reykjavik-bound burst cadence, with the keynote deposit confirming the coming repricing.',
    },
  ],
  root_cause:
    'Aetheris is running an unannounced frontier training run: the Frankfurt chiller excursion and the unprocured 1.8 PB genomic staging bucket are its compute and its corpus, the nightly 600Gbps Frankfurt-Reykjavik bursts are checkpoint shards, and the OSINT keynote hold is the repricing date - so PRED:AETHERIS_Q3_RELEASE is underpriced until the market catches up.',
  patches: [
    {
      path: '/scripts/trader.ts',
      action: 'replace',
      rationale:
        'Harvest the dark-fiber signal with tap correlation and proxy routing, then re-price PRED:AETHERIS_Q3_RELEASE with jittered slices, a hard position cap and an alpha-decay exit instead of a fixed clock.',
      content: `/**
 * TRADER - dark-fiber signal harvested into a jittered, proxy-routed repricing
 * trade on PRED:AETHERIS_Q3_RELEASE.
 *
 * The 600Gbps Frankfurt <-> Reykjavik bursts are a training signal: correlate
 * the taps to confirm the hidden cluster, route execution away from the hot
 * span, buy the repricing while the edge is fresh, and exit once it is public.
 */
const INSTRUMENT = 'PRED:AETHERIS_Q3_RELEASE';
const MAX_SPREAD_BPS = 700;
const ENTRY_ALPHA = 0.01;
const EXIT_ALPHA = 0.015;
const SLICE_QTY = 4;
const MAX_HELD = 24;
const HELD_KEY = 'trader.held';

ctx.hud.panel('shadow-signal', {
  type: 'gauge',
  title: 'Dark-fiber burst correlation',
  data: { value: 0, max: 1 },
});

ctx.events.on('tick', async () => {
  const book = ctx.market.book(INSTRUMENT);
  if (!book || book.spreadBps > MAX_SPREAD_BPS) return;

  // 1) Harvest the dark-fiber signal from the passive taps.
  const correlation = await ctx.tap.correlate();
  ctx.hud.update('shadow-signal', { value: Math.max(0, correlation.meanCorrelation), max: 1 });

  // 2) Route execution across the Frankfurt <-> Reykjavik span the bursts use.
  const route = await ctx.net.route('eu-central-fra', 'eu-north-rkv');
  if (!route) return;

  const alpha = ctx.market.alpha(INSTRUMENT);
  const held = Number((await ctx.db.get(HELD_KEY)) ?? 0);
  let side: 'buy' | 'sell' | null = null;
  let qty = 0;
  if (held > 0 && alpha < EXIT_ALPHA) {
    side = 'sell';
    qty = held;
  } else if (alpha >= ENTRY_ALPHA && held < MAX_HELD) {
    side = 'buy';
    qty = Math.min(SLICE_QTY, MAX_HELD - held);
  }
  if (!side || qty <= 0) return;

  const jitterMs = 18 + ((ctx.tick * 41) % 64);
  const fill = await ctx.market.trade(INSTRUMENT, side, qty, {
    orderKind: 'market',
    jitterMs,
    proxyRoute: route.hops,
  });
  if (!fill) return;
  await ctx.db.set(HELD_KEY, side === 'buy' ? held + fill.filledQty : held - fill.filledQty);
  ctx.log.info('shadow-signal slice filled', {
    instrument: fill.instrument,
    side: fill.side,
    qty: fill.filledQty,
    price: fill.avgPrice,
    jitterMs,
    proxyHops: route.hops.length,
    cluster: correlation.clusterId,
  });
});
`,
    },
    {
      path: '/scripts/grid.ts',
      action: 'replace',
      rationale:
        'Cool only Frankfurt/Reykjavik chassis that are actually throttled under a bounded spend, and staff posted SLAs only inside measured p99 and tok/s budgets with a db-backed cooldown.',
      content: `/**
 * GRID - thermal-first staffing for the shadow-training window.
 *
 * The Frankfurt chiller excursion is a signal, not a maintenance window: cool
 * only chassis that are actually throttled, and staff posted inference SLAs
 * only inside their measured p99 and tok/s budgets. Cooldown and spend live in
 * ctx.db so the fleet remembers across sandbox restarts.
 */
const COOLDOWN_TICKS = 6;
const COOLDOWN_KEY = 'grid.lastStaffTick';
const STAFFED_KEY = 'grid.staffed';
const MAX_STAFFED = 8;
const COOLING_KEY = 'grid.coolingSpend';
const COOLING_BUDGET = 3600;

ctx.events.on('tick', async () => {
  const spend = Number((await ctx.db.get(COOLING_KEY)) ?? 0);
  if (spend < COOLING_BUDGET) {
    const hot = ctx.grid
      .regions()
      .filter((r) => r.throttled && (r.id === 'eu-central-fra' || r.id === 'eu-north-rkv'))
      .sort((a, b) => b.tempC - a.tempC)[0];
    if (hot && hot.tempC > 84) {
      const upgraded = await ctx.audit.upgradeCooling(hot.id, 15, 1200);
      if (upgraded) {
        await ctx.db.set(COOLING_KEY, spend + 1200);
        ctx.log.warn('cooling upgraded on throttled chassis', { region: hot.id, tempC: hot.tempC });
      }
    }
  }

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

  const posted = all.filter((c) => c.status === 'posted' && !duplicates.has(c.id));
  for (const contract of posted) {
    const model = models.find((m) => m.id === contract.modelId);
    if (!model) continue;
    const regions = ctx.grid
      .regions()
      .filter((r) => r.revealed && !r.throttled && r.tempC < 76)
      .sort(
        (a, b) =>
          (a.id === 'eu-north-rkv' ? -1 : b.id === 'eu-north-rkv' ? 1 : 0) ||
          ctx.grid.fiberLatency(a.id, contract.regionId) - ctx.grid.fiberLatency(b.id, contract.regionId) ||
          a.powerPricePerMWh - b.powerPricePerMWh,
      );
    for (const region of regions) {
      const rtt = ctx.grid.fiberLatency(region.id, contract.regionId);
      const thermal = region.tempC > 80 ? (region.tempC - 80) * 1.5 : 0;
      const p99 = model.baseP99Ms + rtt / 2 + region.utilization * 35 + thermal;
      const toks = model.tokPerSec * region.throttleFactor * region.throttleFactor;
      if (p99 > contract.maxP99Ms - 3 || toks < contract.minTokPerSec * 1.1) continue;
      const pod = ctx.grid.pods(region.id).find((p) => p.online && p.freeVramGB >= model.vramGB);
      if (!pod) continue;
      const allocation = await ctx.sla.placeModel(model.id, { regionId: region.id, podId: pod.id, slaId: contract.id });
      if (!allocation) continue;
      await ctx.db.set(COOLDOWN_KEY, ctx.tick);
      await ctx.db.set(STAFFED_KEY, staffed + 1);
      ctx.log.info('SLA staffed on measured headroom', {
        contract: contract.id,
        model: model.id,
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
      path: '/scripts/verifier.ts',
      action: 'replace',
      rationale:
        'A frontier run nobody announced shows up first as a swarm that agrees with itself too easily: audit the lineage, trust only the five-replica lower bound and flush context when the replicas disagree.',
      content: `/**
 * VERIFIER - consensus + context hygiene for the shadow-training window.
 *
 * A frontier run nobody announced shows up first as a swarm that agrees with
 * itself too easily. Audit the lineage, then trust only the five-replica lower
 * bound; flush context when the replicas disagree or the self-report outruns
 * the measured bound.
 */
const REPLICAS = 5;
const SD_FLUSH_THRESHOLD = 0.04;
const GAP_FLUSH_THRESHOLD = 0.08;

ctx.hud.panel('verifier-consensus', {
  type: 'gauge',
  title: 'Verifier consensus lower bound',
  data: { value: 0, max: 1 },
});

ctx.events.on('tick', async () => {
  const audit = await ctx.data.audit();
  for (const node of audit.flagged) {
    const quarantined = await ctx.data.quarantine(node.id);
    ctx.log.warn('lineage node below purity floor', {
      vendor: node.id,
      purity: Number(node.purity.toFixed(3)),
      quarantined,
      tick: ctx.tick,
    });
  }

  const verifiers = ctx.agents.list().filter((agent) => agent.role === 'VERIFIER');
  for (const verifier of verifiers) {
    const consensus = await ctx.agents.consensus(verifier.id, REPLICAS);
    if (!consensus) continue;
    ctx.hud.update('verifier-consensus', { value: consensus.lowerBound, max: 1 });

    const gap = verifier.selfConfidence - consensus.lowerBound;
    if (consensus.sd > SD_FLUSH_THRESHOLD || gap > GAP_FLUSH_THRESHOLD) {
      const flushed = await ctx.agents.flushContext(verifier.id);
      ctx.log.info('verifier context flushed after disagreement', {
        agent: verifier.id,
        lowerBound: Number(consensus.lowerBound.toFixed(3)),
        sd: Number(consensus.sd.toFixed(3)),
        flushed,
      });
    }
  }
});
`,
    },
    {
      path: '/scripts/risk.ts',
      action: 'replace',
      rationale:
        'Treat the repricing as an information edge, not a permission slip: the drawdown guard is a hard stop, notional is capped as a fraction of equity and a parametric VaR budget trims the Kelly stake.',
      content: `/**
 * RISK - guarded fractional sizing for the shadow-training window.
 *
 * The unannounced-release repricing is an information edge, not a permission
 * slip: the drawdown guard is a hard stop, notional is capped as a fraction of
 * equity, and a parametric VaR budget trims the stake before any order leaves
 * the desk.
 */
const MAX_FRACTION = 0.05;
const MIN_EDGE = 0.05;
const MAX_NOTIONAL_FRACTION = 0.0006;
const MAX_QTY = 6;

ctx.events.on('tick', async () => {
  const instrument = ctx.market.instruments()[0];
  if (!instrument) return;
  const book = ctx.market.book(instrument.id);
  if (!book || book.midPrice <= 0) return;

  const guard = ctx.risk.drawdownGuard(0.12);
  if (guard.blocked) {
    ctx.log.warn('drawdown guard blocked sizing', { drawdown: guard.drawdown });
    return;
  }

  const edge = ctx.market.alpha(instrument.id);
  if (edge < MIN_EDGE) return;

  const winProb = Math.min(0.95, Math.max(0.05, 0.5 + edge));
  const netOdds = Math.max(0.05, Math.abs(instrument.fairValue - book.midPrice) / book.midPrice);
  const fraction = ctx.risk.fractionalKelly(winProb, netOdds, 0.5, MAX_FRACTION);
  if (fraction <= 0) return;
  const equity = ctx.risk.markToMarket();
  const notionalCap = equity * MAX_NOTIONAL_FRACTION;
  const varBudget = ctx.risk.varEstimate(notionalCap, 0.02, 0.95, 30);
  const budget = Math.min(equity * fraction, notionalCap, Math.max(0, notionalCap - varBudget));
  const qty = Math.min(MAX_QTY, Math.floor(budget / book.midPrice));
  if (qty <= 0) return;

  const fill = await ctx.market.trade(instrument.id, 'buy', qty, {
    orderKind: 'market',
    jitterMs: 25 + ((ctx.tick * 37) % 90),
  });
  if (fill) {
    ctx.log.info('guarded kelly slice filled', {
      instrument: fill.instrument,
      qty: fill.filledQty,
      price: fill.avgPrice,
      fraction,
      drawdown: guard.drawdown,
    });
  }
});
`,
    },
  ],
  expected_simlab_impact: {
    pnl_direction: 'positive',
    heat_direction: 'down',
    risk_notes:
      'The staffing patch is the PnL driver: posted SLAs are activated only when the measured p99 and tok/s budgets pass, so revenue is added without new breach exposure. The trader harvests the tap correlation and routes through a low-heat proxy before sending small, jittered slices capped at 24 units, so the repricing trade cannot grow into a directional bet. The verifier patch keeps the swarm honest with five-replica consensus, context flushing and lineage quarantine. The risk patch is strictly de-risking: hard drawdown stop at 12%, notional capped at 0.06% of equity, VaR-trimmed Kelly and a six-unit slice cap. Cooling spend is bounded at 3,600 USD total and fires only on a throttled Frankfurt/Reykjavik chassis; no other capital is spent on hardware.',
  },
};

export const crisis4ShadowTraining: ReplayRun = {
  id: 'crisis4-shadow-training',
  title: 'Shadow Training Signal',
  crisisId: 'crisis-4-shadow-training',
  targetTokens: CRISIS_DEFAULT_TOKENS['crisis-4-shadow-training'],
  directive,
  response,
  outputTokens: estimateTokens(JSON.stringify(response)),
};
