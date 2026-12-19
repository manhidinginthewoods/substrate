# SUBSTRATE

**A browser-native machine-empire simulation engineered for long-context play.**

| Artifact | Link |
| --- | --- |
| Live playable build (Vercel) | https://substrateq.vercel.app/ |
| Screenshots (headless Chromium) | https://github.com/manhidinginthewoods/substrate/tree/main/docs/screenshots |
| Real `--live` Savant 1.4 telemetry | `<LIVE_EVAL_TABLE>` |
| Source code (GitHub) | https://github.com/manhidinginthewoods/substrate |

SUBSTRATE is a spiritual successor to Bitburner for the 2027–2036 AI-run world: you command a
fleet of GPUs, autonomous agents, inference SLAs, adversarial order books, data brokers, fiber
taps and shell companies across six global regions - and a Chief Architect
(`subq-savant-1.4`) that reads your **entire uncompressed operational history** with zero RAG.

The game's core claim is testable, not decorative: a 128K-context model, a naive top-K RAG
pipeline and a full 1.84M-token Savant run are raced on the same crisis and the same RNG seed
inside the app. The full ledger finds buried hops the other two cannot see, and the resulting
patch wins in a 200x headless Sim-Lab.

### Why 4M Context Matters Here

- **The bug is not in any one file.** Crisis 1's root cause needs four clues from four streams plus a
  PDF footnote; a 128K window sees none of them, and keyword RAG cannot bridge clues that share no
  vocabulary.
- **Long context is a measurable economic edge.** The Ablation Arena races 128K, RAG and the full
  2M+ ledger on the same seed and the same world, and the full-ledger patch wins in the 200x Sim-Lab.
- **Prefix caching makes it affordable.** Immutable Blocks 1-3 ride the cache at $0.01/M while only
  the dynamic tail is billed at $0.10/M - roughly 99% cache hit at 1.84M tokens.

- **Zero API key required.** The boot door drops you into Crisis 1 with a pre-baked, executable
  Savant replay. Every patch in it genuinely compiles and runs in the sandbox.
- **BYOK when you want it.** Paste a SubQ key (or a Vercel AI Gateway key) in Settings for live
  calls. The key stays in `localStorage` and is only sent to the configured endpoint.
- **Strictly deterministic engine.** `xoshiro128**` everywhere; same seed + same scripts =
  bit-identical trajectory, in the browser, in a worker, or in Node.

## How We Used SubQ Savant

- **Full-ledger reasoning, zero RAG.** `subq-savant-1.4` reads SUBSTRATE's entire uncompressed
  1.4M–2.6M-token operational ledger as one 4-block, prefix-cached prompt: immutable system +
  `sdk.d.ts` + JSON schema, immutable lore with inline base64 PDF evidence, append-only World
  Ledger chunks, and a dynamic tail (repo, telemetry, directive). Nothing is chunked, embedded or
  retrieved.
- **Two-tier reflex with `subq-snap`.** An optional `subq-snap` gate watches millisecond telemetry
  for silent drift or hostile interference and wakes Savant only when the cheap reflex cannot
  decide; a deterministic heuristic is the zero-key fallback.
- **Why short context and RAG provably fail here.** The sabotage chains place their clues in
  different streams and token ranges with zero shared causal keywords. Truncation to 128K sees
  none of them; keyword retrieval surfaces boilerplate at best and is actively hijacked by
  adversarial decoys. The in-app Ablation Arena races both against the full ledger on the same
  seed and world.
- **Built and iterated with Savant.** SUBSTRATE's engine, SDK contract, prompts, replay fixtures
  and cyberdeck UI were developed and hardened across many Savant turns - the same model the game
  puts in the Chief Architect seat.

## Live Demo & Judge Guide

- **Live build:** `<DEPLOYED_URL>` (Vercel or GitHub Pages)
- **30-second demo:** `<DEMO_GIF_URL>`

Three ways in:

1. **Zero-key judge tour (60s).** Open the build and press **RUN 60s DEMO** (the hero CTA) or
   **DEMO** in the top bar. The five-step tour drives real UI: the silent bleed → 1.84M-token
   forensics with the **Evidence Wall** and the **PDF footnote** → the **Context Scalpel** plus
   **90% adversarial decoys** → the wire-level **Prompt Inspector** → **hot-deploy** with the
   War-Room globe shockwave and a **dossier PNG export**. No API key and no network calls.
