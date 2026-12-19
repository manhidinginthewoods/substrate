#!/usr/bin/env tsx
/**
 * SUBSTRATE context benchmark.
 *
 *   npm run eval-context                      # all 5 crises, replay baselines
 *   npm run eval-context -- --crisis crisis-1-ghost-slippage
 *   npm run eval-context -- --target 200000    # smaller haystack for a fast run
 *   SUBQ_API_KEY=... npm run eval-context -- --live
 *
 * Without --live the benchmark uses the deterministic pre-baked replay
 * baselines: 128K truncation, naive top-K RAG, and the full-ledger Savant
 * fix, all raced through the real 200x headless Sim-Lab. With --live the
 * Savant column is produced by real, schema-constrained API calls whose
 * patches must compile and win in Sim-Lab before the row passes.
 */

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { runAblation } from '../src/engine/ablation';
import { CRISIS_DEFAULT_TOKENS } from '../src/engine/haystack';
import type { CrisisId } from '../src/engine/haystack';
import { createWorld, createCrisisWorld } from '../src/engine/world';
import { buildCrisisBundle } from '../src/architect/dossiers';
import { listReplays, replayTelemetry } from '../src/architect/replays';
import { assembleArchitectPrompt } from '../src/architect/promptAssembly';
import { createSubqClient } from '../src/architect/subqClient';
import { applyPatches, parseArchitectResponse, verifyInSimlab } from '../src/architect/patchEngine';
import { ARCHITECT_RESPONSE_SCHEMA, computeTurnCost, emptyUsage } from '../src/architect/types';
import type { ArchitectResponse, TokenUsage } from '../src/architect/types';
import { CRISIS_SCRIPTS, createVfs } from '../src/runtime/vfs';

const ALL_CRISES = Object.keys(CRISIS_DEFAULT_TOKENS) as CrisisId[];

interface CliArgs {
  crisis?: CrisisId;
  target?: number;
  live: boolean;
  seed: number;
  ticks: number;
  help: boolean;
}

function parseArgs(argv: string[]): CliArgs {
  const args: CliArgs = { live: false, seed: 42, ticks: 240, help: false };
  for (let i = 0; i < argv.length; i += 1) {
    const flag = argv[i];
    switch (flag) {
      case '--crisis': {
        const value = argv[i + 1];
        if (!value || !ALL_CRISES.includes(value as CrisisId)) {
          throw new Error(`--crisis must be one of: ${ALL_CRISES.join(', ')}`);
        }
        args.crisis = value as CrisisId;
        i += 1;
        break;
      }
      case '--target': {
        const value = Number(argv[i + 1]);
        if (!Number.isFinite(value) || value < 10_000) throw new Error('--target must be a number >= 10000');
        args.target = Math.floor(value);
        i += 1;
        break;
      }
      case '--seed': {
        const value = Number(argv[i + 1]);
        if (!Number.isFinite(value)) throw new Error('--seed must be a number');
        args.seed = Math.floor(value);
        i += 1;
        break;
      }
      case '--ticks': {
        const value = Number(argv[i + 1]);
        if (!Number.isFinite(value) || value < 10) throw new Error('--ticks must be a number >= 10');
        args.ticks = Math.floor(value);
        i += 1;
        break;
      }
      case '--live':
        args.live = true;
        break;
      case '--help':
      case '-h':
        args.help = true;
        break;
      default:
        throw new Error(`Unknown flag: ${flag}`);
    }
  }
  return args;
}

function money(value: number): string {
  const sign = value < 0 ? '-' : '+';
  return `${sign}$${Math.abs(value).toFixed(0)}`;
}

function pct(value: number): string {
  return `${(value * 100).toFixed(0)}%`;
}

function seconds(ms: number): string {
  return ms >= 1000 ? `${(ms / 1000).toFixed(1)}s` : `${ms.toFixed(0)}ms`;
}

interface Row {
  crisis: string;
  tokens: number;
  cacheHit: string;
  ttft: string;
  cost: string;
  truncatedPnl: number;
  ragPnl: number;
  savantPnl: number;
  pass: boolean;
}

