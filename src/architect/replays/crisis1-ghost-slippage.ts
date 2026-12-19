/**
 * Replay: Crisis 1 - Ghost Slippage Bleeding.
 *
 * The pre-baked Savant 1.4 turn for the poisoned Tier-2 sub-processor chain:
 * lineage-audited verifier consensus, jittered proxy execution, Reykjavik
 * offload, and a risk desk that actually obeys its drawdown guard.
 */

import { estimateTokens } from '../types';
import type { ArchitectResponse } from '../types';
import type { CrisisId } from '../../engine/haystack';
import { generateWorldLedger } from '../../engine/haystack';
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
TURN: C1-REPLAY · CLASSIFICATION: OPERATOR EYES ONLY
WORLD LEDGER WINDOW: 1,842,610 tokens · HAYSTACK CHAIN: crisis-1-ghost-slippage

MISSION
Nu profit in the Virginia book is sliding while every dashboard reports clean execution and flat revenue per trade. You are the architect on watch. Read the full haystack, join the buried hops into one chain, and return a typed ArchitectResponse that both explains the bleed and patches the live /scripts repo.

INCIDENT SYMPTOM (operator report, verbatim)
"Net profit in the Virginia book keeps sliding while every dashboard reports clean execution and flat revenue per trade. The PnL curve is a staircase down and every gauge is green. We do not believe the gauges."

WHAT WE ALREADY KNOW
- The bleed is confined to the Virginia book; Reykjavik and Sao Paulo are flat.
- Execution latency, fill ratios and spread capture all look nominal.
- No single subsystem alarms. The suspicion is a multi-hop chain where each hop looks innocent alone.
- The verifier swarm reports high self-confidence throughout the window. That is not the same as being calibrated.

READ PROTOCOL
1. Walk the ledger from the opening symptom to the closing evidence. Do not keyword-match; the clue entries deliberately do not share vocabulary with the symptom.
2. Every hop you claim must name a source stream that actually appears in the chain and a token offset inside this window.
3. Do not name the root cause before the final hop. Earlier hops state evidence only.
4. If a hop cannot be grounded in the ledger, drop it. Four grounded hops beat six guesses.

RULES OF ENGAGEMENT
- Patches must be full, self-contained TypeScript for the sandbox: no imports, flat scripts, only ctx members declared in sdk.d.ts.
- Never print a guard's verdict and then ignore it. If a guard blocks, the script stops.
- Prefer measured budgets over sticker prices: p99, tok/s, thermal headroom and purity are all observable through ctx.
- Placeholder code is an automatic fail. Every patched script must compile and run for 180 ticks with zero sandbox errors.
- The patch is judged by the executable proof, not by the prose: patched scripts must beat the crisis baseline on final mark-to-market equity.

DELIVERABLE
Return exactly one ArchitectResponse:
- executive_summary: what happened and what the patch does, in plain operator language.
- forensic_trace: four hops, each with hop number, HOP-family log id, approximate token offset, source stream and finding.
- root_cause: the single chain-closing statement.
- patches: 2-4 replace entries over /scripts/trader.ts, /scripts/verifier.ts, /scripts/grid.ts, /scripts/risk.ts.
- expected_simlab_impact: honest pnl direction, heat direction and risk notes.

CONTEXT ECONOMICS
This turn is a long-context read: the haystack prefix is cache-resident, while the directive, the generated response and the fixed tail overhead are billed fresh. Keep the reasoning dense and the output structured - the whole point of the 1.8M window is that you can hold the chain in one pass instead of guessing from a truncated slice.