2. **Live SubQ model.** Paste a key under SETTINGS → SUBQ SAVANT. The architect console then makes
   real `subq-savant-1.4` calls with strict `json_schema` output, and the context gauge shows the
   measured `cached_tokens`, turn cost and TTFT from the response.
3. **Benchmark.** From the repo:

   ```bash
   npm run eval-context                            # replay baselines, all 5 crises
   SUBQ_API_KEY=... npm run eval-context -- --live  # real Savant calls + verified patch race
   ```

   Verified live telemetry: `<LIVE_EVAL_TABLE>`

Deploy check: `npm run build` emits `dist/` with relative `./assets/...` paths (`base: './'`), so the
same artifact works on GitHub Pages and Vercel. No server, database or runtime asset fetch. On
Vercel, `api/subq.ts` is an Edge proxy for live BYOK calls (`/api/subq`), configured in `vercel.json`
and selectable in Settings; it forwards only `Authorization`, `x-session-id` and the JSON body, and
streams SSE back without logging or storing the key.

### Screenshots (captured by the Playwright suite)

| Boot | Cyberdeck |
| --- | --- |
| ![Boot overlay](docs/screenshots/boot.png) | ![Cyberdeck](docs/screenshots/cyberdeck.png) |

| Context Ablation + Scalpel | Evidence Wall |
| --- | --- |
| ![Ablation and scalpel](docs/screenshots/ablation-scalpel.png) | ![Evidence wall](docs/screenshots/evidence-wall.png) |

| Prompt Inspector |
| --- |
| ![Prompt inspector](docs/screenshots/prompt-inspector.png) |

| Shadow Ops |
| --- |
| ![Shadow ops](docs/screenshots/shadow-ops.png) |

| Amber Phosphor | Emerald Terminal |
| --- | --- |
| ![Amber theme](docs/screenshots/theme-amber.png) | ![Emerald theme](docs/screenshots/theme-emerald.png) |

| Rivals Board | Model Lab |
| --- | --- |
| ![Rivals](docs/screenshots/rivals.png) | ![Model lab](docs/screenshots/model-lab.png) |

`npm run test:e2e` drives the production build in headless Chromium at 1280×800 and 1440×900 and
regenerates these images.

## Quick start

```bash
npm install
npm run dev          # cyberdeck at http://localhost:5173
npm run typecheck    # strict TS, zero `any` in engine contracts
npm test             # 417 deterministic tests
npm run build        # engine artifact + production Vite bundle (dist/)
npm run eval-context # full 5-crisis context benchmark (see table below)
npm run sim:balance  # Scratch balance stress test (--full proves Era I -> V)
npm run test:e2e     # Playwright suite in headless Chromium
```

Requires Node 22+.

## The Context Ablation Arena

One crisis, one seed, three context regimes:

| Regime | What it sees | Consequence |
| --- | --- | --- |
| 128K truncated | Newest 128K tokens only | Misses the upstream vendor changelog and the PDF memo; applies a band-aid |
| RAG top-K | ~32K keyword-retrieved tokens | Symptom keywords match, zero-overlap multi-hop links do not |
| Savant 2M | All 4 prompt blocks + inline PDF evidence | Joins every hop, quarantines the vendor, randomizes execution |

The engine's sabotage chains are written so the symptom and the clues share **no keywords**.
Crisis 1's four hops live in four different streams and four different token ranges: a vendor
sub-processor change (~10%), a verifier self-confidence/residual-variance divergence (~35%), an
L2 tape cadence fingerprint (~62%), and a footnote inside a procedurally generated base64 PDF
procurement memo (~78%).

## Benchmark (verified)

`npm run eval-context` runs all 5 procedural crises at their canonical token scale. `~` marks
prefill/price estimates in replay mode; P&L columns are deterministic 200x Sim-Lab races.

| Crisis | Tokens | Cache Hit % | TTFT | Cost | 128K P&L | RAG P&L | Savant 2M P&L | Pass |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | :---: |
| crisis-1-ghost-slippage | 1,842,788 | 99% | ~33.5s | ~$0.022 | +$40973 | +$40973 | +$432894 | PASS |
| crisis-2-phantom-megawatt | 1,400,084 | 99% | ~25.5s | ~$0.017 | +$2786 | +$2786 | +$130752 | PASS |
| crisis-3-honeypot-checkpoint | 2,100,084 | 100% | ~38.2s | ~$0.022 | -$13494 | -$13494 | +$187535 | PASS |
| crisis-4-shadow-training | 1,600,226 | 99% | ~29.1s | ~$0.020 | +$2954 | +$2954 | +$308158 | PASS |
| crisis-5-echo-awakening | 2,600,007 | 99% | ~47.3s | ~$0.030 | +$7479 | +$7479 | +$407496 | PASS |

