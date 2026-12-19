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
import { createPromptLedger } from '../src/architect/promptLedger';
import { createSubqClient } from '../src/architect/subqClient';
import { applyPatches, parseArchitectResponse, verifyInSimlab } from '../src/architect/patchEngine';
import { ARCHITECT_RESPONSE_SCHEMA, computeTurnCost, emptyUsage } from '../src/architect/types';
import type { TokenUsage } from '../src/architect/types';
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
  const ledger = createPromptLedger({
    seed: args.seed,
    systemPrompt: [
      'You are SUBSTRATE\'s Chief Architect, subq-savant-1.4.',
      'Read the entire operational ledger, join distant clues across streams and modalities,',
      'and return ONLY a JSON object matching ArchitectResponse.',
      'Rules: never invent a token offset you did not see; patches must be complete TypeScript;',
      'quarantine untrusted upstream vendors rather than trusting advertised purity.',
      '',
      'SDK contract available to scripts:',
      readSdkContract(),
      '',
      'JSON schema:',
      JSON.stringify(ARCHITECT_RESPONSE_SCHEMA),
    ].join('\n'),
    loreCorpus: [
      `Crisis: ${bundle.ledger.chain.title}`,
      `Symptom: ${bundle.ledger.chain.symptom}`,
      ...bundle.dossiers.map(
        (d) => `EVIDENCE ${d.request.id} (${d.request.title}, hop ${d.request.hop}) inline base64 PDF:\n${d.base64}`,
      ),
    ].join('\n\n'),
  });
  for (let i = 0; i < bundle.ledger.entries.length; i += 40) {
    ledger.appendLedgerChunk(
      bundle.ledger.entries.slice(i, i + 40).map((e) => `[${e.stream} @${e.tokenOffset}] ${e.text}`).join('\n'),
    );
  }
  ledger.setDynamicTail(
    [
      'VIRTUAL REPO /scripts:',
      ...Object.entries(CRISIS_SCRIPTS).map(([path, content]) => `--- ${path} ---\n${content}`),
      '',
      `DIRECTIVE: Diagnose ${crisisId}. Find every buried hop. Patch the repo so Sim-Lab equity recovers.`,
    ].join('\n'),
  );
  return { bundle, ledger };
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
  const completion = await client.complete({
    messages: ledger.build(),
    jsonSchema: ARCHITECT_RESPONSE_SCHEMA,
    maxTokens: 24_000,
    promptCacheKey: ledger.cacheKey,
  });
  const response = parseArchitectResponse(completion.content);
  const vfs = createVfs(CRISIS_SCRIPTS);
  const applied = applyPatches(vfs, response.patches);
  if (!applied.ok) {
    return {
      crisis: crisisId,
      tokens: bundle.ledger.totalTokens,
      cacheHit: pct((completion.usage.prompt_tokens_details?.cached_tokens ?? 0) / Math.max(1, completion.usage.prompt_tokens)),
      ttft: seconds(completion.ttftMs),
      cost: `$${computeTurnCost(completion.usage).toFixed(3)}`,
      truncatedPnl,
      ragPnl,
      savantPnl: 0,
      pass: false,
    };
  }
  const world = createCrisisWorld(args.seed, crisisId);
  const gate = await verifyInSimlab(world, CRISIS_SCRIPTS, applied.vfs.snapshot(), args.ticks);
  return {
    crisis: crisisId,
    tokens: bundle.ledger.totalTokens,
    cacheHit: pct((completion.usage.prompt_tokens_details?.cached_tokens ?? 0) / Math.max(1, completion.usage.prompt_tokens)),
    ttft: seconds(completion.ttftMs),
    cost: `$${computeTurnCost(completion.usage).toFixed(3)}`,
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