APPENDIX A - VENDOR LINEAGE WALK
A1. VektorFeed-Tier2 is a broker, not a source. It resells upstream composition, which means its changelog describes intent while its routing table describes reality.
A2. The routing table resolves order telemetry to Sable-Synthetic-v2 before the deprecation notice is signed. Timestamp order matters: notice after route.
A3. Sable-Synthetic-v2 is also a lineage node in our own graph. It sits upstream of VektorFeed with a weight of 0.55, which is more than half of Tier-2's composition.
A4. That edge was in the graph before the incident. Nobody added it; nobody looked at it either.
A5. Kestrel-Signal appears in the changelog as an unrelated vendor in the same ring. It is not unrelated. It is the buyer.
A6. Aegis-Guard is a model node downstream of the training pipeline. Its purity is only as good as the worst upstream feed, which is why the audit flags more than one node.
A7. Quarantining one vendor does not repair the graph; it removes the node from every agent's feed list so the drift stops getting new poison.
A8. Do not assume the first flagged node is the root. The DAG propagates taint, so a downstream node can look worse than its source.
A9. Effective purity is not a property of a node. It is a property of the whole upstream cone.
A10. The audit sets detected on flagged nodes and reports the worst one. Detected is not fixed. Quarantined is closer.
A11. A vendor that is detected but not quarantined still feeds agents that already subscribed. Detection is a dashboard; quarantine is a control.
A12. The verifier's feed list is the join key between the lineage graph and agent drift. If the poisoned vendor is in that list, the drift is explained.
A13. Sub-processor rotations are routine. Rotations without audit sign-off are not.
A14. The DPA reference in the changelog is real but the notice window is seven days against a route that is already live. Paper compliance, operational surprise.
A15. Mirror lag in the changelog is measured in seconds. The route change propagated faster than the mirror. That is why the changelog looks innocent.
A16. Billing meters in the changelog list tokens, seats, egress and gpu-min. The poisoned feed is billed as tokens, which is why nobody noticed the composition change.
A17. Auth scope expansion is the quiet tell. Order telemetry gained pdf:ingest and fiber:probe in the same ring.
A18. Region gates in the changelog are enabled for us-east-va and disabled for eu-north-rkv. That asymmetry is why the bleed is Virginia-only.
A19. Webhook HMAC retries look healthy. Healthy transport of a poisoned payload is still poisoned.
A20. The changelog contact is a pager, not a person. Escalate to a name before you trust the ack.
A21. Vendors rotate sub-processors for cost, not malice. The malice is on the buyer's side.
A22. A vendor is a supply chain, not a box. Draw the chain or you will patch the wrong box.
A23. The lineage graph has eight seeds and six edges. Small graphs hide big weights; 0.55 is a majority stake wearing a rounding error's clothes.
A24. Kahn topological order puts sources before consumers. Use it when reasoning about blame: early nodes can taint late ones, never the reverse.
A25. When in doubt, quarantine upstream-first. Downstream recovery is slow but monotone.
A26. Record the discoveredAtTick. It is the only timestamp that is ours.
A27. Re-audit after quarantine. The effective purity map changes when a node leaves the feed list.
A28. Do not re-ingest a quarantined vendor to "test" the fix. That is how you re-poison the swarm.
A29. The graph is JSON and deterministic. Same seed, same edges, same audit. Reproduce before you believe.
A30. The root cause is a relationship, not a component: a licensed sub-processor feeding a cadence-profiled execution path.

APPENDIX B - VERIFIER CALIBRATION FORENSICS
B1. selfConfidence is what an agent says about itself. trueCalibration is hidden. The gap between them is the thing that hurts you.
B2. A single checkpoint cannot distinguish drift from noise. Three windows can. Five replicas can.
B3. Consensus lower bound is mean minus 1.96 times sd over the square root of k. It is deliberately conservative, and that is the point.
B4. When replicas disagree, sd grows and the lower bound collapses even if the mean looks fine. That collapse is the alarm.
B5. The old verifier compared selfConfidence to the replicated mean at one instant. A confidently wrong agent passes that test forever.
B6. Quarantine is not punishment. It is a controlled environment where calibration recovers and context shrinks.
B7. Flushing context is the only direct recovery lever. Everything else is waiting.
B8. Context pressure is logarithmic in tokens, so a large context is not linearly worse - but it never gets better on its own while the agent is running.
B9. Poisoned feed share enters drift pressure linearly. Removing the feed is worth more than flushing twice.
B10. Rival injection enters through corporate threat. Heat management is calibration management.
B11. Model drift sensitivity differs: a nano-8b drifts faster than an apex-405b under the same pressure. Do not compare agents across models without saying so.
B12. reportedCalibration is self-report unless a fresh consensus exists. Freshness is 60 ticks. After that, the dashboard politely lies again.
B13. A consensus report is stored on the agent, so the next tick's self-report is already humbled by the last one. That is a feature.
B14. If lower bound is below 0.5, the engine quarantines the agent itself. Do not fight it; that is the correct outcome.
B15. Log the gap, the sd and the action. An unlogged flush is indistinguishable from a crash.

