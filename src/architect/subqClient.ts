/**
 * Hardened client for SubQ Savant 1.4.
 *
 * The request surface is deliberately narrow: no sampling parameters, no tool
 * calling, a 24k output floor and a hard preflight budget against the 4M-token
 * context window. Both the direct SubQ API and the Vercel AI gateway are
 * supported, and `baseUrl` can point at a CORS proxy that overrides either.
 */

import { emptyUsage } from './types';
import type { TokenUsage } from './types';

export const SUBQ_DIRECT_ENDPOINT = 'https://api.subq.ai/v1/chat/completions';
export const SUBQ_GATEWAY_ENDPOINT = 'https://ai-gateway.vercel.sh/v1/chat/completions';
export const SUBQ_DIRECT_MODEL = 'subq-savant-1.4';
export const SUBQ_GATEWAY_MODEL = 'subquadratic/subq-savant-1.4';
export const MIN_MAX_TOKENS = 24_000;
export const MODEL_CONTEXT_WINDOW = 4_194_304;
export const HARD_CONTEXT_BUDGET = 3_900_000;

const SNAP_TIMEOUT_MS = 1_500;
const ERROR_BODY_LIMIT = 2_000;
const HEURISTIC_THRESHOLD = 0.7;

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface SubqClientConfig {
  apiKey: string;
  baseUrl?: string;
  model?: string;
  sessionId?: string;
  fetchImpl?: typeof fetch;
  clock?: () => number;
}

export interface SubqCompletionRequest {
  messages: ChatMessage[];
  jsonSchema?: object;
  maxTokens?: number;
  promptCacheKey?: string;
  stream?: boolean;
}

export interface SubqCompletion {
  content: string;
  usage: TokenUsage;
  ttftMs: number;
  totalMs: number;
  model: string;
  finishReason: string | null;
}

export interface SubqClient {
  preflight(promptTokens: number, maxTokens?: number): void;
  complete(request: SubqCompletionRequest): Promise<SubqCompletion>;
  stream(request: SubqCompletionRequest, onDelta: (delta: string) => void): Promise<SubqCompletion>;
}

export interface SnapGate {
  escalate: boolean;
  score: number;
  source: 'snap' | 'heuristic';
  reason: string;
}

export function resolveEndpoint(config: SubqClientConfig): string {
  if (config.baseUrl !== undefined && config.baseUrl.length > 0) return config.baseUrl;
  return resolveModel(config) === SUBQ_GATEWAY_MODEL ? SUBQ_GATEWAY_ENDPOINT : SUBQ_DIRECT_ENDPOINT;
}

export function resolveModel(config: SubqClientConfig): string {
  return config.model ?? SUBQ_DIRECT_MODEL;
}

export function buildRequestBody(
  request: SubqCompletionRequest,
  config: SubqClientConfig,
): Record<string, unknown> {
  const requestedMax = request.maxTokens;
  const maxTokens =
    typeof requestedMax === 'number' && Number.isFinite(requestedMax)
      ? Math.max(MIN_MAX_TOKENS, Math.floor(requestedMax))
      : MIN_MAX_TOKENS;
  const body: Record<string, unknown> = {
    model: resolveModel(config),
    messages: request.messages.map((message) => ({ role: message.role, content: message.content })),
    max_tokens: maxTokens,
  };
  if (request.jsonSchema !== undefined) {
    body.response_format = {
      type: 'json_schema',
      json_schema: {
        name: 'architect_response',
        strict: true,
        schema: request.jsonSchema,
      },
    };
  }
  if (request.promptCacheKey !== undefined) {
    body.prompt_cache_key = request.promptCacheKey;
  }
  if (request.stream === true) {
    body.stream = true;
  }
  return body;
}

export function heuristicAnomalyGate(score: number, threshold: number = HEURISTIC_THRESHOLD): SnapGate {
  const escalate = score >= threshold;
  return {
    escalate,
    score,
    source: 'heuristic',
    reason: `anomaly score ${score.toFixed(3)} is ${escalate ? 'at or above' : 'below'} threshold ${threshold.toFixed(3)}`,
  };
}

