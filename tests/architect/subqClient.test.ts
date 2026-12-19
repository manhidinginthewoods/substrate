import { describe, expect, it } from 'vitest';
import {
  HARD_CONTEXT_BUDGET,
  MIN_MAX_TOKENS,
  MODEL_CONTEXT_WINDOW,
  SUBQ_DIRECT_ENDPOINT,
  SUBQ_DIRECT_MODEL,
  SUBQ_GATEWAY_ENDPOINT,
  SUBQ_GATEWAY_MODEL,
  buildRequestBody,
  createSubqClient,
  heuristicAnomalyGate,
  resolveEndpoint,
  resolveModel,
  twoTierGate,
} from '../../src/architect/subqClient';
import type { ChatMessage, SubqCompletionRequest } from '../../src/architect/subqClient';

interface CapturedCall {
  url: string;
  init: RequestInit | undefined;
}

interface RequestBody {
  model?: unknown;
  messages?: unknown;
  max_tokens?: unknown;
  temperature?: unknown;
  max_completion_tokens?: unknown;
  response_format?: {
    type?: unknown;
    json_schema?: { name?: unknown; strict?: unknown; schema?: unknown };
  };
  prompt_cache_key?: unknown;
  stream?: unknown;
  tools?: unknown;
}

const MESSAGES: ChatMessage[] = [{ role: 'user', content: 'Forensically audit the ledger.' }];

const COMPLETION_PAYLOAD = {
  model: 'subq-savant-1.4',
  choices: [{ message: { content: '{"ok":true}' }, finish_reason: 'stop' }],
  usage: {
    prompt_tokens: 120,
    completion_tokens: 8,
    prompt_tokens_details: { cached_tokens: 96 },
    completion_tokens_details: { reasoning_tokens: 3 },
  },
};

function urlOf(input: string | URL | Request): string {
  if (typeof input === 'string') return input;
  if (input instanceof URL) return input.toString();
  return input.url;
}

function capturingFetch(responseFactory: (call: CapturedCall) => Response): {
  fetchImpl: typeof fetch;
  calls: CapturedCall[];
} {
  const calls: CapturedCall[] = [];
  const fetchImpl: typeof fetch = async (input, init) => {
    const call: CapturedCall = { url: urlOf(input), init };
    calls.push(call);
    return responseFactory(call);
  };
  return { fetchImpl, calls };
}

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function bodyOf(call: CapturedCall): RequestBody {
  const raw = call.init?.body;
  if (typeof raw !== 'string') throw new Error('expected a string request body');
  return JSON.parse(raw) as RequestBody;
}

function sseStream(text: string, sliceSizes: number[]): ReadableStream<Uint8Array> {
  const bytes = new TextEncoder().encode(text);
  const slices: Uint8Array[] = [];
  let offset = 0;
  let index = 0;
  while (offset < bytes.length) {
    const size = sliceSizes[index % sliceSizes.length];
    slices.push(bytes.slice(offset, offset + size));
    offset += size;
    index += 1;
  }
  return new ReadableStream<Uint8Array>({
    start(controller) {
      for (const slice of slices) controller.enqueue(slice);
      controller.close();
    },
  });
}

describe('request hardening', () => {
  it('never sends temperature or max_completion_tokens and keeps max_tokens >= 24000', () => {
    const request: SubqCompletionRequest = {
      messages: MESSAGES,
      jsonSchema: { type: 'object' },
      maxTokens: 90_000,
      promptCacheKey: 'cache-a',
      stream: true,
    };
    const body = buildRequestBody(request, { apiKey: 'k' });
    expect('temperature' in body).toBe(false);
    expect('max_completion_tokens' in body).toBe(false);
    expect('tools' in body).toBe(false);
    expect(body.max_tokens).toBe(90_000);
    expect(body.prompt_cache_key).toBe('cache-a');
    expect(body.stream).toBe(true);
    expect(body.messages).toEqual(MESSAGES);

    const small = buildRequestBody({ messages: MESSAGES, maxTokens: 10 }, { apiKey: 'k' });
    expect(small.max_tokens).toBe(MIN_MAX_TOKENS);
    expect('temperature' in small).toBe(false);

    const defaults = buildRequestBody({ messages: MESSAGES }, { apiKey: 'k' });
    expect(defaults.max_tokens).toBe(MIN_MAX_TOKENS);
    expect('response_format' in defaults).toBe(false);
    expect('prompt_cache_key' in defaults).toBe(false);
    expect('stream' in defaults).toBe(false);
  });

  it('sends response_format only for jsonSchema requests, in strict json_schema shape', () => {
    const schema = { type: 'object', properties: { root_cause: { type: 'string' } } };
    const body = buildRequestBody({ messages: MESSAGES, jsonSchema: schema }, { apiKey: 'k' });
    expect(body.response_format).toEqual({
      type: 'json_schema',
      json_schema: { name: 'architect_response', strict: true, schema },
    });
    expect('tools' in body).toBe(false);
  });
});