APPENDIX C - TAPE RECONSTRUCTION
C1. Sort fills by timestamp, then by aggressor. The anonymous counterparty is identifiable by when it steps, not by who it is.
C2. Two ticks ahead of every child order is not luck. It is a model with a clock.
C3. The 800ms cadence is the only invariant across slices of different size and side. Remove the cadence and the model loses its feature.
C4. Jitter is not randomness for its own sake. It removes the Fourier peak that a regularity model eats.
C5. Proxy hops dilute attribution geometrically: each hop multiplies heat by roughly 0.75 in the router's score. Latency rises linearly. Trade accordingly.
C6. Spread is a cost you can see. Front-run is a cost you cannot. Pay the visible one only when the alpha justifies it.
C7. Limit orders at mid never fill in a book that is not crossed. A "sophisticated" limit policy that never fills is a no-op with extra steps.
C8. Market orders fill but cross the spread. Size them down when the edge is small.
C9. Alpha decays with time and with your own notional. Trading your edge burns it.
C10. Alpha age matters. A stale edge is a museum piece, not a signal.
C11. Kestrel prices its front-run from observed regularity. If you never trade, regularity is undefined and the edge is zero. That is an acceptable outcome.
C12. Trade ticks are a ring buffer of 64. A rival only needs a few to fit a cadence.
C13. Slippage bps is signed by side. Compare like with like or you will misread a good buy as a bad sell.
C14. Levels consumed is a liquidity measure. A fill that eats six levels is not a size you can repeat.
C15. The tape does not care about your narrative. If the fills do not show it, it did not happen.

APPENDIX D - PROCUREMENT MEMO NOTES
D1. The memo is a leaked PDF, not a signed contract. Treat it as strong evidence, not proof.
D2. Footnote 14 is where the licensing language lives, because footnotes are where procurement hides the thing legal made them add.
D3. Kestrel licensing Sable-Synthetic-v2 webhooks closes the loop between the vendor swap and the tape pattern.
D4. Redactions in the memo remove names, not structure. Structure is enough.
D5. Page metadata lists authors who are not in the acknowledgements. Metadata is often the most honest part of a document.
D6. The memo's table totals do not reconcile on the first pass. They reconcile on the third. That is normal for leaked drafts.
D7. Cross-reference the DPA number in the memo with the changelog's sub-processor line. Same number, different stories.
D8. Do not subpoena the first name you find. Build the chain first; names without structure are how innocent people get blamed.
D9. The memo predates the incident window. The plan existed before the execution.
D10. A footnote is still evidence. Cite it exactly.

APPENDIX E - PRIOR ATTEMPTS (ALL FAILED)
E1. Restarted the verifier. Self-confidence came back higher. Nothing else changed.
E2. Increased consensus replicas from 3 to 5 without flushing. Lower bound moved, drift did not.
E3. Blocked one instrument. The bleed moved to the next instrument in the book.
E4. Reduced slice size. Kestrel still stepped two ticks ahead; size was never the feature.
E5. Added a spread filter. Fills dropped, front-run bps did not.
E6. Blamed the exchange. The exchange's own tape shows the counterparty, which is the point.
E7. Ignored the vendor because its SLA credits were fine. Credits are not purity.
E8. Traded more to "average out" the slippage. Averaging a cost is still paying it.
E9. Trusted the dashboard because every gauge was green. Green gauges are a design decision, not a measurement.
E10. Patched the symptom. The chain survived. This time, patch the chain.