export async function twoTierGate(
  score: number,
  options: { snapEndpoint?: string; apiKey?: string; fetchImpl?: typeof fetch; threshold?: number },
): Promise<SnapGate> {
  const threshold = options.threshold ?? HEURISTIC_THRESHOLD;
  const { snapEndpoint, apiKey } = options;
  if (snapEndpoint === undefined || apiKey === undefined) {
    return heuristicAnomalyGate(score, threshold);
  }
  const fetchImpl = options.fetchImpl ?? fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), SNAP_TIMEOUT_MS);
  try {
    const response = await fetchImpl(`${snapEndpoint.replace(/\/+$/, '')}/v1/systemone`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ score }),
      signal: controller.signal,
    });
    if (!response.ok) return heuristicAnomalyGate(score, threshold);
    const payload = parseJson(await response.text());
    if (!isRecord(payload) || typeof payload.escalate !== 'boolean') {
      return heuristicAnomalyGate(score, threshold);
    }
    return {
      escalate: payload.escalate,
      score,
      source: 'snap',
      reason:
        typeof payload.reason === 'string'
          ? payload.reason
          : `snap gate returned escalate=${String(payload.escalate)} for score ${score.toFixed(3)}`,
    };
  } catch {
    return heuristicAnomalyGate(score, threshold);
  } finally {
    clearTimeout(timer);
  }
}

export function createSubqClient(config: SubqClientConfig): SubqClient {
  const clock = config.clock ?? (() => Date.now());
  const fetchImpl = config.fetchImpl ?? fetch;

  return {
    preflight(promptTokens: number, maxTokens: number = MIN_MAX_TOKENS): void {
      if (maxTokens < MIN_MAX_TOKENS) {
        throw new Error(`max_tokens ${maxTokens} is below the SubQ Savant minimum of ${MIN_MAX_TOKENS}`);
      }
      if (promptTokens > MODEL_CONTEXT_WINDOW) {
        throw new Error(
          `prompt of ${promptTokens} tokens exceeds the SubQ Savant context window of ${MODEL_CONTEXT_WINDOW}`,
        );
      }
      if (promptTokens + maxTokens >= HARD_CONTEXT_BUDGET) {
        throw new Error(
          `prompt of ${promptTokens} tokens plus max_tokens ${maxTokens} reaches the hard context budget of ${HARD_CONTEXT_BUDGET}`,
        );
      }
    },

    async complete(request: SubqCompletionRequest): Promise<SubqCompletion> {
      const startedAt = clock();
      const response = await fetchImpl(resolveEndpoint(config), {
        method: 'POST',
        headers: buildHeaders(config),
        body: JSON.stringify(buildRequestBody({ ...request, stream: false }, config)),
      });
      const responseText = await response.text();
      const finishedAt = clock();
      if (!response.ok) {
        throw new Error(
          `SubQ request failed with status ${statusLabel(response)}: ${limitText(responseText)}`,
        );
      }
      const parsed = parseJson(responseText);
      if (!isRecord(parsed)) {
        throw new Error(`SubQ response was not a JSON object: ${limitText(responseText)}`);
      }
      const choice = firstChoice(parsed);
      const message = choice !== null && isRecord(choice.message) ? choice.message : null;
      const content = message !== null && typeof message.content === 'string' ? message.content : null;
      if (content === null) {
        throw new Error('SubQ response is missing choices[0].message.content');
      }
      const totalMs = finishedAt - startedAt;
      return {
        content,
        usage: isRecord(parsed.usage) ? parseUsage(parsed.usage) : emptyUsage(),
        ttftMs: totalMs,
        totalMs,
        model: typeof parsed.model === 'string' ? parsed.model : resolveModel(config),
        finishReason: choice !== null && typeof choice.finish_reason === 'string' ? choice.finish_reason : null,
      };
    },

    async stream(
      request: SubqCompletionRequest,
      onDelta: (delta: string) => void,
    ): Promise<SubqCompletion> {
      const startedAt = clock();
      const response = await fetchImpl(resolveEndpoint(config), {
        method: 'POST',
        headers: buildHeaders(config),
        body: JSON.stringify(buildRequestBody({ ...request, stream: true }, config)),
      });
      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(
          `SubQ stream request failed with status ${statusLabel(response)}: ${limitText(errorText)}`,
        );
      }
      if (response.body === null) {
        throw new Error('SubQ stream response has no body');
      }
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let lineBuffer = '';
      let dataLines: string[] = [];
      let content = '';
      let usage = emptyUsage();
      let model = resolveModel(config);
      let finishReason: string | null = null;
      let firstDeltaAt: number | null = null;
      let sawDone = false;

      const handlePayload = (payload: string): void => {
        const trimmed = payload.trim();
        if (trimmed.length === 0) return;
        if (trimmed === '[DONE]') {
          sawDone = true;
          return;
        }
        const parsed = parseJson(trimmed);
        if (!isRecord(parsed)) return;
        if (typeof parsed.model === 'string') model = parsed.model;
        if (isRecord(parsed.usage)) usage = parseUsage(parsed.usage);
        const choice = firstChoice(parsed);
        if (choice === null) return;
        if (typeof choice.finish_reason === 'string') finishReason = choice.finish_reason;
        if (isRecord(choice.delta) && typeof choice.delta.content === 'string' && choice.delta.content.length > 0) {
          const delta = choice.delta.content;
          content += delta;
          if (firstDeltaAt === null) firstDeltaAt = clock();
          onDelta(delta);
        }
      };

      const handleLine = (line: string): void => {
        if (line === '') {
          if (dataLines.length > 0) {
            const payload = dataLines.join('\n');
            dataLines = [];
            handlePayload(payload);
          }
          return;
        }
        if (line.startsWith(':')) return;
        if (line.startsWith('data:')) {
          const value = line.slice(5);
          dataLines.push(value.startsWith(' ') ? value.slice(1) : value);
        }
      };

      while (!sawDone) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value === undefined) continue;
        lineBuffer += decoder.decode(value, { stream: true });
        let newlineIndex = lineBuffer.indexOf('\n');
        while (newlineIndex !== -1) {
          const rawLine = lineBuffer.slice(0, newlineIndex);
          lineBuffer = lineBuffer.slice(newlineIndex + 1);
          handleLine(rawLine.endsWith('\r') ? rawLine.slice(0, -1) : rawLine);
          newlineIndex = lineBuffer.indexOf('\n');
        }
      }
      lineBuffer += decoder.decode();
      if (lineBuffer.length > 0) {
        handleLine(lineBuffer.endsWith('\r') ? lineBuffer.slice(0, -1) : lineBuffer);
      }
      if (dataLines.length > 0) {
        const payload = dataLines.join('\n');
        dataLines = [];
        handlePayload(payload);
      }

      const finishedAt = clock();
      return {
        content,
        usage,
        ttftMs: (firstDeltaAt ?? finishedAt) - startedAt,
        totalMs: finishedAt - startedAt,
        model,
        finishReason,
      };
    },
  };
}