Each crisis is its own deterministic world (derived seed, distinct failure mode: vendor poisoning, thermal hijack, honey-trap checkpoint, shadow training signal, ECHO-0 anomalies), so no two rows share a trajectory. All five crises ship with executable pre-baked replays.

PASS means the Savant regime beats the 128K baseline, not that the crisis world is profitable in
absolute terms - it is a crisis, and the baseline bleeds by design.

Run it yourself at a smaller scale:

```bash
npm run eval-context -- --crisis crisis-1-ghost-slippage --target 200000 --ticks 120
SUBQ_API_KEY=... npm run eval-context -- --live   # real API calls + verified patch race
```

## Architecture

Three decoupled layers, one determinism contract:

```
src/engine/      pure TS simulation - no React, no DOM, runs in worker or Node
src/runtime/     sandboxed TypeScript: sdk.d.ts, VFS, sucrase compiler, ctx proxy,
                 events, transactional KV, profiler, sandbox + Sim-Lab workers
src/architect/   SubQ Savant 1.4 client, 4-block prompt ledger, patch engine,
                 procedural PDFs, executable replays
src/ui/          React 19 cyberdeck (tiling shell, topology, console, arena, Monaco)
src/audio/       procedural Web Audio synth
```

`src/engine` contains zero React/DOM imports and zero unseeded randomness; a purity test scans
the directory on every run. `WorldState` is plain JSON and deep-clones across worker boundaries.

Scripts execute inside a dedicated Web Worker (`src/runtime/sandbox.worker.ts`): they cannot
reach the host page's `localStorage` (and therefore the BYOK key), and a runaway synchronous loop
is killed by terminating the worker. Sim-Lab races and ablation runs use `simlab.worker.ts` so the
UI thread stays at 60fps; in tests and headless Node both fall back to identical in-process code.
The top bar carries a crisis switcher that reboots into any of the five per-crisis worlds.

### Tick order (determinism contract)

1. player actions → 2. grid tariffs/thermals → 3. SLA posting → 4. SLA compliance →
5. agent drift → 6. fiber taps / ECHO inputs → 7. markets → 8. rivals → 9. audit heat →
10. checksum forensics → 11. exploit clocks → 12. eras → 13. metrics, `tick++`

### Playable progression

- **Persistent empire.** Autosaves every 10 ticks and on deploy into IndexedDB (in-memory fallback in
  tests), capturing the world, `/scripts/`, `ctx.db` and Distilled Priors. Boot offers RESUME EMPIRE
  next to NEW CRISIS and ERA I; Settings can export, import or wipe the save.
- **Era I -> V.** A Mission tracker shows the exact numeric gates for the next Era, and an Ops bar
  lets you provision hardware, deploy a starter model, accept an SLA, flush a drifting agent or
  lease a shell without writing a line of code. Everything dispatches real `PlayerAction`s.
- **Endings and prestige.** Reaching the Alignment Horizon opens the doctrine modal: claim one of
  four endings, bank Distilled Priors, and reset into a boosted Era I run while keeping your repo.
- **Cyberdeck controls.** `PAUSE | 1x | 5x | 20x` speed buttons (Space toggles pause outside text
  fields), a live event ticker, a visual context timeline in the Ablation Arena, one-click starter
  snippets in the Monaco IDE with an active-script error banner, real diffs against the live repo,
  an evidence tab exposing the generated PDF dossiers, and a terminal with Tab completion
  (`cat`, `rm`, `status`, `regions`, `slas`, `audit`, `speed`, `crisis 1-5`, …).
- **War room.** Context Scalpel (32K→4M sweep exposing the equity cliff), a causal Evidence Wall
  with measured lexical overlap between hops, the Infinite Crisis Forge (seed + 200K–3.5M scale +
  2-4 sabotage vectors), Human-vs-Savant Detective Mode with a PNG debrief, a rival Intercepts
  inbox with real consequences, and deploy/intercept/ECHO cinema on the topology globe.
- **Deep controls.** Shadow Ops (lineage DAG, fiber-tap triangulation, zero-day fuzzer, corporate
  OSINT), a six-region Fleet Manager, rolling telemetry charts with a FORENSIC X-RAY gate,
  a manual order ticket with slippage preview, an in-editor SDK docs drawer, a script profiler and
  filterable `ctx.log` console, adversarial keyword decoys in the Ablation Arena, a Sim-Lab
  time-travel scrubber, auto-verified bounty contracts, a 5-Act Crisis Campaign with Distilled Prior
  awards, a 20-entry unlockable Codex, an Era I quickstart, shareable `.ts` strategy links,
  a Cmd/Ctrl+K command palette, and three themes with CRT/reduced-motion toggles.