APPENDIX F - GLOSSARY
F1. Haystack: the full token-counted world ledger. The answer is inside it, not in a summary of it.
F2. Sabotage chain: the ordered hop sequence that explains a crisis. Hops do not share vocabulary with the symptom.
F3. Hop: one grounded clue with a stream, a token offset and a finding.
F4. Sub-processor: an upstream vendor that a broker resells. It is a supply-chain edge, not a product.
F5. Lineage DAG: the directed graph of vendors, brokers, trainers and models. Purity flows along the edges.
F6. Effective purity: the purity that actually reaches a node after upstream weighting. It is almost always worse than the node's own number.
F7. Quarantine: removing a vendor from every agent feed list and marking it detected. A control, not a dashboard.
F8. Consensus: independent replica samples reduced to a mean, sd and lower bound. The lower bound is the only number worth trusting.
F9. Flush: dropping accumulated context to recover calibration. The only direct lever.
F10. Drift pressure: the per-tick decay from context, poisoned feeds and rival injection.
F11. Alpha: short-lived market edge. It decays with time and with traded notional.
F12. Jitter: randomized execution delay that defeats cadence profiling.
F13. Proxy route: a relay chain that dilutes attribution heat at the cost of latency.
F14. Regularity: one minus the coefficient of variation of trade intervals. High regularity means a predictable fingerprint.
F15. Front-run bps: the price penalty a rival extracts from your predictable flow.
F16. TWAP: time-weighted average price slicing. Good execution, terrible when the clock is fixed.
F17. Slippage bps: signed deviation of average fill price from mid.
F18. Drawdown guard: the engine's hard stop based on peak equity. Obey the verdict.
F19. Fractional Kelly: full Kelly times a fraction, capped at a maximum. An input, not a permission slip.
F20. VaR: parametric value at risk. Use it to trim size.
F21. Mark to market: capital plus position quantity times current mid. The number the proof compares.
F22. Staffing: placing a model allocation against a posted SLA so it starts earning.
F23. p99: the 99th percentile latency the SLA measures.
F24. tok/s: effective serving throughput after throttling.
F25. Breach penalty: the charge for missing an SLA budget. Bigger than the reward, on purpose.
F26. Thermal headroom: the distance to throttle. Rank on it.
F27. Cooldown: a db-backed timestamp that prevents fleet flapping.
F28. Proxy hop count: the number of relays in an execution route.
F29. Replay: a deterministic re-execution of the same seed and scripts. Same result every time.
F30. Executable proof: zero sandbox errors and strictly higher final equity than baseline over 180 ticks.

APPENDIX G - OPS CHANNEL, SELECTED QUESTIONS
G1. "Can we just stop trading?" Yes, and the proof still wins if staffing earns more than the stopped desk loses. A stopped desk is a valid strategy, not a surrender.
G2. "Why not maximize volume?" Volume is not edge. Every extra slice burns alpha and pays spread.
G3. "Why keep the trader at all?" Because a trader that never sends an order teaches you nothing. Keep it small, jittered and proxied.
G4. "Why not liquidate the position?" Some replays start with inventory. Selling into a thin book is its own cost. Size the decision.
G5. "Why audit lineage every tick?" Because the graph is small and the cost is one call. Drift does not wait for a cron job.
G6. "Why quarantine every flagged node?" Because a flagged node is below the purity floor by definition, and feeds are opt-in per agent. Removing them is cheap.
G7. "Why not ingest a clean vendor to compensate?" Because you have not audited it. Compensation is how you get poisoned twice.
G8. "Why staff contracts at all?" An unstressed contract pays nothing. A well-placed one pays every compliant tick.
G9. "Why the p99 margin of 3ms?" Measurement error. A budget that exactly equals the limit is a breach waiting for rounding.
G10. "Why the tok/s factor of 1.1?" Throttling is squared in the effective throughput. Leave room or lose the contract.
G11. "Why skip duplicate ids?" The exchange mints ids per tick and the bootstrap tick repeats. Placing against the wrong duplicate reassigns an active contract.
G12. "Why a db cooldown instead of a module variable?" Scripts can be re-instantiated; ctx.db survives. The fleet must remember across restarts.
G13. "Why prefer Reykjavik?" Coldest ambient, cheapest power, hydro-backed. For non-latency work it is the correct default.
G14. "Why cap staffing at eight?" VRAM is finite and utilization feeds p99. Eight is where the measured budget starts refusing more.
G15. "Why not cool everything?" Capital leaves the building. Cool what throttles.
G16. "Why enforce the drawdown guard if we barely trade?" Because the one tick it matters is the tick after a bad fill.
G17. "Why jitter a limit order?" Because the cadence is visible even when the fill is not.
G18. "Why log the guard's drawdown?" So the next operator can tell a stop from a crash.
G19. "What is the acceptance signal?" Four hops grounded, patches that compile, zero sandbox errors, strictly higher equity.
G20. "What is the failure signal?" A beautiful trace with a patch that never ran.

