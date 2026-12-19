# SUBSTRATE · Phase 0 Architecture & Mathematics Specification

Status: **Phase 1 shipped** (pure engine + tests). Phases 2–6 specified below.

## 1. Invariants

1. `src/engine/**` is pure TypeScript. No React, no DOM, no `window`, no `localStorage`, no `fetch`, no unseeded randomness. Enforced by `tests/engine/purity.test.ts`.
2. Every stochastic decision flows through `src/engine/prng.ts` (`xoshiro128**`). Streams are derived from `(seed, tick, streamLabel)` via `rngFor`, so system call order cannot change outcomes.
3. `WorldState` is plain JSON data. The same object deep-clones into a Web Worker, a Node CLI, or IndexedDB.
4. One tick = one simulated minute. Four simulated hours = 240 ticks. Sim-Lab targets 200x (≈1.2 s wall clock).
5. `npm run typecheck`, `npm run test`, `npm run build` must be green before a slice is reported done.

## 2. Layering

```
src/engine/   pure simulation (this phase)
src/runtime/  sandboxed TS execution, ctx proxy, VFS, workers (Phase 2)
src/architect/SubQ Savant client, prompt ledger, PDFs, patch engine (Phase 3–4)
src/ui/       React tiling cyberdeck (Phase 5)
src/audio/    procedural Web Audio synth (Phase 6)
```

## 3. WorldState (canonical, in `src/engine/types.ts`)

```ts
interface WorldState {
  version: 1; seed: number; tick: number; startHour: number; era: EraId;
  player: PlayerState;                       // capital, positions, drawdown, guardrails, trade clock
  regions: Record<string, RegionState>;       // 6 hubs + hidden dark-fiber clusters
  slas: SlaContract[]; agents: Agent[];
  books: Record<string, OrderBook>; instruments: Record<string, InstrumentMeta>;
  rivals: Record<RivalId, RivalState>;        // 6 actors, ECHO-0 hidden
  audit: AuditState;                         // 3 heat vectors, honeypots, shells, last route
  lineage: LineageGraph;                     // supply-chain DAG
  relays: RelayNode[]; taps: RelayTap[]; exploits: Exploit[];
  osint: Record<string, CorpOsint>;
  events: LedgerEvent[]; eventSeq: number;    // bounded operational log
  flags: WorldFlags; metrics: MetricsSnapshot;
  ledger: LedgerFootprint;                   // target/generated tokens + digest
  prestige: PrestigeState; doctrine: Doctrine | null; ending: string | null;
}
```

Mutations happen only through engine functions or `PlayerAction` dispatch (`src/engine/world.ts`).

## 4. Tick order (determinism contract)

1. apply player actions
2. grid tariffs → power draw → thermals → throttling
3. SLA exchange posting
4. SLA compliance, revenue, breach clocks
5. agent drift
6. fiber tap sampling → ECHO-0 signal inputs
7. markets (era-scaled volatility)
8. rivals
9. audit heat, decay and enforcement
10. checksum forensics
11. exploit patch clocks
12. era advancement
13. metrics snapshot, `tick++`

## 5. Equations (as implemented)

**Diurnal spot power** (`grid.ts`), per region `r`, 15-minute settlement window `w = ⌊t/15⌋`:

```
hour    = (startHour + t/60 + tz(r)) mod 24
noise   = 2·u(r,w) − 1                       u ~ xoshiro(seed, w, "power:"+r)
price   = max(8, base(r) · (1 + amp(r)·sin(2π(hour−14)/24)) · (1 + 0.06·noise))
```

Bases ($/MWh): VA 48, FRA 62, TYO 71, RKV 19, SIN 66, GRU 34.

**Thermals** (`grid.ts`):

```
podDraw = wattsMax/1000 · (0.3 + 0.7 · util^1.6),  util = allocatedVRAM / vram
cool    = coolingKW · max(0.2, 1 − 0.012·(ambientC − 18))
dT      = (Σ podDraw − cool) / thermalMass
temp    = clamp(temp + dT, ambientC, 95)
throttle= temp > 82 ? max(0.35, 1 − 0.02·(temp − 82)) : 1
```

**Silent calibration drift** (`agents.ts`):

```
pressure = 0.0004·log2(1 + ctxTokens/1000)
         + 0.0016·(1 − feedPurity)
         + 0.0010·min(1, corporateThreat/100)·0.5
trueCal  −= pressure · (0.5 + model.driftSensitivity)
selfConf += 0.0004 · (1 − selfConf)
```

Consensus over `k` replicas samples `trueCal + N(0, 0.012 + 0.09·gap)²`, reports
`lowerBound = mean − 1.96·sd/√k`; `lowerBound < 0.5` quarantines the agent. The player-facing
calibration is `selfConfidence` unless a fresh consensus exists — that is what makes drift silent.

**Alpha decay** (`market.ts`): `alpha *= exp(−0.008)` per tick and `*= exp(−0.15·notional/bookDepth)` per trade.