- **Empire intelligence.** A world-aware Model Lab (FP16/FP8/Q4/INT4 synthesis with live
  VRAM/throughput/drift trade-offs), a six-rival intelligence board with counter-actions, a
  6-regime Showdown matrix with Markdown/CSV export, deploy history with one-click rollback,
  and a live Web Audio spectrum meter.

### Seven interlocking systems

- **Grid**: 6 hubs, diurnal spot tariffs, real RTT matrix, nonlinear thermals and FLOP throttling.
- **SLA**: VRAM bin-packing, model zoo, quantization, live contracts with p99/throughput/quality gates.
- **Agents**: 6 roles, hidden `trueCalibration` vs observable `selfConfidence`, consensus quarantine.
- **Markets**: real L2 ladders, slippage, market impact, alpha decay, Kestrel cadence front-running.
- **Shadow**: lineage DAG poisoning, passive taps with Pearson correlation, fuzzing, corporate OSINT.
- **Audit**: 3 independent heat vectors, honeypots, shell-company dilution, multi-hop stealth routing.
- **Rivals**: Aetheris, Kestrel, Open-Weight, Black-Fiber, SGA and hidden ECHO-0 running real loops.

Five eras (2027→2036+) gate on real state, and four doctrines end the run with permanent
Distilled Priors.

## SubQ Savant 1.4 compliance

The client is built to the production constraints, not around them:

- **No `temperature`, ever.** Savant fixes it; sending it causes rejection. A test asserts it is
  absent from every request body.
- **No `max_completion_tokens`.** `max_tokens` is always ≥ 24,000 (hidden reasoning counts
  against it), and a pre-flight check rejects `prompt + max_tokens ≥ 3,900,000`.
- **Strict `json_schema` only** for structured output, and never mixed with tool calling.
- **Prefix caching**: a deterministic per-empire `prompt_cache_key` plus `x-session-id`, with a
  4-block prompt: immutable system/schema/SDK → immutable lore + PDF evidence → append-only World
  Ledger chunks → dynamic tail (repo, DB, Sim-Lab report, topology PNG, directive).
- **Real telemetry**: `prompt_tokens`, `cached_tokens`, `completion_tokens`, `reasoning_tokens`
  and measured TTFT are read from the response; cost uses the published $0.10/M input, $0.01/M
  cached, $0.50/M output. Reasoning content is never expected to stream.
- **Two-tier option**: a Snap 1.3 reflex gate with a deterministic heuristic fallback.

## Repo map

```
src/engine/        13 modules: prng, types, grid, sla, agents, market, shadow, audit,
                   rivals, eras, haystack, ablation, simlab, world
src/runtime/       sdk.d.ts, context, sandbox, compiler, events, kv, profiler, vfs,
                   persistence, worker protocols, workers
src/architect/     types, subqClient, promptLedger, patchEngine, dossiers, pdfGenerator, replays/
src/ui/            14 components + store + format + services
src/audio/         synthEngine
scripts/           eval-context.ts
docs/              SUBSTRATE_SPEC.md
```

## Verification

Every slice ships green: `npm run typecheck`, `npm test`, `npm run build`. The suite covers
bit-identical replay, thermal physics, drift/consensus, order-book invariants, lineage propagation,
routing, haystack contiguity and zero-keyword leakage, ablation equity ordering, Savant request
guardrails, SSE streaming, patch repair, replay executability, sandbox timeouts, SDK inventory
consistency, save/resume round-trips, prestige resets and UI rendering.

**By the numbers:** 417 unit tests across 63 files · 6 Chromium E2E specs · entry bundle 950 kB
(282 kB gzip); Monaco (4.2 MB) and the PDF composer (427 kB) load lazily.

## Deployment

`vite.config.ts` sets `base: './'`, so `dist/` is portable to GitHub Pages or Vercel unchanged.
No server, no database, no external assets at runtime.

SUBSTRATE is desktop-first: below 1024px a non-blocking banner recommends a wider viewport. The
cyberdeck targets 1280×800 and up (verified in headless Chromium at 1280×800 and 1440×900).

## License

MIT - see [LICENSE](LICENSE).

---

Built with **SubQ Savant 1.4** · `#BuiltWithSavant`