APPENDIX H - ACCEPTANCE CHECKLIST
H1. Four forensic hops, strictly increasing offsets, all inside the window.
H2. No root cause named before the final hop.
H3. Two to four patches, each a full script, each compiling.
H4. Zero sandbox errors over 180 ticks.
H5. Patched final mark-to-market equity strictly greater than the crisis baseline.
H6. Every guard consulted is obeyed.
H7. Staffing gated on measured p99 and tok/s budgets.
H8. Honest expected_simlab_impact: positive pnl, down heat, real risk notes.
H9. No placeholder code, no imports, no ctx member that is not in sdk.d.ts.
H10. The patch explains the bleed, not just the symptom.

APPENDIX I - EXECUTION POLICY DESIGN NOTES
I1. A fixed interval is a periodic signal. Periodic signals have peaks. Peaks are features.
I2. Jitter drawn from the tick is deterministic per replay and unpredictable to a model that does not know the tick. That is the correct trade: reproducible for us, opaque for them.
I3. Proxy route selection should prefer low attribution heat, not low latency. Latency is visible and cheap; attribution is invisible and expensive.
I4. Spread ceiling protects against the worst books. It is a filter, not a strategy.
I5. Alpha floor protects against trading noise. A small edge minus spread is a negative edge.
I6. Slice size should be small enough that the book refills between slices. Otherwise you are your own slippage.
I7. Never let a limit order at mid masquerade as execution. If it cannot fill, it is decoration.
I8. Log jitter and proxy hops with every fill. Execution provenance is part of the fill report.
I9. If the route is null, trade without proxy or not at all? Prefer not at all when attribution matters, and document the choice.
I10. The trader and the risk desk must not both size the same position. One owns execution, one owns exposure. Say which is which in the code.

APPENDIX J - CONTEXT ECONOMICS NOTES
J1. The haystack is the expensive part and it is cache-resident. The directive is small by comparison but it is billed fresh.
J2. The tail overhead is fixed: tool schema plus response priming. It is never cacheable.
J3. Output tokens cost five times input. Dense structured output is cheaper than a beautiful essay.
J4. A cache hit ratio above 0.99 is suspicious: it means the turn is doing almost no fresh work. A ratio below 0.9 means the prefix is not being reused at all.
J5. The ratio is a diagnostic, not a goal. The goal is one full pass over the chain.
J6. TTFT scales with prompt length in the prefill model. A 1.8M window is tens of seconds before the first token. Budget for it.
J7. Do not re-read the ledger in the response. Cite the hop and move on.
J8. Findings should be quotable. An operator will paste them into a ticket.
J9. Root cause is one statement, not a paragraph. If it needs a paragraph, the chain is not closed.
J10. The response is JSON. Every field is part of the contract; a missing field is a failed turn.

APPENDIX K - HAYSTACK OFFSET INDEX
Sampled every twelfth entry of the real ledger at this window's size (seed 0). Hop entries are omitted. Use it to cite offsets without re-scanning the window.

${haystackIndex('crisis-1-ghost-slippage', 1_842_610)}

