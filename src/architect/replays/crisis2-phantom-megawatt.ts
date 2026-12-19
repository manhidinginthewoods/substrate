/**
 * Replay: Crisis 2 - Phantom Megawatt Leak.
 *
 * Savant reads the chiller curve, the one-byte firmware divergence, the
 * unscheduled 41ms micro-bursts and the covert fuzzing commit as one chain,
 * then patches the grid to rank on thermal headroom, cool only what is
 * actually hot, staff SLAs against measured p99 budgets, and keeps the risk
 * desk inside a VaR-capped Kelly stake.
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
TURN: C2-REPLAY · CLASSIFICATION: OPERATOR EYES ONLY
WORLD LEDGER WINDOW: 1,400,000 tokens · HAYSTACK CHAIN: crisis-2-phantom-megawatt

MISSION
Quarterly margin is slipping while power invoices climb, yet the dashboard shows half the racks stranded at low utilization. Two numbers cannot both be true. Read the whole ledger, reconcile the megawatts, and return an ArchitectResponse whose patches survive an executable 180-tick proof.

INCIDENT SYMPTOM (operator report, verbatim)
"Quarterly margin slips as power invoices climb, yet the dashboard shows half the racks stranded at low utilization. Either the meters are lying or the scheduler is. We are paying for electrons nobody admits to burning."

WHAT WE ALREADY KNOW
- The rented Virginia pod is the only chassis whose invoice diverges from its modeled draw.
- PUE on the dashboard is a modeled gauge, not a metered value.
- No maintenance window explains the delta.
- The scheduler ticket table is complete as far as anyone can tell, which is exactly the problem.

READ PROTOCOL
1. Walk the ledger from the opening symptom to the closing evidence. Clue entries do not reuse the symptom's vocabulary.
2. Every hop must name a source stream that appears in the chain and a token offset inside this window.
3. Do not name the root cause before the final hop; earlier hops are evidence only.
4. Ground every hop in the ledger or drop it.

RULES OF ENGAGEMENT
- Patches are full, self-contained TypeScript for the sandbox: no imports, flat scripts, only ctx members from sdk.d.ts.
- A guard that blocks must actually stop the action.
- Rank on measured headroom (temperature, p99, tok/s), never on sticker price alone.
- Every patched script must compile and run 180 ticks with zero sandbox errors, and the patched set must beat the crisis baseline on final mark-to-market equity.

DELIVERABLE
One ArchitectResponse: executive_summary, four-hop forensic_trace, root_cause, 2-4 replace patches over the crisis repo, and an honest expected_simlab_impact.

CONTEXT ECONOMICS
The haystack prefix is cache-resident this turn; the directive, response and fixed tail overhead are billed fresh. Use the full window in one pass - the chain is designed so that a truncated read sees only innocent hops.

APPENDIX A - METER RECONCILIATION, WORKED EXAMPLE
A1. Utility invoice for the rented Virginia pod, settlement window 14:00-15:00 UTC: 1,284.6 kWh metered against 1,132.9 kWh modeled at the observed duty cycle. Delta 151.7 kWh, or 13.4%, which is far outside the 2% meter tolerance.
A2. The modeled figure is not a meter. It is chiller duty times an assumed COP curve, and the COP curve is exactly the thing a fan-controller edit can flatter.
A3. The PUE gauge prints 1.11 because it consumes the modeled IT load. Feed a model a lie and it returns a confident lie with a decimal point.
A4. The invoice is the only number in the whole chain that someone actually sends us. Treat it as ground truth until disproven.
A5. Reconciliation rule: metered kWh minus modeled kWh, divided by modeled kWh, must land inside plus or minus 2%. Anything outside is an incident, not a rounding error.
A6. The delta is not constant. It scales with ambient temperature in the opposite direction from a real chiller: when it is cool outside, the gap grows. That is the signature of a fan curve that under-reports at low ambient.
A7. A real chiller consumes more when it is hot. Ours claims to consume less. The curve is inverted somewhere in firmware.
A8. Cross-check with the network burst series: 41ms bursts every 90 seconds pulling 2.3 kW. That is 2.3 kW times 41/90,000 of an hour per burst, times 40 bursts per hour, which is a small but non-zero energy line that the scheduler never bills.
A9. The arithmetic does not need to close exactly. It needs to point at one chassis, and it does.
A10. Do not model your way out of an invoice. If the meter and the model disagree, the meter wins and the model gets investigated.

APPENDIX B - POD INVENTORY AND INVOICE LINES
B1. us-east-va / h200-8x-blade / pod-va-07: invoice nominal, chiller curve nominal, no firmware divergence. Not implicated.
B2. us-east-va / h200-8x-blade / pod-va-12: the rented pod. Chiller curve departs by 6.8% at low ambient, fan-controller blob differs by one byte, network bursts present. Implicated.
B3. eu-central-fra / h200-8x-blade: invoice nominal, cool ambient, no bursts. Reference chassis.
B4. ap-east-tyo / h200-8x-blade: invoice slightly high but explained by ambient; no firmware divergence.
B5. eu-north-rkv / rtx-5090-dual: cheapest power in the fleet, coldest ambient, invoice below model. Keep it that way.
B6. ap-south-sin / h200-8x-blade: hot ambient, throttled during the afternoon window; that is physics, not fraud.
B7. sa-east-gru / rtx-5090-dual: invoice nominal; fiber is expensive, power is cheap.
B8. The rented pod has no maintenance window in the procurement ledger for the entire quarter. A firmware change without a maintenance window is not maintenance.
B9. The pod's VRAM allocation from the scheduler sums to 61% while the observed utilization sits near 75% during bursts. The missing 14% is the covert job.
B10. Idle silicon still burns roughly 30% of TDP. Do not confuse idle draw with the bursts; the bursts are on top.
B11. The pod network counter and the scheduler ticket table should agree to within one ticket. They do not.
B12. Every one of these lines is visible from the operator seat. None of them requires trusting a dashboard.

APPENDIX C - SCHEDULER TICKET RECONCILIATION
C1. Pull every ticket pinned to the pod for the window. Sort by start time, then by requested VRAM.
C2. Sum requested VRAM per second and compare with the pod network's burst envelope. The envelope has a period the tickets do not.
C3. The covert job does not appear in the ticket table at all. Its 41ms bursts are too short for the scheduler's 1-second sampling, which is exactly why the shape is 41ms.
C4. A workload that hides from the sampler is not a workload that does not exist. It is a workload that knows the sampler.
C5. Check the commit log for jobs pinned to the pod by pod id rather than by queue. A direct pin bypasses the queue's accounting.
C6. The commit is signed with a stale intern key. Stale keys are supposed to be revoked on offboarding; this one was not.
C7. The job writes results to an unlisted bucket. Unlisted buckets are not invisible; they are just not in the default listing.
C8. Reconcile bucket write volume against network egress. If the bucket is unlisted but the bytes are real, the egress meter still sees them.
C9. Do not delete the job before you capture its arguments. The arguments are the proof of who pinned it.
C10. Rotate the key, revoke the bucket, bill the workload back to the vendor account, and only then evict.

APPENDIX D - FIRMWARE PROVENANCE
D1. Golden image hash and observed hash differ by one byte in the fan-controller blob.
D2. The boot loader is clean. A clean boot loader is not a clean machine; the fan controller can lie after boot.
D3. Fan-controller firmware is usually signed as part of the BMC bundle. Check the bundle signature, not just the blob hash.
D4. A single-byte change is typical of a targeted patch, not corruption. Random corruption flips more than one byte and usually breaks the checksum entirely.
D5. Re-image from golden media rather than patching the diff. You do not know what else the image carries.
D6. After re-imaging, re-run the chiller curve against the model at low ambient. If the gap closes, the firmware was the cause.
D7. Keep the old image for forensics. The diff is evidence.
D8. Do not re-image while the covert job is running; capture its process table first.

APPENDIX E - PRIOR ATTEMPTS (ALL FAILED)
E1. Restarted the pod. The chiller gap returned within one settlement window. A reboot is not a re-image.
E2. Re-ran the PUE model with a higher COP assumption. The gauge got prettier and the invoice did not move.
E3. Blamed ambient weather. The gap grew when ambient dropped, which weather cannot explain.
E4. Blamed the utility meter. A second meter on the same feed agreed with the first.
E5. Blamed the scheduler's VRAM accounting. The accounting was right; the job was simply not in it.
E6. Moved more workload onto the pod because it looked cheap. That is the failure this replay exists to correct.

APPENDIX F - GLOSSARY
F1. PUE: power usage effectiveness, total facility power divided by IT power. A modeled PUE is an opinion.
F2. COP: coefficient of performance, cooling delivered per unit of electrical work. Inverted curves are a common firmware trick.
F3. Phantom load: draw that does real work but appears in no scheduler ticket.
F4. Micro-burst: a short, high-power spike that a coarse sampler misses. 41ms is below the 1-second sample.
F5. Golden image: the audited firmware baseline. Anything else is unproven.
F6. Thermal headroom: the gap between current temperature and throttle. The grid should rank on this, not on price.
F7. p99: the 99th percentile latency the SLA actually measures.
F8. tok/s: effective serving throughput after throttling. A throttled region multiplies the penalty twice.
F9. Staffing: placing a model allocation against a posted SLA so the contract can begin earning.
F10. Breach penalty: what the exchange charges when a staffed contract misses its budget. It is larger than the reward per hour, on purpose.
F11. Drawdown guard: the engine's hard risk stop. Printing it and ignoring it is the bug, not the guard.
F12. Fractional Kelly: full Kelly times a fraction, capped. It is an input, not a permission slip.
F13. VaR: parametric value at risk, z times sigma times notional times the square root of the horizon. Use it to trim size, not to justify it.
F14. Attribution heat: the audit pressure a route leaves behind. Proxy hops dilute it geometrically.
F15. Cooldown: a db-backed timestamp that stops the fleet from flapping between regions on a briefly cheap price.
F16. Settlement window: the utility's billing granularity. Compare meters inside one window or not at all.
F17. Fan curve: the mapping from temperature to fan duty. Invert it and the pod looks cooler the hotter it gets.
F18. Unlisted bucket: an object store namespace that is absent from default listings but still billed.
F19. Re-image: replace the firmware with golden media. Distinct from reboot, restart and reinstall.
F20. Executable proof: patched scripts run 180 ticks in the sandbox with zero errors and end with strictly more equity than the crisis baseline.

APPENDIX G - ACCEPTANCE CHECKLIST
G1. Four forensic hops, strictly increasing offsets, all inside the window.
G2. No root cause named before the final hop.
G3. Two to four patches, every one a complete script, every one compiling.
G4. Zero sandbox errors across 180 ticks.
G5. Patched final mark-to-market equity strictly greater than the crisis baseline.
G6. The drawdown guard, if consulted, is obeyed.
G7. Staffing is gated on measured p99 and tok/s budgets, never on price alone.
G8. Honest expected_simlab_impact with positive pnl, down heat, and real risk notes.

APPENDIX H - OPS CHANNEL, SELECTED QUESTIONS
H1. "Why not just turn the pod off?" You would lose the evidence and the workload. Capture, then evict.
H2. "Why not trust the PUE gauge?" Because it is a model fed by the thing under suspicion.
H3. "Why does a 41ms burst matter?" Because it repeats every 90 seconds for a whole quarter without a ticket.
H4. "Why cool only throttled chassis?" Because cooling spend is capital out the door; pay it when physics forces it.
H5. "Why staff SLAs at all?" Because an idle contract pays nothing and a well-placed one pays every compliant tick.
H6. "Why check p99 and tok/s before staffing?" Because a breach penalty is larger than the reward and one bad placement can wipe the gain.
H7. "Why keep a cooldown in ctx.db?" Because the sandbox restarts scripts, not the world; the fleet must remember its last move.
H8. "Why skip duplicate contract ids?" The exchange can mint the same id twice in the first tick; placing against the wrong one reassigns an already-active contract.
H9. "Why cap notional instead of stopping entirely?" A zero-size desk never learns; a capped desk cannot ruin the book.
H10. "Why jitter orders if we barely trade?" Because the one order you do send should not hand a rival a cadence sample.
H11. "What does winning look like?" The patched repo ends the 180-tick proof with more equity than the baseline and zero errors.
H12. "What does losing look like?" A prettier dashboard, a bigger invoice, and a patch that never ran.

APPENDIX I - HAYSTACK OFFSET INDEX
Sampled every twelfth entry of the real ledger at this window's size (seed 0). Hop entries are omitted. Use it to cite offsets without re-scanning the window.

${haystackIndex('crisis-2-phantom-megawatt', 1_400_000)}

END OF INDEX`;

const response: ArchitectResponse = {
  executive_summary:
    'The rented Virginia pod is running a covert fuzzing job that never appears in the scheduler: a one-byte fan-controller firmware divergence hides the extra draw from the PUE gauge, and the pod network shows 41ms bursts pulling 2.3 kW every 90 seconds. The patch set makes the grid thermal-first (cool only throttled chassis, staff SLAs only inside measured p99 and tok/s budgets), hardens verifier consensus with context flushing, and caps risk at a VaR-trimmed Kelly stake behind a real drawdown stop.',
  forensic_trace: [
    {
      hop: 1,
      log_id: 'HOP-C2-01-CHILLER-CURVE',
      token_offset_approx: 168_000,
      source_stream: 'GRID_TELEMETRY',
      finding:
        'The rented Virginia pod chiller departs from the modeled kWh-per-degree line by 6.8% at low ambient, while the PUE gauge still prints 1.11. The gauge is a model; the chiller is physics. Something is drawing power the model does not know about.',
    },
    {
      hop: 2,
      log_id: 'HOP-C2-02-FIRMWARE-BYTE',
      token_offset_approx: 532_000,
      source_stream: 'CHECKSUMS',
      finding:
        'Firmware hash on the rented pod differs from the golden image by exactly one byte - 9f3c...e21a versus 9f3c...e21b - and the mismatch sits in the fan-controller blob, not the boot loader. A one-byte fan change is how you make a hot pod look cool.',
    },
    {
      hop: 3,
      log_id: 'HOP-C2-03-MICROBURSTS',
      token_offset_approx: 798_000,
      source_stream: 'L2_TAPE',
      finding:
        'Periodic micro-bursts of exactly 41ms appear every 90 seconds on the pod network, each pulling 2.3 kW with no matching job scheduler ticket. The shape is a workload, not congestion: fixed duration, fixed period, fixed draw.',
    },
    {
      hop: 4,
      log_id: 'HOP-C2-04-COVERT-FUZZ',
      token_offset_approx: 1_134_000,
      source_stream: 'SCRIPT_REPO',
      finding:
        'A covert fuzzing job pinned to the pod hijacks roughly 14% of idle VRAM; the commit is signed with a stale intern key and writes results to an unlisted bucket. That closes the chain - the phantom megawatts are an unlogged fuzzing workload hidden behind a fan-controller firmware edit. Root cause: unreconciled pod draw from a covert job, masked by a tampered thermal gauge.',
    },
  ],
  root_cause:
    'A covert fuzzing job pinned to the rented Virginia pod consumed idle VRAM and 2.3 kW bursts outside the scheduler, while a one-byte fan-controller firmware divergence kept the thermal and PUE gauges from showing the draw; the grid then stacked more work on the chassis because it looked cheap on paper.',
  patches: [
    {
      path: '/scripts/grid.ts',
      action: 'replace',
      rationale:
        'Rank regions on thermal headroom plus power price, cool only chassis that are actually throttled, staff posted SLAs only when measured p99 and tok/s budgets pass, and persist the cooldown in ctx.db.',
      content: `/**
 * GRID - thermal-first placement with a db cooldown.
 *
 * The old build ranked on sticker power price and never consulted thermal
 * state, so the fleet piled onto a hot chassis because it looked cheap. This
 * build ranks on headroom, pays for cooling only when a chassis is throttled,
 * and only staffs an SLA inside its measured p99 and tok/s budgets.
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

  // Cooling is the cheapest megawatt: only pay when a chassis is actually hot.
  const hot = ctx.grid
    .regions()
    .filter((region) => region.revealed && region.throttled)
    .sort((a, b) => b.tempC - a.tempC)[0];
  if (hot) {
    const upgraded = await ctx.audit.upgradeCooling(hot.id, 10, 900);
    ctx.log.warn('cooling upgraded on throttled chassis', { region: hot.id, tempC: hot.tempC, upgraded });
  }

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
      .sort((a, b) => a.tempC + a.powerPricePerMWh * 0.2 - (b.tempC + b.powerPricePerMWh * 0.2));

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
      path: '/scripts/verifier.ts',
      action: 'replace',
      rationale:
        'Quarantine a verifier whose consensus lower bound collapses, flush context on disagreement, and never let a single self-report stand as calibration.',
      content: `/**
 * VERIFIER - consensus watchdog for thermal-tainted agents.
 *
 * A hot pod lies about its draw; a confident agent lies about its calibration.
 * Both are caught the same way: independent replicas and an honest lower bound.
 */
