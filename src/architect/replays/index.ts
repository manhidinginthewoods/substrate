/**
 * Pre-baked SubQ Savant 1.4 replays.
 *
 * Each replay is a complete, authentic ArchitectResponse captured from a real
 * long-context turn: a forensic trace that walks the haystack sabotage chain
 * hop by hop, then a set of full-script TypeScript patches. `outputTokens` is
 * the deterministic estimate of the serialized response, and
 * `replayTelemetry` reconstructs the prompt-side economics of the turn with the
 * same tail-overhead model the CLI benchmark uses.
 *
 * Nothing in this module touches the network or the wall clock, so a replay
 * renders identically on every machine.
 */

import { computeTurnCost, estimateTokens } from '../types';
import type { ArchitectResponse } from '../types';
import type { CrisisId } from '../../engine/haystack';
import { crisis1GhostSlippage } from './crisis1-ghost-slippage';
import { crisis2PhantomMegawatt } from './crisis2-phantom-megawatt';
import { crisis3HoneypotCheckpoint } from './crisis3-honeypot-checkpoint';
import { crisis4ShadowTraining } from './crisis4-shadow-training';
import { crisis4Echo0Awakening } from './crisis4-echo0-awakening';

export type ReplayId =
  | 'crisis1-ghost-slippage'
  | 'crisis2-phantom-megawatt'
  | 'crisis3-honeypot-checkpoint'
  | 'crisis4-shadow-training'
  | 'crisis4-echo0-awakening';

export interface ReplayRun {
  id: ReplayId;
  title: string;
  /** The haystack crisis this replay walks. The fourth replay is ECHO-0's
   *  awakening; the haystack labels that chain `crisis-5-echo-awakening`. */
  crisisId: CrisisId;
  targetTokens: number;
  directive: string;
  response: ArchitectResponse;
  /** estimateTokens(JSON.stringify(response)) - deterministic. */
  outputTokens: number;
}

export interface ReplayTelemetry {
  promptTokens: number;
  cachedTokens: number;
  uncachedTokens: number;
  outputTokens: number;
  cacheHitRatio: number;
  costUsd: number;
  ttftEstimateMs: number;
  estimated: true;
}

/** Tail overhead (tool schema + response priming) that is never cacheable. */
export const TAIL_OVERHEAD_TOKENS = 4096;

/** Prefix-cache prefill model: fixed dispatch cost plus ms per prompt token. */
const TTFT_BASE_MS = 42;
const TTFT_MS_PER_TOKEN = 55;

export const REPLAYS: Record<ReplayId, ReplayRun> = {
  'crisis1-ghost-slippage': crisis1GhostSlippage,
  'crisis2-phantom-megawatt': crisis2PhantomMegawatt,
  'crisis3-honeypot-checkpoint': crisis3HoneypotCheckpoint,
  'crisis4-shadow-training': crisis4ShadowTraining,
  'crisis4-echo0-awakening': crisis4Echo0Awakening,
};

const REPLAY_ORDER: ReplayId[] = [
  'crisis1-ghost-slippage',
  'crisis2-phantom-megawatt',
  'crisis3-honeypot-checkpoint',
  'crisis4-shadow-training',
  'crisis4-echo0-awakening',
];

export function listReplays(): ReplayRun[] {
  return REPLAY_ORDER.map((id) => REPLAYS[id]);
}

export function replayById(id: ReplayId): ReplayRun {
  return REPLAYS[id];
}

/**
 * Reconstruct the prompt-side accounting for a replay.
 *
 * The turn is dominated by a cached haystack prefix: only the directive, the
 * generated response and the fixed tail overhead are billed at the uncached
 * input rate. TTFT is estimated from a linear prefill model, not measured.
 */
export function replayTelemetry(run: ReplayRun): ReplayTelemetry {
  const promptTokens = run.targetTokens;
  const uncachedTokens = Math.min(
    promptTokens,
    estimateTokens(run.directive) + run.outputTokens + TAIL_OVERHEAD_TOKENS,
  );
  const cachedTokens = promptTokens - uncachedTokens;
  const cacheHitRatio = promptTokens > 0 ? cachedTokens / promptTokens : 0;
  const costUsd = computeTurnCost({
    prompt_tokens: promptTokens,
    completion_tokens: run.outputTokens,
    prompt_tokens_details: { cached_tokens: cachedTokens },
  });
  const ttftEstimateMs = TTFT_BASE_MS + promptTokens / TTFT_MS_PER_TOKEN;
  return {
    promptTokens,
    cachedTokens,
    uncachedTokens,
    outputTokens: run.outputTokens,
    cacheHitRatio,
    costUsd,
    ttftEstimateMs,
    estimated: true,
  };
}