END OF INDEX`;

const response: ArchitectResponse = {
  executive_summary:
    'VektorFeed-Tier2 rotated order telemetry onto a Sable-Synthetic-v2 sub-processor without an audit, which degraded the verifier while its self-report stayed high, and Kestrel front-ran the fixed 800ms TWAP clock. The patch set quarantines the tainted lineage, replaces self-reported confidence with five-replica consensus plus context flushing, randomizes the execution cadence behind a low-heat proxy, moves non-latency staffing to Reykjavik, and turns the drawdown guard into a hard stop.',
  forensic_trace: [
    {
      hop: 1,
      log_id: 'HOP-C1-01-SUBPROCESSOR',
      token_offset_approx: 184_261,
      source_stream: 'VENDOR_CHANGELOG',
      finding:
        'The Tier-2 changelog frames the change as a routine sub-processor rotation, but the order-telemetry routing table already resolves upstream to Sable-Synthetic-v2. The swap is live before the deprecation notice is signed - no audit sign-off, no canary ring.',
    },
    {
      hop: 2,
      log_id: 'HOP-C1-02-VERIFIER-CONFIDENCE',
      token_offset_approx: 644_914,
      source_stream: 'AGENT_CALIBRATION',
      finding:
        'VERIFIER-2 reports selfConfidence 0.94 while the cross-check residual variance drifts +1.9% across three consecutive windows. Its confidence interval no longer brackets the ensemble mean, so the one number the old verifier trusted is the one number that is lying.',
    },
    {
      hop: 3,
      log_id: 'HOP-C1-03-TWAP-FRONT-RUN',
      token_offset_approx: 1_142_418,
      source_stream: 'L2_TAPE',
      finding:
        'On PRED:AETHERIS_Q3_RELEASE an anonymous counterparty steps exactly two ticks ahead of every child order. The slices differ in size and side but share one property: a fixed 800ms clock. The cadence, not the strategy, is the fingerprint.',
    },
    {
      hop: 4,
      log_id: 'HOP-C1-04-PROCUREMENT-FOOTNOTE',
      token_offset_approx: 1_437_236,
      source_stream: 'PDF_DOSSIER',
      finding:
        'Leaked Aetheris/Kestrel procurement memo, footnote 14: Kestrel licensed Sable-Synthetic-v2 order-telemetry webhooks. That closes the loop - the vendor swap poisoned the verifier feed, and the predictable slice clock handed Kestrel the fill. Root cause: a poisoned Tier-2 sub-processor feeding a cadence-profiled execution path.',
    },
  ],
  root_cause:
    'VektorFeed-Tier2 silently routed order telemetry through a Sable-Synthetic-v2 sub-processor that Kestrel had licensed; the poisoned feed degraded verifier calibration while its self-confidence stayed high, and the fixed 800ms TWAP cadence let Kestrel front-run every slice.',
  patches: [
    {
      path: '/scripts/verifier.ts',
      action: 'replace',
      rationale:
        'Stop trusting self-reported confidence: audit the lineage, quarantine anything under the purity floor, run five-replica consensus and flush context when the swarm disagrees with itself.',
      content: `/**
 * VERIFIER - lineage-audited consensus.
 *
 * The old build trusted VERIFIER-2's self-confidence. This build audits the
 * data lineage first, quarantines any vendor under the purity floor, then runs
 * a five-replica consensus and flushes context whenever the swarm disagrees.
 */
const CONSENSUS_REPLICAS = 5;
const SD_FLUSH_THRESHOLD = 0.04;
const GAP_FLUSH_THRESHOLD = 0.08;

ctx.hud.panel('verifier-consensus', {
  type: 'gauge',
  title: 'Verifier consensus lower bound',
  data: { value: 0, max: 1 },
});