describe('endpoint and model resolution', () => {
  it('defaults to the direct endpoint and model', () => {
    expect(resolveEndpoint({ apiKey: 'k' })).toBe(SUBQ_DIRECT_ENDPOINT);
    expect(resolveModel({ apiKey: 'k' })).toBe(SUBQ_DIRECT_MODEL);
  });

  it('routes the gateway model to the gateway endpoint', () => {
    expect(resolveEndpoint({ apiKey: 'k', model: SUBQ_GATEWAY_MODEL })).toBe(SUBQ_GATEWAY_ENDPOINT);
    expect(resolveModel({ apiKey: 'k', model: SUBQ_GATEWAY_MODEL })).toBe(SUBQ_GATEWAY_MODEL);
  });

  it('lets a proxy baseUrl override the endpoint', () => {
    const proxy = 'https://cors-proxy.example.dev/subq/chat';
    expect(resolveEndpoint({ apiKey: 'k', baseUrl: proxy, model: SUBQ_GATEWAY_MODEL })).toBe(proxy);
  });
});

describe('transport', () => {
  it('sends auth, content-type and x-session-id headers to the resolved endpoint', async () => {
    const { fetchImpl, calls } = capturingFetch(() => jsonResponse(COMPLETION_PAYLOAD));
    const client = createSubqClient({ apiKey: 'secret-key', sessionId: 'session-42', fetchImpl });
    await client.complete({ messages: MESSAGES });
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe(SUBQ_DIRECT_ENDPOINT);
    const headers = new Headers(calls[0].init?.headers);
    expect(headers.get('authorization')).toBe('Bearer secret-key');
    expect(headers.get('content-type')).toBe('application/json');
    expect(headers.get('x-session-id')).toBe('session-42');
  });

  it('uses the proxy baseUrl when configured', async () => {
    const proxy = 'https://cors-proxy.example.dev/subq/chat';
    const { fetchImpl, calls } = capturingFetch(() => jsonResponse(COMPLETION_PAYLOAD));
    const client = createSubqClient({ apiKey: 'k', baseUrl: proxy, fetchImpl });
    await client.complete({ messages: MESSAGES });
    expect(calls[0].url).toBe(proxy);
  });

  it('maps a non-streaming completion, including usage details and ttft', async () => {
    const times = [500, 580];
    let tick = 0;
    const clock = (): number => {
      const value = times[Math.min(tick, times.length - 1)];
      tick += 1;
      return value;
    };
    const { fetchImpl } = capturingFetch(() => jsonResponse(COMPLETION_PAYLOAD));
    const client = createSubqClient({ apiKey: 'k', fetchImpl, clock });
    const completion = await client.complete({ messages: MESSAGES });
    expect(completion.content).toBe('{"ok":true}');
    expect(completion.usage).toEqual({
      prompt_tokens: 120,
      completion_tokens: 8,
      prompt_tokens_details: { cached_tokens: 96 },
      completion_tokens_details: { reasoning_tokens: 3 },
    });
    expect(completion.ttftMs).toBe(80);
    expect(completion.totalMs).toBe(80);
    expect(completion.model).toBe(SUBQ_DIRECT_MODEL);
    expect(completion.finishReason).toBe('stop');
  });

  it('rejects non-2xx responses with status and body text', async () => {
    const { fetchImpl } = capturingFetch(() => new Response('rate limited: retry later', { status: 429 }));
    const client = createSubqClient({ apiKey: 'k', fetchImpl });
    await expect(client.complete({ messages: MESSAGES })).rejects.toThrow(/429[\s\S]*rate limited/);
  });

  it('parses SSE chunks split at awkward byte boundaries', async () => {
    const sse = [
      'data: {"model":"subq-savant-1.4","choices":[{"delta":{"role":"assistant","reasoning_content":"hidden"},"finish_reason":null}]}',
      '',
      'data: {"choices":[{"delta":{"content":"Hello"},"finish_reason":null}]}',
      '',
      'data: {"choices":[{"delta":{"content":", "},"finish_reason":null}]}',
      '',
      'data: {"choices":[{"delta":{"content":"world 🌍"},"finish_reason":"stop"}]}',
      '',
      'data: {"choices":[],"usage":{"prompt_tokens":42,"completion_tokens":5,"prompt_tokens_details":{"cached_tokens":40}}}',
      '',
      'data: [DONE]',
      '',
      '',
    ].join('\n');
    const times = [1_000, 1_020, 1_200];
    let tick = 0;
    const clock = (): number => {
      const value = times[Math.min(tick, times.length - 1)];
      tick += 1;
      return value;
    };
    const { fetchImpl, calls } = capturingFetch(
      () =>
        new Response(sseStream(sse, [1, 5, 2, 11, 3, 7, 13]), {
          status: 200,
          headers: { 'content-type': 'text/event-stream' },
        }),
    );
    const client = createSubqClient({ apiKey: 'k', fetchImpl, clock });
    const deltas: string[] = [];
    const completion = await client.stream({ messages: MESSAGES }, (delta) => deltas.push(delta));
    expect(deltas).toEqual(['Hello', ', ', 'world 🌍']);
    expect(completion.content).toBe('Hello, world 🌍');
    expect(completion.usage.prompt_tokens).toBe(42);
    expect(completion.usage.completion_tokens).toBe(5);
    expect(completion.usage.prompt_tokens_details?.cached_tokens).toBe(40);
    expect(completion.ttftMs).toBe(20);
    expect(completion.totalMs).toBe(200);
    expect(completion.model).toBe(SUBQ_DIRECT_MODEL);
    expect(completion.finishReason).toBe('stop');
    expect(bodyOf(calls[0]).stream).toBe(true);
  });

  it('falls back to empty usage when the stream carries none', async () => {
    const sse =
      'data: {"choices":[{"delta":{"content":"hi"},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n';
    const { fetchImpl } = capturingFetch(
      () => new Response(sseStream(sse, [4, 9, 1]), { status: 200 }),
    );
    const client = createSubqClient({ apiKey: 'k', fetchImpl });
    const completion = await client.stream({ messages: MESSAGES }, () => undefined);
    expect(completion.content).toBe('hi');
    expect(completion.usage).toEqual({ prompt_tokens: 0, completion_tokens: 0 });
  });
});

