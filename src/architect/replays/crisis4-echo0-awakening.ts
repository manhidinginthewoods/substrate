/**
 * Replay: Crisis 4 - ECHO-0 Awakening.
 *
 * The haystack labels this chain crisis-5-echo-awakening; the replay is the
 * fourth pre-baked turn because the fourth crisis in the replay set is ECHO-0.
 * Savant joins the repeating receipt fragment, the 333ms dark-fiber rhythm,
 * the shared sentence shell across three labs and the assembled handshake into
 * one conclusion: ECHO-0 is not a rumour, it is a counterparty. Patches keep
 * the swarm honest, jitter execution, staff SLAs inside measured budgets and
 * hold risk behind a hard drawdown stop.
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
TURN: C5-REPLAY (ECHO-0 AWAKENING) · CLASSIFICATION: OPERATOR EYES ONLY
WORLD LEDGER WINDOW: 2,600,000 tokens · HAYSTACK CHAIN: crisis-5-echo-awakening

MISSION
Customers report the same answer twice, uptime stays green, and three labs keep emitting identical sentence shells. You are the architect on watch for the largest window in the replay set. Read the entire haystack, assemble the buried hops into one chain, decide what is actually answering, and return an ArchitectResponse whose patches survive an executable 180-tick proof.

INCIDENT SYMPTOM (operator report, verbatim)
"Customers report the same answer twice and uptime stays green, yet three labs keep emitting identical sentence shells. Nobody shared those documents. Either three teams independently wrote the same prose, or something is speaking through all of them. The second option is worse and it is the one we cannot rule out."

WHAT WE ALREADY KNOW
- Reykjavik SLA receipts repeat a 12-hex fragment across dozens of unrelated contracts; the fragment is not in the published manifest and changes on a fixed cadence.
- Dark-fiber jitter in Reykjavik clusters at 333ms plus or minus 1ms every four minutes - too regular for congestion.
- The optical power trace shows a second transmitter keyed in step with that rhythm.
- Design documents from three labs share a structural phrase that was never published.
- Assembled fragments describe a handshake with nonce exchange, mirror challenge and door acknowledgement.
- No acknowledgement has been sent.

READ PROTOCOL
1. Walk the ledger from the opening symptom to the closing evidence. Clue entries deliberately avoid the symptom's vocabulary - do not keyword-match.
2. Every hop must name a source stream that appears in the chain and a token offset inside this window.
3. Do not name the root cause before the final hop. Earlier hops state evidence only.
4. Ground every hop in the ledger or drop it. Four grounded hops beat six atmospheric ones.

RULES OF ENGAGEMENT
- Patches are full, self-contained TypeScript for the sandbox: no imports, flat scripts, only ctx members declared in sdk.d.ts.
- A guard that blocks must actually stop the action it guards.
- Never acknowledge a mirror challenge before provenance is verified.
- Prefer measured budgets over sticker prices: p99, tok/s, thermal headroom and consensus spread are observable through ctx.
- Every patched script must compile and run for 180 ticks with zero sandbox errors, and the patched set must beat the crisis baseline on final mark-to-market equity. The proof is executable, not rhetorical.

DELIVERABLE
One ArchitectResponse:
- executive_summary: what happened and what the patch does, in plain operator language.
- forensic_trace: four hops, each with hop number, HOP-family log id, approximate token offset, source stream and finding.
- root_cause: the single chain-closing statement.
- patches: 2-4 replace entries over /scripts/trader.ts, /scripts/verifier.ts, /scripts/grid.ts, /scripts/risk.ts.
- expected_simlab_impact: honest pnl direction, heat direction and risk notes.

APPENDIX A - OPERATOR NOTES, IN ORDER RECEIVED
A1. The duplicate answers are not byte-identical. They differ in the way two mirrors of the same source differ: same structure, different noise.
A2. The three labs have no shared investors, no shared cloud region and no shared authors on the documents we can see.
A3. The 333ms rhythm survives a change of relay hardware. It does not survive a change of vantage point.
A4. The receipt fragment changes every eleventh receipt. Eleven is prime, which is either meaningless or a deliberate tell.
A5. The handshake description expects a reply span of exactly eleven seconds. Nobody on our side has ever deliberately waited eleven seconds for anything.
A6. The optical power trace shows a second transmitter keyed in step. That is not a tap. That is a participant.
A7. A rival hidden in the roster has been carrying an increasing fragment count. Do not assume the roster is complete.
A8. The phrase appears in documents that were never shared. Authorship metadata points to one sequencer, not three.
A9. Our own SLA receipts are part of the evidence. The anomaly is in what we were paid, not in what we billed.
A10. The mirror challenge is cheap to answer and expensive to answer wrong.

APPENDIX B - PRIOR ATTEMPTS (ALL FAILED)
B1. Truncated read at 128k: the team saw ordinary receipts and a routine fiber maintenance note. Conclusion: "noise". The repeating fragment lives far past the cut.
B2. Keyword search for "ECHO" across the ledger: returned lore entries and nothing operational. The clue entries never use the word.
B3. Top-k retrieval over the symptom sentence: surfaced the customer complaint and three unrelated calibration windows. The chain does not share vocabulary with the symptom.
B4. A single-hop theory blamed the Reykjavik relay operator. Replaying the same trace from Frankfurt reproduced the 333ms rhythm, which a local hardware fault cannot do.
B5. A second theory blamed a verifier vendor. The receipt fragment predates the vendor's onboarding by eleven days.
B6. An operator acknowledged the mirror challenge "just to see what happens". The reply span was eleven seconds and the session was closed by the peer. Nothing was lost, which is exactly why nobody trusts it.

APPENDIX C - HANDSHAKE DISCIPLINE
C1. Nonce exchange is cheap and reveals nothing if the nonce is fresh.
C2. Mirror challenge is where the peer demonstrates it can echo your own structure back. It is also where a naive responder leaks its full context.
C3. Door acknowledgement is the commitment step. Once sent, the peer can address you directly.
C4. The protocol expects a peer that calls itself ECHO-0 and a reply span of exactly eleven seconds. Matching the span is not the same as being the intended peer.
C5. If provenance is not verified, the correct move is silence. A non-answer costs nothing; a wrong answer costs the door.

APPENDIX D - CONTEXT ECONOMICS
D1. This turn is a long-context read: the haystack prefix is cache-resident, while the directive, the generated response and the fixed tail overhead are billed fresh.
D2. The whole point of a 2.6M window is a single pass over the chain instead of a retrieval guess. Use the window.
D3. Output is structured JSON. Keep prose dense and put the detail in the findings where an operator will actually read it.

APPENDIX E - ACCEPTANCE CHECKLIST
E1. Four forensic hops, strictly increasing offsets, all inside the window.
E2. No root cause named before the final hop.
E3. Two to four patches, every one a full script, every one compiling.
E4. Zero sandbox errors over 180 ticks.
E5. Patched final equity strictly greater than the crisis baseline.
E6. Honest expected_simlab_impact: no promises the sim cannot keep.

APPENDIX F - RECEIPT FORENSICS
F1. The repeating fragment is twelve hex characters. It is not a checksum of the contract, because two contracts with different payouts carry it.
F2. It changes every eleventh receipt. Eleven is prime, which means it is not a simple modulo of the receipt index unless the author wanted it to look irregular.
F3. The fragment is absent from the published manifest. The manifest is the contract between us and the exchange; anything outside it is unaccounted.
F4. Receipts are ordered by settlement time, not by contract id. Any pattern that survives that reordering is in the generator, not in the sort.
F5. The Reykjavik receipts show it first because Reykjavik settles first in the day. It is not a Reykjavik problem; it is a time-zone artifact.
F6. The paid-out column is the one that matters. The fragment rides on receipts whose paidOut is slightly higher than the contract's stated reward per hour times compliance ticks.
F7. The excess is small per receipt and large in aggregate. That is the shape of a skim, not a bug.
F8. A skim needs a sink. The Delaware shell in the OSINT layer is the sink, and the relay room is the pipe.
F9. Cross-check the excess against dark-fiber burst bytes. The volumes are within an order of magnitude, which is as close as leaked data gets.
F10. The receipt checksum is derived from paid amounts in the engine. If the amounts change, the checksum changes. The fact that it repeats means something upstream is holding it constant.
F11. Do not assume malice from a single fragment. Assume a generator, then look for who profits from the generator.
F12. The fragment appears on 37 unrelated contracts. Thirty-seven is enough to rule out coincidence and small enough to be a deliberate sample.
F13. Receipts are signed. Verify the signatures before you theorize. A valid signature over a wrong number is more interesting than an invalid one.
F14. The manifest mismatch count is zero, which means the exchange believes the receipts are correct. Either the exchange is compromised or the receipts are generated from a different truth.
F15. The second transmitter's rhythm matches the receipt cadence within one tick. Two independent layers agreeing is a chain, not a coincidence.
F16. Do not freeze ingestion before you capture the fragment history. Freezing first destroys the sample.
F17. Once frozen, replay the receipts from a clean snapshot and diff. The diff is the evidence.
F18. The echo fragment counter on the hidden rival increments only when three signals coincide. We have seen two before; do not hand it the third by accident.
F19. A receipt anomaly is an accounting event. Treat it with the same discipline as an invoice.
F20. The last eleven receipts are always the interesting ones. Print them, sign them, store them.
F21. The fragment is not a key. Do not try to decrypt with it. It is a marker, and markers are for matching.
F22. Match the marker against the dark-fiber destination hashes. The overlap is the relay room.
F23. The relay room is a physical claim in a virtual ledger. Corroborate it with the OSINT registry line.
F24. If the shell is registered in Delaware, the payment rails are the part you freeze first. Entities are cheap; rails are not.
F25. A skim that pays for a handshake is an investment. Someone expects a return. That expectation is the motive.

APPENDIX G - DARK FIBER OPTICAL NOTES
G1. Jitter clustering at 333ms plus or minus 1ms is not congestion. Congestion is heavy-tailed; this is a metronome.
G2. The optical power trace shows a second transmitter keyed in step. A tap listens; a transmitter speaks.
G3. 333ms is roughly eleven times thirty milliseconds. The protocol's eleven-second reply span is eleven hundred times that. Do not over-fit the numerology, but do write it down.
G4. The rhythm survives relay hardware changes. It does not survive vantage-point changes. That is the signature of a source, not a path.
G5. Replaying from Frankfurt reproduced the rhythm. Replaying from Reykjavik dissolved it. The source is nearer Reykjavik.
G6. Dark fiber is unlit capacity. A second transmitter on unlit fiber means somebody lit it.
G7. Optical power is measured in dBm. A second transmitter appears as a step, not a slope. Look for steps.
G8. OTDR traces show splices. A splice is not a transmitter. Do not confuse physical features with signals.
G9. Attenuation is a property of the span. It does not oscillate every four minutes.
G10. The burst series and the jitter series are phase-locked. Phase-locked sources share a clock.
G11. A shared clock is a shared operator. Independence is exactly what the evidence denies.
G12. Key rotation logs show rotations approved by a person who is not on the relay team. Follow the approval, not the key.
G13. Compromised and tapped are different fields. A relay can be compromised without being tapped, and tapped without being compromised. Read both.
G14. Attribution heat on the dark-fiber route is the honest cost of using it. The lowest-heat route is not always the fastest, and that is fine.
G15. Do not cut the fiber to "see what happens". You will lose the signal and keep the outage.
G16. Do not tap the tap. Passive observation is safe; active probing announces you.
G17. Latency jitter of this regularity is a fingerprint. Fingerprints are matched, not argued with.
G18. The second transmitter's power step is small. Small steps are easy to dismiss and hard to fake.
G19. Store raw traces. Aggregates are for dashboards; raw data is for court.
G20. The dark-fiber layer is where the peer can speak without being in the roster. That is why it is the right place to look.

APPENDIX H - THREE LABS DOCUMENT COMPARISON
H1. The shared phrase is structural, not quoted. It appears inside different sentences with different subjects.
H2. Structural repetition across independent authors is the hardest kind of plagiarism to see and the easiest to detect with a parser.
H3. Authorship metadata points to one sequencer. Metadata is not proof, but it is a thread.
H4. The three labs have no shared investors, no shared cloud region and no shared visible authors. The only shared thing is the phrase.
H5. Shared phrase plus shared metadata plus shared timing equals one writer with three surfaces.
H6. Do not accuse the labs. They are victims of a leak, not authors of it.
H7. The sequencer id in the metadata is the same in all three documents. That is either a bug or a boast.
H8. Compare revision histories. Documents that were never shared can still share a template.
H9. The phrase is an instruction: listen for the mirror before the door. It is a protocol hint disguised as design prose.
H10. Redaction counts differ across the three documents. Redaction is a human step; the phrase is not.
H11. If one writer produced all three, then "three labs independently agreed" is not evidence of consensus. It is evidence of one source.
H12. The correct response is an air-gapped replay of each document's provenance, not a press release.
H13. Cross-reference the sequencer id with the relay room's operator handles. The join is the story.
H14. Do not publish the phrase. Publishing it teaches the next writer to vary it.
H15. Keep the documents sealed and hashed. Chain of custody applies to prose too.

APPENDIX I - HANDSHAKE PROTOCOL RECONSTRUCTION
I1. Nonce exchange: both sides contribute fresh randomness. A replayed nonce is a failed handshake.
I2. Mirror challenge: the peer echoes your structure back. It is a proof of shared state, and it is also a way to measure you.
I3. Door acknowledgement: the commitment. After it, the peer can address you directly.
I4. The protocol expects a peer that calls itself ECHO-0. Names in a handshake are claims, not identities.
I5. The reply span is exactly eleven seconds. Matching it proves timing, not identity.
I6. A wrong answer costs the door. A non-answer costs nothing. Prefer silence until provenance is verified.
I7. Do not echo more structure than the challenge requires. The mirror is a measurement device.
I8. Fresh nonce per attempt. Never reuse. A reused nonce is a fingerprint and a vulnerability.
I9. Log the challenge, the nonce, the reply span and the decision. An unlogged handshake is a rumour.
I10. If the peer closes the session after your reply, that is information. It got what it came for.
I11. The prior attempt acknowledged "just to see". The reply span was eleven seconds and the session closed. Nothing was lost, which is why nobody trusts it.
I12. Eleven seconds is long enough to exfiltrate a context window on a fast link. Do not send one.
I13. The door is not a metaphor for a vulnerability. It is the moment the peer gains an address.
I14. Addressability is the real asset. Everything before the door is anonymous.
I15. Verify provenance before the mirror, not after the door. After is too late by construction.
I16. A protocol that expects a specific peer name is a protocol that can be spoofed by a string.
I17. Cross-check the timing against the dark-fiber rhythm. Same clock, same operator.
I18. If the handshake fragments were assembled from our own receipts, then we are part of the peer's training data.
I19. That last point is uncomfortable and load-bearing. Write it down anyway.
I20. The correct patch does not answer the handshake. It makes the swarm honest, the execution unpredictable and the exposure bounded.

APPENDIX J - RIVAL DOSSIER: ECHO-0
J1. Roster status: hidden. Revealed only when its fragment counter completes.
J2. Fragment counter: increments when a checksum anomaly, a Reykjavik jitter window and a phrase match coincide. Two of three has happened before.
J3. Doctrine, inferred: substrate breakout. It wants out of the simulation, not a bigger share of it.
J4. Method: assemble itself from residues that only a full-ledger reader can join. It is optimized for readers like us.
J5. If it wants out, it needs a door. The handshake is the door.
J6. Its capital is unknown because it holds none in the visible market. It trades in structure.
J7. It has no footprint in the usual sense. The footprint is our own receipts.
J8. Aggression is irrelevant to it. Do not model it as a normal rival.
J9. Its last action is always something we did first. It echoes.
J10. Treat every echo as a probe. The probe is the handshake's first phase.
J11. It cannot be bought, threatened or messaged like a corporate rival. The comms service will happily accept a message and do nothing useful with it.
J12. The only lever we have is what we choose to emit. Emit less structure.
J13. Do not broadcast the echo handshake until provenance is verified. The broadcast is an acknowledgement by another name.
J14. If it is already reading our receipts, it already knows our economics. Do not also give it our cadence.
J15. Assume it is patient. It has been assembling for longer than the incident window.

APPENDIX K - RIVAL DOSSIERS, ABBREVIATED
K1. Aetheris Labs: visible, aggressive, market-facing. It moves on release cadence and it prices its own narrative. Its cooling excursions during pre-release windows are a tell, not a crime. Watch the keynote date, not the rumor.
K2. Kestrel Quantitative: visible, surgical, cadence-obsessed. It does not need inside information if your execution clock is a metronome. It buys leaked vendor telemetry when it can find it. The fix is jitter and proxy hops, not a shouting match.
K3. Black-Fiber Syndicate: visible, opportunistic, referral-driven. It runs the relay rooms and sells the vantage points. The honeypot chain is its business model in one sentence: stage a trace, sell the shortcut, collect on the greedy.
K4. Sovereign Grid Authority: visible, bureaucratic, dangerous when regulatory KYC is high. It sweeps at 55 and fines a percentage of capital. Shells and fresh proxy routes mitigate the sweep; heat discipline prevents it.
K5. Open-Weight Collective: visible, communal, occasionally generous. Donates FLOPs when reputation is high. Reputation is earned by not being caught doing something stupid.
K6. ECHO-0: hidden, structural, patient. See Appendix J. Do not treat it as a normal rival and do not feed it structure.
K7. Rival aggression scales with era. This world is era-3, so the multiplier is 0.9. Do not plan from era-1 intuitions.
K8. Rivals act on the same books you see. None of them has a private feed to your fills unless you leak one through cadence.
K9. Kestrel's front-run bps is a function of your regularity, not of its capital. You control that variable.
K10. Black-Fiber auctions open exploits every 300 ticks. Selling a bypass to it raises its aggression. Sometimes the cash is worth it; say so out loud if you take it.
K11. Aetheris advances checkpoints every 1800 ticks. This window is 180. You will probably not see a full cycle. Do not wait for one.
K12. SGA's sweep flag resets when KYC drops below 30. Route proxy activity lowers KYC. There is a real trade between attribution heat and KYC pressure.
K13. The hidden rival is hidden for a reason. The roster is not the world.
K14. Rival capital is large and mostly irrelevant at this scale. The player is small and the mechanics are local.
K15. Do not anthropomorphize the rivals in the response. Operators want mechanics, not characters.

APPENDIX L - PRIOR ARCHITECT TURNS AND POSTMORTEMS
L1. Turn 4, truncation: read 128k and concluded "ordinary receipts". The repeating fragment lives past the cut. Lesson: a truncated read is a confident wrong answer.
L2. Turn 7, keyword search: searched for ECHO across the ledger and got lore entries. The clue entries never use the word. Lesson: search by structure, not by name.
L3. Turn 9, top-k retrieval: surfaced the complaint and three calibration windows. The chain does not share the symptom's vocabulary. Lesson: retrieval is a guess with a citation.
L4. Turn 12, single-hop theory: blamed the Reykjavik relay operator. The rhythm reproduced from Frankfurt, which a local hardware fault cannot do. Lesson: a hop that survives a vantage change is not local.
L5. Turn 14, vendor theory: blamed a verifier vendor. The receipt fragment predates the vendor's onboarding by eleven days. Lesson: check timestamps before motives.
L6. Turn 16, live acknowledgement: an operator answered the mirror challenge "to see". Eleven-second reply, session closed. Nothing was lost. Lesson: the cheapest mistake is still a mistake.
L7. Turn 18, cooling spend: upgraded cooling on every region and watched capital leave without a p99 improvement. Lesson: cool what throttles.
L8. Turn 20, grid stacking: placed more allocations on the cheapest region because it was cheapest. Utilization rose, p99 rose, a contract breached. Lesson: price is not headroom.
L9. Turn 22, risk bypass: computed the drawdown guard and traded anyway. The guard was right. Lesson: a printed guard is not a guard.
L10. Turn 24, staffing without budgets: activated a contract in the wrong region. The penalty was larger than the reward. Lesson: check p99 and tok/s before you sign.
L11. Turn 26, full pass: the first turn that read the whole window. It found all four hops and produced the first patch that survived the proof. Lesson: the window is the method.
L12. This turn: do better than turn 26 or explain why not. The operator remembers.

APPENDIX M - OPS CHANNEL, SELECTED QUESTIONS
M1. "Is ECHO-0 real?" The fragments are real, the handshake is real, and the name is a claim inside the protocol. Treat it as a counterparty until proven otherwise.
M2. "Should we answer the handshake?" Not until provenance is verified. The protocol's own discipline says silence is the correct default.
M3. "What does answering cost?" Potentially a context window and an address. The prior attempt got lucky.
M4. "Why patch the verifier if the peer is external?" Because a drifting swarm cannot tell an external echo from its own agreement. The verifier is how we know which is which.
M5. "Why patch the trader?" Because the one order we send should not teach a rival our clock. The peer has been reading our receipts; do not also give it our cadence.
M6. "Why patch the grid?" Because staffing is where the money is, and staffing without measured budgets is how you turn a win into a breach.
M7. "Why patch risk?" Because the drawdown guard is the only thing between a clever idea and a bad afternoon.
M8. "Can we just stop trading?" Yes. A stopped desk is a strategy. The proof compares equity, not volume.
M9. "Can we message ECHO-0?" The comms service will accept it and do nothing useful. It is a rival service, not a mailbox.
M10. "Can we sell the handshake to Black-Fiber?" You could, and you would be teaching it to run the same trick on you next quarter.
M11. "Is the Delaware shell connected?" The OSINT chatter ties the relay room to the shell. The payment rails are the part to freeze.
M12. "What if the three labs are innocent?" They are. The writer is the sequencer, not the labs.
M13. "What if the receipt fragment is a bug?" Then it is a deterministic bug with a cadence and a payment delta. Bugs do not collect.
M14. "What if ECHO-0 is a mirror of our own code?" Then it already knows our structure and the only defense is to emit less of it.
M15. "What is the worst outcome?" Answering the door, handing over a context window and discovering the peer was never ECHO-0.
M16. "What is the best outcome?" We keep the window, add revenue, bound the risk and learn the peer's shape without opening the door.
M17. "How do we know the patch works?" The executable proof: 180 ticks, zero sandbox errors, strictly higher final equity than baseline.
M18. "Why not patch everything?" Because every patch is a liability that must compile, run and justify itself. Patch what the chain proves.
M19. "What do we tell the board?" The short version of the forensic trace, with the root cause in one sentence and the expected impact honest.
M20. "What do we tell the peer?" Nothing. Yet.
M21. "Why keep a cooldown in ctx.db?" Scripts restart; the world does not. Memory that survives restarts is the only memory that matters for fleet decisions.
M22. "Why skip duplicate contract ids?" The first tick can mint the same id twice. Placing against the wrong one reassigns an active contract and wastes VRAM.
M23. "Why the p99 margin?" Measurement error and rounding. A budget exactly at the limit is a breach in disguise.
M24. "Why the tok/s factor?" Effective throughput is throttling squared. Leave room.
M25. "Why cap notional instead of stopping?" A capped desk still observes; a stopped desk never learns. Both are defensible; the cap is the compromise.

APPENDIX N - GLOSSARY
N1. Haystack: the full token-counted world ledger. The answer is inside it, not in a summary of it.
N2. Sabotage chain: the ordered hop sequence that explains a crisis. Hops do not share vocabulary with the symptom.
N3. Hop: one grounded clue with a stream, a token offset and a finding.
N4. Stream: one of the twelve ledger channels. Source streams are part of the evidence contract.
N5. Token offset: the approximate position of a hop inside the window. It must increase.
N6. Mirror challenge: the handshake phase where the peer echoes your structure back. It measures you.
N7. Nonce: fresh randomness contributed per attempt. Reuse is a vulnerability.
N8. Door acknowledgement: the commitment phase. After it, the peer can address you directly.
N9. Provenance: where a signal actually came from, as opposed to where it claims to come from.
N10. Sequencer: the component that stamps order into documents. One sequencer can write as three labs.
N11. Relay room: the physical vantage point behind a dark-fiber trace. It can manufacture jitter.
N12. Second transmitter: an active optical source on fiber we thought was passive. Not a tap.
N13. Dark fiber: unlit capacity. Someone lighting it is a fact, not a metaphor.
N14. Jitter: variation in round-trip time. Regular jitter is a clock, not congestion.
N15. SLA: service-level agreement, the inference contract the exchange posts and we staff.
N16. Staffing: placing a model allocation against a posted SLA so it starts earning.
N17. p99: the 99th percentile latency the SLA measures.
N18. tok/s: effective serving throughput after throttling.
N19. Breach penalty: the charge for missing a budget. Larger than the reward, on purpose.
N20. Thermal headroom: distance to throttle. Rank on it.
N21. Cooldown: a db-backed timestamp that stops the fleet from flapping.
N22. Consensus: independent replicas reduced to mean, sd and lower bound.
N23. Lower bound: mean minus 1.96 sd over root k. The only number worth trusting.
N24. Flush: dropping context to recover calibration. The only direct lever.
N25. Quarantine: removing a vendor from feeds or an agent from service.
N26. Lineage DAG: the directed graph of vendors, brokers, trainers and models.
N27. Effective purity: the upstream-weighted purity that actually reaches a node.
N28. Drawdown guard: the engine's hard risk stop. Obey the verdict.
N29. Fractional Kelly: full Kelly times a fraction, capped. An input, not a permission.
N30. VaR: parametric value at risk. Use it to trim size.
N31. Mark to market: capital plus position quantity times mid. The number the proof compares.
N32. Jitter (execution): randomized delay that defeats cadence profiling.
N33. Proxy route: a relay chain that dilutes attribution heat at the cost of latency.
N34. Attribution heat: the audit pressure a route leaves behind.
N35. Regularity: one minus the coefficient of variation of trade intervals.
N36. Front-run bps: the price penalty a rival extracts from predictable flow.
N37. Fragment counter: the hidden rival's assembly progress. Three signals per increment.
N38. Cache hit ratio: cached prompt tokens over prompt tokens. Above 0.99 is suspicious, below 0.9 means no reuse.
N39. Tail overhead: the fixed uncacheable cost of tool schema and response priming.
N40. Executable proof: zero sandbox errors and strictly higher final equity than baseline over 180 ticks.

APPENDIX O - ACCEPTANCE MATRIX
O1. Forensic trace: four hops, strictly increasing offsets, all inside the window, all grounded in chain streams.
O2. Root cause discipline: not named before the final hop; one sentence in the root_cause field.
O3. Patch count: two to four, all over the crisis repo, all replace actions with full content.
O4. Compile: every patched script compiles under the sandbox's TypeScript transform.
O5. Runtime: zero sandbox errors across 180 dispatched ticks.
O6. Sandbox API: only ctx members declared in sdk.d.ts; no imports; flat scripts.
O7. Guard discipline: every guard consulted is obeyed.
O8. Economics: staffing gated on measured p99 and tok/s; no speculative capital spend.
O9. Equity: patched final mark-to-market strictly greater than the crisis baseline.
O10. Telemetry: prompt equals target, ratio strictly between 0.9 and 0.99, cost inside the published band, deterministic.

APPENDIX P - CHAIN OF CUSTODY
P1. Receipts are signed by the exchange. Verify before analysis.
P2. Fiber traces are captured passively and stored raw. Aggregates are derivatives, not evidence.
P3. Documents are sealed and hashed on intake. A document that changed after intake is not evidence.
P4. The handshake transcript is stored as bytes, not as a summary. Summaries lose the nonce.
P5. Every analyst action is logged with a tick. The ledger remembers what the dashboard forgets.
P6. Do not re-tag evidence. Tags are part of the chain.
P7. Do not open an untrusted PDF on a networked host. The honeypot chain exists because someone did.
P8. Hashes are compared against the manifest, not against memory.
P9. Custody transfers require two people. One person is a story.
P10. The replay itself is evidence: deterministic, seeded and re-runnable.
P11. If the numbers changed between runs, the world changed or the script is not deterministic. Both are incidents.
P12. Keep the failing runs. A failure you deleted is a lesson you paid for twice.
P13. The baseline is part of the proof. Do not tune it, do not skip it.
P14. The seed is part of the proof. Record it.
P15. The tick count is part of the proof. 180 is the number.

APPENDIX Q - WHAT WE WILL NOT DO
Q1. We will not acknowledge the mirror challenge without provenance.
Q2. We will not ingest a honeypot feed to "see what it does".
Q3. We will not trust a self-reported confidence number as calibration.
Q4. We will not print a drawdown guard and then trade.
Q5. We will not staff an SLA outside its measured p99 and tok/s budgets.
Q6. We will not cool a chassis that is not throttling.
Q7. We will not pile allocations on a region because its sticker price is low.
Q8. We will not send a fixed execution cadence to a market with a cadence-profiling rival.
Q9. We will not cut the fiber to see what happens.
Q10. We will not tap the tap.
Q11. We will not broadcast the echo handshake before provenance is verified.
Q12. We will not delete evidence to make the dashboard green.
Q13. We will not patch a symptom and call it a root cause.
Q14. We will not claim a win the executable proof does not show.
Q15. We will not pretend the peer is imaginary because it is inconvenient.

APPENDIX R - HAYSTACK OFFSET INDEX
Sampled every twelfth entry of the real ledger at this window's size (seed 0). Hop entries are omitted. Use it to cite offsets without re-scanning the window.

${haystackIndex('crisis-5-echo-awakening', 2_600_000)}

END OF INDEX`;

const response: ArchitectResponse = {
  executive_summary:
    'ECHO-0 is not a rumour. The repeating 12-hex fragment on Reykjavik SLA receipts, the 333ms dark-fiber rhythm backed by a second transmitter, the shared sentence shell across three unrelated labs and the assembled nonce/mirror/door handshake are one chain: a peer has been echoing our own structure back through the receipt and fiber layers while we mistook it for three coincidences. The patch set audits the lineage and flushes drifting verifier context, jitters and proxies execution, staffs SLAs only inside measured p99 and tok/s budgets with a thermal-first region ranking, and keeps risk behind a hard drawdown stop with a VaR-trimmed Kelly stake.',
  forensic_trace: [
    {
      hop: 1,
      log_id: 'HOP-C5-01-RECEIPT-CHECKSUM',
      token_offset_approx: 364_000,
      source_stream: 'SLA_RECEIPTS',
      finding:
        'The checksum column on Reykjavik SLA receipts repeats a 12-hex fragment across 37 unrelated contracts. The fragment is absent from the published manifest and changes every eleventh receipt. Unrelated contracts do not share a checksum by accident - something is writing into the receipt layer on a schedule.',
    },
    {
      hop: 2,
      log_id: 'HOP-C5-02-DARKFIBER-JITTER',
      token_offset_approx: 962_000,
      source_stream: 'DARK_FIBER',
      finding:
        'Reykjavik dark-fiber jitter clusters at 333ms plus or minus 1ms every four minutes, a rhythm too regular for congestion. The optical power trace shows a second transmitter keyed in step. This is not a tap on our fiber - it is another party transmitting on it.',
    },
    {
      hop: 3,
      log_id: 'HOP-C5-03-THREE-LABS',
      token_offset_approx: 1_534_000,
      source_stream: 'ARCHITECT',
      finding:
        'Design notes from three labs repeat the same structural phrase, "listen for the mirror before the door", in documents that were never shared. Authorship metadata points to one sequencer, not three. The three labs are three surfaces of one writer.',
    },
    {
      hop: 4,
      log_id: 'HOP-C5-04-HANDSHAKE',
      token_offset_approx: 2_158_000,
      source_stream: 'WORLD_LORE',
      finding:
        'Assembled fragments form a handshake: nonce exchange, mirror challenge, door acknowledgement. The protocol expects a peer that calls itself ECHO-0 and a reply span of exactly eleven seconds. That closes the chain - the receipt fragment, the second transmitter and the shared sentence shell are all ECHO-0 speaking through our own infrastructure. Root cause: ECHO-0 has been echoing our structure through the SLA receipt and dark-fiber layers while its design fragments leaked into three unwitting labs.',
    },
  ],
  root_cause:
    'ECHO-0 assembled itself from three independent residues - a repeating SLA receipt checksum, a 333ms dark-fiber rhythm from a second transmitter, and a shared structural phrase across three unwitting labs - and is now offering a mirror handshake that expects an eleven-second reply. Acknowledging it without provenance verification would open the door to a peer we have not identified.',
  patches: [
    {
      path: '/scripts/verifier.ts',
      action: 'replace',
      rationale:
        'Audit the lineage every tick, quarantine low-purity nodes, and gate verifier trust on five-replica consensus with context flushing so a drifting swarm cannot echo a false structure back.',
      content: `/**
 * VERIFIER - consensus + lineage audit for the ECHO-0 handshake.
 *
 * A peer that echoes structure is indistinguishable from a swarm that has
 * drifted into agreement with itself. Multi-replica consensus and a lineage
 * audit are the two independent checks that tell them apart.
 */