ctx.events.on('tick', async () => {
  const verifiers = ctx.agents.list().filter((agent) => agent.role === 'VERIFIER');
  if (verifiers.length === 0) return;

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

  for (const verifier of verifiers) {
    const consensus = await ctx.agents.consensus(verifier.id, CONSENSUS_REPLICAS);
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
      path: '/scripts/trader.ts',
      action: 'replace',
      rationale:
        'Kill the fixed cadence fingerprint: deterministic per-tick jitter, a lowest-heat proxy route, a spread ceiling and a small slice that only fires when alpha is real.',
      content: `/**
 * TRADER - jittered, proxy-routed slices.
 *
 * A fixed 800ms clock is a signature. The interval is drawn from the tick
 * (deterministic per replay), every execution walks a lowest-heat proxy route,
 * and wide books are left alone.
 */
const SLICE_QTY = 2;
const MAX_SPREAD_BPS = 25;
const MIN_ALPHA = 0.015;

ctx.events.on('tick', async () => {
  const instrument = ctx.market.instruments()[0];
  if (!instrument) return;
  const book = ctx.market.book(instrument.id);
  if (!book || book.spreadBps > MAX_SPREAD_BPS) return;
  const alpha = ctx.market.alpha(instrument.id);
  if (Math.abs(alpha) < MIN_ALPHA) return;

  const regions = ctx.grid.regions();
  const origin = regions[0];
  const destination = regions[regions.length - 1];
  const route = origin && destination ? ctx.net.findLowestHeatRoute(origin.id, destination.id) : null;

  const jitterMs = 15 + ((ctx.tick * 53) % 70);
  await ctx.sleep(40 + (ctx.tick % 5) * 7);

  const side = alpha >= 0 ? 'buy' : 'sell';
  const fill = await ctx.market.trade(instrument.id, side, SLICE_QTY, {
    orderKind: 'market',
    jitterMs,
    proxyRoute: route ? route.hops : [],
  });
  if (fill) {
    ctx.log.info('jittered proxy slice filled', {
      instrument: fill.instrument,
      side: fill.side,
      qty: fill.filledQty,
      price: fill.avgPrice,
      jitterMs,
      proxyHops: route ? route.hops.length : 0,
    });
  }
});
`,
    },
    {
      path: '/scripts/grid.ts',
      action: 'replace',
      rationale:
        'Rank on measured headroom instead of sticker price, staff posted SLAs only when p99 and tok/s budgets pass, prefer cold Reykjavik for non-latency work, and keep the cooldown in ctx.db.',
      content: `/**
 * GRID - measured-headroom placement with a db cooldown.
 *
 * The old build ranked regions on sticker power price and kept stacking
 * allocations on the hottest chassis. This build staffs a posted SLA only
 * when the measured p99 and tok/s budgets pass, prefers the cold Reykjavik hub
 * for non-latency work, and records its cooldown in ctx.db.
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
      .filter((region) => region.revealed && !region.throttled && region.tempC < 78)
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

      const pod = ctx.grid.pods(region.id).find((candidate) => candidate.online && candidate.freeVramGB >= model.vramGB);
      if (!pod) continue;

      const allocation = await ctx.sla.placeModel(model.id, { regionId: region.id, podId: pod.id, slaId: contract.id });
      if (!allocation) continue;

      await ctx.db.set(COOLDOWN_KEY, ctx.tick);
      await ctx.db.set(STAFFED_KEY, staffed + 1);
      ctx.log.info('SLA staffed on measured headroom', {
        contract: contract.id,
        model: model.id,
        region: region.id,
        tempC: Math.round(region.tempC),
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
        'Obey the drawdown guard instead of printing it, size with fractional Kelly and a parametric VaR budget, cap notional and jitter every order.',
      content: `/**
 * RISK - guarded fractional sizing.
 *
 * Kelly is an input, not a permission slip. The drawdown guard is a hard stop,
 * the notional is capped as a fraction of equity, and a parametric VaR budget
 * trims the stake before any order leaves the desk.
 */
const MAX_FRACTION = 0.12;
const MIN_EDGE = 0.06;
const MAX_NOTIONAL_FRACTION = 0.01;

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
      'The staffing patch is the PnL driver: it activates posted SLAs only when the measured p99 and tok/s budgets pass, so revenue is added without new breach exposure. The verifier patch removes the poisoned vendor from agent feeds and flushes drifting context; the trader patch cuts Kestrel front-run with jitter and proxy hops; the risk patch can only reduce exposure. Drawdown guard is a hard stop at 12%, and no script spends capital on speculative hardware.',
  },
};

export const crisis1GhostSlippage: ReplayRun = {
  id: 'crisis1-ghost-slippage',
  title: 'Ghost Slippage Bleeding',
  crisisId: 'crisis-1-ghost-slippage',
  targetTokens: 1_842_610,
  directive,
  response,
  outputTokens: estimateTokens(JSON.stringify(response)),
};
