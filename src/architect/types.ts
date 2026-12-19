/**
 * Shared architect-layer contracts: the strict ArchitectResponse schema,
 * token usage accounting and the published SubQ Savant pricing table.
 *
 * Kept dependency-free so the API client, prompt ledger, patch engine,
 * replay fixtures and the CLI benchmark all agree on one shape.
 */

export interface ForensicHop {
  hop: number;
  log_id: string;
  token_offset_approx: number;
  source_stream: string;
  finding: string;
}

export interface ArchitectPatch {
  path: string;
  action: 'create' | 'replace' | 'delete';
  rationale: string;
  content?: string;
}

export interface ArchitectResponse {
  executive_summary: string;
  forensic_trace: ForensicHop[];
  root_cause: string;
  patches: ArchitectPatch[];
  expected_simlab_impact: {
    pnl_direction: string;
    heat_direction: string;
    risk_notes: string;
  };
}

export interface TokenUsage {
  prompt_tokens: number;
  completion_tokens: number;
  prompt_tokens_details?: { cached_tokens?: number };
  completion_tokens_details?: { reasoning_tokens?: number };
}

/** Published SubQ Savant 1.4 pricing, USD per million tokens. */
export const TOKEN_PRICING = {
  inputPerMillion: 0.1,
  cachedInputPerMillion: 0.01,
  outputPerMillion: 0.5,
} as const;

/** Deterministic token estimate used for budgeting before the API call. */
export function estimateTokens(text: string): number {
  if (text.length === 0) return 0;
  return Math.max(1, Math.ceil(text.length / 4));
}

export function computeTurnCost(usage: TokenUsage): number {
  const cached = Math.min(usage.prompt_tokens, usage.prompt_tokens_details?.cached_tokens ?? 0);
  const uncached = Math.max(0, usage.prompt_tokens - cached);
  return (
    (uncached * TOKEN_PRICING.inputPerMillion +
      cached * TOKEN_PRICING.cachedInputPerMillion +
      usage.completion_tokens * TOKEN_PRICING.outputPerMillion) /
    1_000_000
  );
}

export function cacheHitRatio(usage: TokenUsage): number {
  if (usage.prompt_tokens <= 0) return 0;
  return Math.min(1, (usage.prompt_tokens_details?.cached_tokens ?? 0) / usage.prompt_tokens);
}

export function emptyUsage(): TokenUsage {
  return { prompt_tokens: 0, completion_tokens: 0 };
}

/** Strict JSON schema for Savant's structured architect output. */
export const ARCHITECT_RESPONSE_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['executive_summary', 'forensic_trace', 'root_cause', 'patches', 'expected_simlab_impact'],
  properties: {
    executive_summary: { type: 'string' },
    forensic_trace: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['hop', 'log_id', 'token_offset_approx', 'source_stream', 'finding'],
        properties: {
          hop: { type: 'integer' },
          log_id: { type: 'string' },
          token_offset_approx: { type: 'integer' },
          source_stream: { type: 'string' },
          finding: { type: 'string' },
        },
      },
    },
    root_cause: { type: 'string' },
    patches: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['path', 'action', 'rationale'],
        properties: {
          path: { type: 'string' },
          action: { type: 'string', enum: ['create', 'replace', 'delete'] },
          rationale: { type: 'string' },
          content: { type: 'string' },
        },
      },
    },
    expected_simlab_impact: {
      type: 'object',
      additionalProperties: false,
      required: ['pnl_direction', 'heat_direction', 'risk_notes'],
      properties: {
        pnl_direction: { type: 'string' },
        heat_direction: { type: 'string' },
        risk_notes: { type: 'string' },
      },
    },
  },
} as const;