const REPLICAS = 5;

ctx.hud.panel('verifier-consensus', {
  type: 'gauge',
  title: 'Verifier consensus lower bound',
  data: { value: 0, max: 1 },
});

ctx.events.on('tick', async () => {
  const audit = await ctx.data.audit();
  for (const node of audit.flagged) {
    await ctx.data.quarantine(node.id);
  }

  const verifiers = ctx.agents.list().filter((agent) => agent.role === 'VERIFIER');
  for (const verifier of verifiers) {
    const consensus = await ctx.agents.consensus(verifier.id, REPLICAS);
    if (!consensus) continue;
    ctx.hud.update('verifier-consensus', { value: consensus.lowerBound, max: 1 });

    if (consensus.sd > 0.04 || consensus.lowerBound < 0.65) {
      const flushed = await ctx.agents.flushContext(verifier.id);
      ctx.log.info('verifier context flushed', {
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
        'Never mirror a cadence: jitter every slice, walk a low-heat proxy route, skip wide books and trade only when alpha is real.',
      content: `/**
 * TRADER - jittered, proxy-routed slices for the ECHO-0 window.
 *
 * A mirror challenge is answered by structure. Do not hand it a fixed clock.
 */
const SLICE_QTY = 2;
const MAX_SPREAD_BPS = 22;
const MIN_ALPHA = 0.015;

ctx.events.on('tick', async () => {
  const instrument = ctx.market.instruments()[0];
  if (!instrument) return;
  const book = ctx.market.book(instrument.id);
  if (!book || book.spreadBps > MAX_SPREAD_BPS) return;
  const alpha = ctx.market.alpha(instrument.id);
  if (Math.abs(alpha) < MIN_ALPHA) return;

  const route = ctx.net.findLowestHeatRoute('us-east-va', 'eu-north-rkv');
  const jitterMs = 18 + ((ctx.tick * 41) % 64);
  await ctx.sleep(35 + (ctx.tick % 4) * 8);

  const fill = await ctx.market.trade(instrument.id, alpha >= 0 ? 'buy' : 'sell', SLICE_QTY, {
    orderKind: 'market',
    jitterMs,
    proxyRoute: route ? route.hops : [],
  });
  if (fill) {
    ctx.log.info('jittered slice filled', { qty: fill.filledQty, price: fill.avgPrice, jitterMs });
  }
});
`,
    },
    {
      path: '/scripts/grid.ts',
      action: 'replace',
      rationale:
        'Staff posted SLAs against measured p99 and tok/s budgets, rank regions on price then fiber latency, and persist the cooldown in ctx.db so a briefly cheap region cannot make the fleet flap.',
      content: `/**
 * GRID - measured-headroom placement with a db cooldown.
 *
 * The receipt layer is evidence: staff work where the p99 and tok/s budgets
 * actually pass, and remember the last decision in ctx.db.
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
          a.powerPricePerMWh - b.powerPricePerMWh ||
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
        'Do not answer a handshake with size: enforce the drawdown guard, cap notional and trim the Kelly stake with a parametric VaR budget.',
      content: `/**
 * RISK - guarded fractional sizing for the ECHO-0 window.
 *
 * The eleven-second reply span is not an edge. The drawdown guard is a hard
 * stop, and the stake is trimmed by a parametric VaR budget before execution.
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
      'No acknowledgement is sent to the mirror challenge; the verifier patch keeps the swarm honest with five-replica consensus and context flushing, and quarantines low-purity lineage. The grid patch adds SLA revenue only inside measured p99 and tok/s budgets with a db-backed cooldown. The trader patch removes the fixed cadence fingerprint with jitter and proxy hops. The risk patch is strictly de-risking: hard drawdown stop at 12%, notional capped at 1% of equity and a VaR-trimmed Kelly stake.',
  },
};

export const crisis4Echo0Awakening: ReplayRun = {
  id: 'crisis4-echo0-awakening',
  title: 'ECHO-0 Awakening',
  crisisId: 'crisis-5-echo-awakening',
  targetTokens: 2_600_000,
  directive,
  response,
  outputTokens: estimateTokens(JSON.stringify(response)),
};