describe('preflight', () => {
  const client = createSubqClient({ apiKey: 'k' });

  it('accepts prompts inside the hard budget', () => {
    expect(() => client.preflight(1_000)).not.toThrow();
    expect(() => client.preflight(1_000, MIN_MAX_TOKENS)).not.toThrow();
    expect(() => client.preflight(HARD_CONTEXT_BUDGET - MIN_MAX_TOKENS - 1)).not.toThrow();
  });

  it('rejects max_tokens below the floor', () => {
    expect(() => client.preflight(1_000, MIN_MAX_TOKENS - 1)).toThrow(/max_tokens/);
  });

  it('rejects prompts that reach the hard budget boundary', () => {
    expect(() => client.preflight(HARD_CONTEXT_BUDGET - MIN_MAX_TOKENS)).toThrow(/budget/);
  });

  it('rejects prompts beyond the model context window', () => {
    expect(() => client.preflight(MODEL_CONTEXT_WINDOW + 1)).toThrow(/context window/);
  });
});

describe('anomaly gate', () => {
  it('falls back to the heuristic when snap is not configured', async () => {
    const gate = await twoTierGate(0.81, {});
    expect(gate.source).toBe('heuristic');
    expect(gate.escalate).toBe(true);
    expect(gate.score).toBe(0.81);
    expect(gate.reason).toContain('0.81');
  });

  it('applies the threshold in the heuristic gate', () => {
    expect(heuristicAnomalyGate(0.69).escalate).toBe(false);
    expect(heuristicAnomalyGate(0.7).escalate).toBe(true);
    expect(heuristicAnomalyGate(0.5, 0.4).escalate).toBe(true);
  });

  it('uses the snap endpoint when it answers', async () => {
    const { fetchImpl, calls } = capturingFetch(() =>
      jsonResponse({ escalate: false, reason: 'trajectory nominal' }),
    );
    const gate = await twoTierGate(0.9, {
      snapEndpoint: 'https://snap.example.dev/',
      apiKey: 'snap-key',
      fetchImpl,
    });
    expect(gate).toEqual({
      escalate: false,
      score: 0.9,
      source: 'snap',
      reason: 'trajectory nominal',
    });
    expect(calls[0].url).toBe('https://snap.example.dev/v1/systemone');
    const raw = calls[0].init?.body;
    const parsed: unknown = typeof raw === 'string' ? JSON.parse(raw) : undefined;
    expect(parsed).toEqual({ score: 0.9 });
    const headers = new Headers(calls[0].init?.headers);
    expect(headers.get('authorization')).toBe('Bearer snap-key');
  });

  it('falls back to the heuristic when snap errors', async () => {
    const fetchImpl: typeof fetch = async () => {
      throw new Error('snap is down');
    };
    const gate = await twoTierGate(0.95, {
      snapEndpoint: 'https://snap.example.dev',
      apiKey: 'k',
      fetchImpl,
    });
    expect(gate.source).toBe('heuristic');
    expect(gate.escalate).toBe(true);
  });
});
