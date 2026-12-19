/**
 * Context economics: the cost/accuracy trade of three context strategies.
 *
 *   prefix-cached Savant  - stable 4-block prefix, $0.10/M new + $0.01/M cached
 *   uncached re-prompting - the whole prompt at $0.10/M every turn
 *   RAG + reranker        - ~32K retrieved tokens at $0.10/M + $0.05/M rerank
 *
 * Pure math, no DOM, no clock, no randomness. Published SubQ pricing.
 */

export interface EconomicsInput {
  turns: number;
  ledgerTokens: number;
  /** Share of the prompt served from the prefix cache (0..1]. */
  cachedFraction: number;
  /** Retrieved snippet budget for the RAG strategy. */
  ragSnippetTokens?: number;
}

export interface EconomicsStrategy {
  id: 'prefix-cached' | 'uncached' | 'rag-rerank';
  label: string;
  costUsd: number;
  accuracy: number;
  note: string;
}

export const ECONOMICS_ACCURACY = {
  'prefix-cached': 0.96,
  uncached: 0.96,
  'rag-rerank': 0.62,
} as const;

export const MIN_TURNS = 1;
export const MAX_TURNS = 50;
export const MIN_LEDGER_TOKENS = 200_000;
export const MAX_LEDGER_TOKENS = 4_000_000;
export const DEFAULT_RAG_SNIPPET_TOKENS = 32_768;

const INPUT_PER_M = 0.1;
const CACHED_PER_M = 0.01;
const RERANK_PER_M = 0.05;

function clamp(value: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, value));
}

export interface NormalizedEconomicsInput {
  turns: number;
  ledgerTokens: number;
  cachedFraction: number;
  ragSnippetTokens: number;
}

export function normalizeEconomicsInput(input: EconomicsInput): NormalizedEconomicsInput {
  return {
    turns: Math.round(clamp(input.turns, MIN_TURNS, MAX_TURNS)),
    ledgerTokens: Math.round(clamp(input.ledgerTokens, MIN_LEDGER_TOKENS, MAX_LEDGER_TOKENS)),
    cachedFraction: clamp(input.cachedFraction, 0.05, 0.999),
    ragSnippetTokens: Math.round(
      clamp(input.ragSnippetTokens ?? DEFAULT_RAG_SNIPPET_TOKENS, 1_000, 131_072),
    ),
  };
}

export function simulateEconomics(input: EconomicsInput): EconomicsStrategy[] {
  const { turns, ledgerTokens, cachedFraction, ragSnippetTokens } = normalizeEconomicsInput(input);

  const cachedPart = ledgerTokens * cachedFraction;
  const freshPart = ledgerTokens - cachedPart;
  const prefixPerTurn = (cachedPart * CACHED_PER_M + freshPart * INPUT_PER_M) / 1_000_000;
  const uncachedPerTurn = (ledgerTokens * INPUT_PER_M) / 1_000_000;
  const ragPerTurn = (ragSnippetTokens * (INPUT_PER_M + RERANK_PER_M)) / 1_000_000;

  return [
    {
      id: 'prefix-cached',
      label: 'Savant 1.4 · prefix-cached',
      costUsd: prefixPerTurn * turns,
      accuracy: ECONOMICS_ACCURACY['prefix-cached'],
      note: `${(cachedFraction * 100).toFixed(1)}% of the prompt cached at $0.01/M`,
    },
    {
      id: 'uncached',
      label: 'Uncached re-prompting',
      costUsd: uncachedPerTurn * turns,
      accuracy: ECONOMICS_ACCURACY.uncached,
      note: 'Full prompt billed at $0.10/M every turn',
    },
    {
      id: 'rag-rerank',
      label: 'RAG + reranker',
      costUsd: ragPerTurn * turns,
      accuracy: ECONOMICS_ACCURACY['rag-rerank'],
      note: `${ragSnippetTokens.toLocaleString('en-US')} retrieved tokens + rerank per turn`,
    },
  ];
}