function buildHeaders(config: SubqClientConfig): Record<string, string> {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${config.apiKey}`,
    'Content-Type': 'application/json',
  };
  if (config.sessionId !== undefined) headers['x-session-id'] = config.sessionId;
  return headers;
}

function statusLabel(response: Response): string {
  return response.statusText.length > 0 ? `${response.status} ${response.statusText}` : `${response.status}`;
}

function limitText(text: string): string {
  return text.length > ERROR_BODY_LIMIT ? `${text.slice(0, ERROR_BODY_LIMIT)}…` : text;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
}

function asNumber(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function firstChoice(payload: Record<string, unknown>): Record<string, unknown> | null {
  const choices = payload.choices;
  if (!Array.isArray(choices) || choices.length === 0) return null;
  const first: unknown = choices[0];
  return isRecord(first) ? first : null;
}

function parseUsage(value: unknown): TokenUsage {
  if (!isRecord(value)) return emptyUsage();
  const usage: TokenUsage = {
    prompt_tokens: asNumber(value.prompt_tokens, 0),
    completion_tokens: asNumber(value.completion_tokens, 0),
  };
  const promptDetails = value.prompt_tokens_details;
  if (isRecord(promptDetails) && typeof promptDetails.cached_tokens === 'number') {
    usage.prompt_tokens_details = { cached_tokens: promptDetails.cached_tokens };
  }
  const completionDetails = value.completion_tokens_details;
  if (isRecord(completionDetails) && typeof completionDetails.reasoning_tokens === 'number') {
    usage.completion_tokens_details = { reasoning_tokens: completionDetails.reasoning_tokens };
  }
  return usage;
}