function renderTable(rows: Row[]): string {
  const header =
    '| Crisis | Tokens | Cache Hit % | TTFT | Cost | 128K P&L | RAG P&L | Savant 2M P&L | Pass |\n' +
    '| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | :---: |';
  const body = rows
    .map(
      (r) =>
        `| ${r.crisis} | ${r.tokens.toLocaleString('en-US')} | ${r.cacheHit} | ${r.ttft} | ${r.cost} | ${money(r.truncatedPnl)} | ${money(r.ragPnl)} | ${money(r.savantPnl)} | ${r.pass ? 'PASS' : 'FAIL'} |`,
    )
    .join('\n');
  return `${header}\n${body}`;
}

/** Prefill/price model for replay rows (no live telemetry available). */
function estimateReplayTurn(promptTokens: number, outputTokens: number): { usage: TokenUsage; ttftMs: number } {
  const uncached = Math.min(promptTokens, 4096 + outputTokens);
  const cached = Math.max(0, promptTokens - uncached);
  return {
    usage: {
      prompt_tokens: promptTokens,
      completion_tokens: outputTokens,
      prompt_tokens_details: { cached_tokens: cached },
    },
    ttftMs: 42 + promptTokens / 55,
  };
}

async function replayRow(crisisId: CrisisId, args: CliArgs): Promise<Row> {
  const result = runAblation({
    seed: args.seed,
    crisisId,
    ...(args.target !== undefined ? { targetTokens: args.target } : {}),
    ticks: args.ticks,
  });
  const byRegime = new Map(result.runs.map((r) => [r.regime, r]));
  const truncated = byRegime.get('truncated-128k');
  const rag = byRegime.get('rag-topk');
  const full = byRegime.get('full-ledger');

  const replay = listReplays().find((r) => r.crisisId === crisisId);
  // Pre-baked telemetry only applies when this run is actually at that replay's scale.
  const telemetryFits =
    replay !== undefined &&
    args.target === undefined &&
    Math.abs(result.ledgerTokens - replay.targetTokens) / replay.targetTokens < 0.02;
  const telemetry = telemetryFits && replay
    ? replayTelemetry(replay)
    : (() => {
        const est = estimateReplayTurn(result.ledgerTokens, 1200);
        return {
          cacheHitRatio: (est.usage.prompt_tokens_details?.cached_tokens ?? 0) / est.usage.prompt_tokens,
          costUsd: computeTurnCost(est.usage),
          ttftEstimateMs: est.ttftMs,
        };
      })();

  // The Savant column runs the actual pre-baked answer: patches must compile,
  // then the patched repo must win in the 200x Sim-Lab.
  let savantPnl = full?.report.pnlDelta ?? 0;
  let pass =
    full !== undefined &&
    truncated !== undefined &&
    full.hopsFound === result.hopsTotal &&
    full.compilePass &&
    full.finalEquity > truncated.finalEquity;
  if (replay) {
    const applied = applyPatches(createVfs(CRISIS_SCRIPTS), replay.response.patches);
    if (!applied.ok) {
      savantPnl = 0;
      pass = false;
    } else {
      const world = createCrisisWorld(args.seed, crisisId);
      const gate = await verifyInSimlab(world, CRISIS_SCRIPTS, applied.vfs.snapshot(), args.ticks);
      savantPnl = gate.candidate.pnlDelta;
      pass = gate.pass;
    }
  }

  return {
    crisis: crisisId,
    tokens: result.ledgerTokens,
    cacheHit: pct(telemetry.cacheHitRatio),
    ttft: `~${seconds(telemetry.ttftEstimateMs)}`,
    cost: `~$${telemetry.costUsd.toFixed(3)}`,
    truncatedPnl: truncated?.report.pnlDelta ?? 0,
    ragPnl: rag?.report.pnlDelta ?? 0,
    savantPnl,
    pass,
  };
}

function readSdkContract(): string {
  return readFileSync(fileURLToPath(new URL('../src/runtime/sdk.d.ts', import.meta.url)), 'utf8');
}