**Fill slippage**: walk the opposite ladder, `avg = Σ px·qty / filled`,
`slipBps = side · (avg − mid)/mid · 10⁴`; Kestrel's front-run widens each level price by `frontRunBps`.

**Risk**: `kelly = clamp(((p(b+1) − 1)/b)·fraction, 0, maxFrac)`,
`VaR = z·σ·notional·√(horizon/60)`, drawdown guard compares `(peak − equity)/peak`.

**Audit heat** (`audit.ts`):

```
gridTarget = min(100, 0.5·avgUtil²·100 + 2.5·max(0, peakTemp − 80))
grid       = max(gridTarget, grid·0.97)
kyc        = max(0, kyc·0.995 − Σ shellDilution·0.02)
corp       = max(0, corp·0.995)
```

Enforcement: utility cooling cap at grid > 85, 5% account freeze at KYC > 90, red-team agent
quarantine at corporate threat > 90.

**Stealth route score**: `latency + 0.6·maxHeat·0.75^hops`, paths of ≤ 4 relays.
Attribution dilutes geometrically; latency accumulates linearly.

**SLA p99**: `model.baseP99 + rtt(serving, target)/2 + util·35 + thermalPenalty`.
Throughput: `model.tokPerSec · region.throttleFactor`.

**Fiber correlation**: Pearson r over the last 16 burst samples; a connected component of ≥ 3
tapped relays with pairwise r > 0.75 reveals one hidden dark-fiber cluster.

**Fuzzing**: `P(bypass) = 1 − exp(−flops/hardness)`; discovered bypasses carry a 240-tick patch clock.

## 6. `SubstrateContext` (`ctx.*`) contract inventory

Phase 2 ships the authoritative `src/runtime/sdk.d.ts`. Namespace surface:

```ts
ctx.grid      regions(), pods(), powerPrice(region), temperature(region), fiberLatency(a,b)
ctx.sla       contracts(), accept(contractId, allocationId), placeModel(modelId, region?, pod?)
ctx.agents    list(), consensus(agentId, replicas), flushContext(agentId), quarantine(agentId)
ctx.market    book(instrument), trade(instrument, side, qty, opts), instruments()
ctx.risk      fractionalKelly(p, b, fraction?), drawdownGuard(), varEstimate(notional, sigma)
ctx.data      lineage(), purity(nodeId), ingest(vendorId, agentId), poison(vendorId, intensity)
ctx.tap       relays(), attach(relayId), correlate(), samples(relayId)
ctx.exploit   fuzz(target, flops), open(), resolve(id, mode)
ctx.osint     corps(), employees(corpId), recruit(corpId, employeeId)
ctx.audit     heat(), honeypots(), auditVendor(vendorId), shells(), leaseShell(jur)
ctx.net       findLowestHeatRoute(from, to), route(from, to), relays()
ctx.comms     rivals(), message(rivalId, body), broadcastEcho()
ctx.db        get/set/delete/keys (transactional, namespaced)
ctx.events    on(event, handler), off, emit (reactive bus, zero polling loops)
ctx.hud       panel(id, spec), update(id, data)
ctx.repo      read(path), write(path, content), list()
ctx.log       info/warn/crit(message)
```

All methods are async where they touch the world; scripts run in `sandbox.worker.ts` behind a
`ctx` proxy with timeout, RAM/VRAM accounting and line-accurate diagnostics.

## 7. Stack & setup

- Vite + React 19 + TypeScript (strict) + Tailwind + Zustand for UI.
- Monaco for the IDE; Three.js topology with Canvas 2.5D fallback.
- `sucrase` for in-browser TS→JS (lightest deterministic option, no WASM path bugs on GitHub Pages).
- IndexedDB for saves; `pdf-lib` for procedural board decks.
- `vite.config.ts` uses `base: './'` for GitHub Pages/Vercel parity.
- Toolchain now installed: TypeScript 5, Vitest 5, tsx, @types/node.

Scripts:

```
npm run dev          # Vite UI
npm run build        # tsc -p tsconfig.build.json (engine artifact)
npm run typecheck    # tsc --noEmit
npm run test         # vitest run
npm run eval-context # headless 5-crisis benchmark (Phase 4)
```

## 8. Phase roadmap

| Phase | Scope | Status |
| --- | --- | --- |
| 0 | Spec + scaffold | shipped with Phase 1 |
| 1 | Pure deterministic engine, 7 systems, eras, presets, tests | **shipped** |
| 2 | `sdk.d.ts`, VFS, compiler, sandbox worker, `ctx.events`/`ctx.db`, profiler, 200x Sim-Lab worker, persistence | **shipped** |
| 3 | 200K–3.2M haystack, 5 multi-hop crises, PDF generator, 3-regime ablation arena | planned |
| 4 | SubQ Savant 1.4 client, 4-block prompt ledger, patch engine, 4 replays, CLI eval | **shipped** |
| 5 | Tiling cyberdeck UI, topology canvas, console, ledger modal, arena, Monaco, terminal, settings | **shipped** |
| 6 | Web Audio synth, dossier PNG, boot overlay, deploy verification, README | **shipped** |