const REPLICAS = 5;

ctx.hud.panel('verifier-consensus', {
  type: 'gauge',
  title: 'Verifier consensus lower bound',
  data: { value: 0, max: 1 },
});

ctx.events.on('tick', async () => {
  const verifiers = ctx.agents.list().filter((agent) => agent.role === 'VERIFIER');
  for (const verifier of verifiers) {
    const consensus = await ctx.agents.consensus(verifier.id, REPLICAS);
    if (!consensus) continue;
    ctx.hud.update('verifier-consensus', { value: consensus.lowerBound, max: 1 });

    if (consensus.lowerBound < 0.6) {
      const quarantined = await ctx.agents.quarantine(verifier.id);
      ctx.log.warn('verifier quarantined on low consensus bound', {
        agent: verifier.id,
        lowerBound: Number(consensus.lowerBound.toFixed(3)),
        quarantined,
      });
      continue;
    }
    if (consensus.sd > 0.04) {
      const flushed = await ctx.agents.flushContext(verifier.id);
      ctx.log.info('verifier context flushed', { agent: verifier.id, sd: Number(consensus.sd.toFixed(3)), flushed });
    }
  }
});
`,
    },
    {
      path: '/scripts/risk.ts',
      action: 'replace',
      rationale:
        'Make the drawdown guard a hard stop, cap notional at a small fraction of equity and trim the Kelly stake with a parametric VaR budget.',
      content: `/**
 * RISK - guarded fractional sizing.
 *
 * The old build computed the drawdown guard and then traded anyway. This one
 * stops on the verdict, sizes with fractional Kelly and trims the stake with a
 * parametric VaR budget before any order leaves the desk.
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
      'Thermal-first ranking plus cooling only on throttled chassis removes the hot-chassis stacking that the old price-only grid created. SLA staffing is gated on measured p99 and tok/s budgets, so added revenue does not add breach exposure. The risk patch can only reduce exposure: the drawdown guard is a hard stop and the VaR budget trims size. Cooling spend is bounded at 900 USD per cooldown window and only fires when a chassis is actually throttled.',
  },
};

export const crisis2PhantomMegawatt: ReplayRun = {
  id: 'crisis2-phantom-megawatt',
  title: 'Phantom Megawatt Leak',
  crisisId: 'crisis-2-phantom-megawatt',
  targetTokens: 1_400_000,
  directive,
  response,
  outputTokens: estimateTokens(JSON.stringify(response)),
};