async function buildLiveLedger(crisisId: CrisisId, args: CliArgs) {
  const bundle = await buildCrisisBundle({
    seed: args.seed,
    crisisId,
    ...(args.target !== undefined ? { targetTokens: args.target } : {}),
  });
  const ledger = await assembleArchitectPrompt({
    worldSeed: args.seed,
    ledger: bundle.ledger,
    vfs: createVfs(CRISIS_SCRIPTS),
    directive: `Diagnose ${crisisId}. Find every buried hop. Patch the repo so Sim-Lab equity recovers.`,
    sdkContract: readSdkContract(),
  });
  return { bundle, ledger };
}

function addUsage(a: TokenUsage, b: TokenUsage): TokenUsage {
  return {
    prompt_tokens: a.prompt_tokens + b.prompt_tokens,
    completion_tokens: a.completion_tokens + b.completion_tokens,
    prompt_tokens_details: {
      cached_tokens: (a.prompt_tokens_details?.cached_tokens ?? 0) + (b.prompt_tokens_details?.cached_tokens ?? 0),
    },
  };
}

async function liveRow(crisisId: CrisisId, args: CliArgs, apiKey: string): Promise<Row> {
  // Head-to-head baselines still run so the live row shows the real delta.
  const baseline = runAblation({
    seed: args.seed,
    crisisId,
    ...(args.target !== undefined ? { targetTokens: args.target } : {}),
    ticks: args.ticks,
  });
  const baselineByRegime = new Map(baseline.runs.map((r) => [r.regime, r]));
  const truncatedPnl = baselineByRegime.get('truncated-128k')?.report.pnlDelta ?? 0;
  const ragPnl = baselineByRegime.get('rag-topk')?.report.pnlDelta ?? 0;

  const { bundle, ledger } = await buildLiveLedger(crisisId, args);
  const client = createSubqClient({ apiKey, sessionId: `eval-${args.seed}` });
  client.preflight(ledger.stats().promptTokens, 24_000);
  const firstCompletion = await client.complete({
    messages: ledger.build(),
    jsonSchema: ARCHITECT_RESPONSE_SCHEMA,
    maxTokens: 24_000,
    promptCacheKey: ledger.cacheKey,
  });
  let usage: TokenUsage = firstCompletion.usage;
  const response = parseArchitectResponse(firstCompletion.content);
  console.error(
    `[live] usage prompt=${firstCompletion.usage.prompt_tokens} cached=${firstCompletion.usage.prompt_tokens_details?.cached_tokens ?? 0} completion=${firstCompletion.usage.completion_tokens} reasoning=${firstCompletion.usage.completion_tokens_details?.reasoning_tokens ?? 0} finish=${firstCompletion.finishReason ?? 'n/a'} ttft=${(firstCompletion.ttftMs / 1000).toFixed(1)}s`,
  );
  console.error(
    `[live] chars=${firstCompletion.content.length} patches=${response.patches.length} [${response.patches.map((patch) => `${patch.action}:${patch.path}`).join(', ')}] hops=${response.forensic_trace.length}`,
  );

  const applied = applyPatches(createVfs(CRISIS_SCRIPTS), response.patches);
  if (!applied.ok) {
    console.error(`[live] compile errors: ${applied.errors.slice(0, 6).join(' | ')}`);
    return {
      crisis: crisisId,
      tokens: bundle.ledger.totalTokens,
      cacheHit: pct((usage.prompt_tokens_details?.cached_tokens ?? 0) / Math.max(1, usage.prompt_tokens)),
      ttft: seconds(firstCompletion.ttftMs),
      cost: `$${computeTurnCost(usage).toFixed(3)}`,
      truncatedPnl,
      ragPnl,
      savantPnl: 0,
      pass: false,
    };
  }

  const world = createCrisisWorld(args.seed, crisisId);
  let gate = await verifyInSimlab(world, CRISIS_SCRIPTS, applied.vfs.snapshot(), args.ticks);
  console.error(
    `[live] simlab baseline=${gate.baseline.finalEquity.toFixed(0)} candidate=${gate.candidate.finalEquity.toFixed(0)} gain=${gate.equityGain.toFixed(2)} pass=${gate.pass} errors=${gate.candidate.scriptErrors.length}`,
  );

  // One Sim-Lab-driven repair turn: the verdict, not just the compiler, guides Savant.
  // A technically-positive but immaterial gain still triggers repair.
  const materialGain = Math.max(1_000, gate.baseline.finalEquity * 0.001);
  if (!gate.pass || gate.equityGain < materialGain) {
    const tail = ledger.blocks.find((block) => block.id === 'block3')?.content ?? '';
    ledger.setDynamicTail(
      [
        tail,
        '',
        'YOUR PATCH SET COMPILED BUT UNDERPERFORMED IN THE 200x SIM-LAB.',
        `Baseline final equity: $${gate.baseline.finalEquity.toFixed(0)}. Your patches: $${gate.candidate.finalEquity.toFixed(0)}.`,
        `Runtime script errors: ${gate.candidate.scriptErrors.length}.`,
        'Return a corrected ArchitectResponse. Keep every file compiling and optimize final equity:',
        'protect SLA quality and avoid needless capital spend.',
      ].join('\n'),
    );
    const repairCompletion = await client.complete({
      messages: ledger.build(),
      jsonSchema: ARCHITECT_RESPONSE_SCHEMA,
      maxTokens: 24_000,
      promptCacheKey: ledger.cacheKey,
    });
    usage = addUsage(usage, repairCompletion.usage);
    const repaired = parseArchitectResponse(repairCompletion.content);
    const repairedApplied = applyPatches(createVfs(CRISIS_SCRIPTS), repaired.patches);
    console.error(
      `[live] repair patches=${repaired.patches.length} [${repaired.patches.map((patch) => `${patch.action}:${patch.path}`).join(', ')}] compile=${repairedApplied.ok}`,
    );
    if (repairedApplied.ok) {
      const repairedGate = await verifyInSimlab(world, CRISIS_SCRIPTS, repairedApplied.vfs.snapshot(), args.ticks);
      console.error(
        `[live] repair simlab baseline=${repairedGate.baseline.finalEquity.toFixed(0)} candidate=${repairedGate.candidate.finalEquity.toFixed(0)} gain=${repairedGate.equityGain.toFixed(2)} pass=${repairedGate.pass}`,
      );
      if (repairedGate.equityGain > gate.equityGain) gate = repairedGate;
    }
  }

  return {
    crisis: crisisId,
    tokens: bundle.ledger.totalTokens,
    cacheHit: pct((usage.prompt_tokens_details?.cached_tokens ?? 0) / Math.max(1, usage.prompt_tokens)),
    ttft: seconds(firstCompletion.ttftMs),
    cost: `$${computeTurnCost(usage).toFixed(3)}`,
    truncatedPnl,
    ragPnl,
    savantPnl: gate.candidate.pnlDelta,
    pass: gate.pass,
  };
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    console.log('Usage: npm run eval-context -- [--crisis <id>] [--target <tokens>] [--seed <n>] [--ticks <n>] [--live]');
    return;
  }
  const crises = args.crisis ? [args.crisis] : ALL_CRISES;
  const apiKey = process.env.SUBQ_API_KEY;

  if (args.live && !apiKey) {
    console.error('--live requires SUBQ_API_KEY');
    process.exitCode = 1;
    return;
  }

  const rows: Row[] = [];
  for (const crisisId of crises) {
    process.stderr.write(`[eval-context] ${crisisId} ...\n`);
    if (args.live && apiKey) {
      try {
        rows.push(await liveRow(crisisId, args, apiKey));
      } catch (error) {
        console.error(`[eval-context] ${crisisId} live run failed:`, error instanceof Error ? error.message : error);
        rows.push({
          crisis: crisisId,
          tokens: 0,
          cacheHit: '-',
          ttft: '-',
          cost: '-',
          truncatedPnl: 0,
          ragPnl: 0,
          savantPnl: 0,
          pass: false,
        });
      }
    } else {
      rows.push(await replayRow(crisisId, args));
    }
  }

  console.log('');
  console.log(renderTable(rows));
  console.log('');
  console.log(
    args.live
      ? 'Live rows: cache/TTFT/cost measured from the API response; Savant P&L from the verified patch race.'
      : 'Replay rows: ~ prefix marks prefill/price estimates; P&L columns are deterministic 200x Sim-Lab races; PASS = the Savant regime beats the 128K baseline.',
  );
  if (!args.live) {
    const failed = rows.filter((r) => !r.pass).length;
    if (failed > 0) process.exitCode = 1;
  }
}

void main();
