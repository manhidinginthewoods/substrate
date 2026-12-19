import { afterEach, describe, expect, it, vi } from 'vitest';
import handler, { config } from '../../api/subq';

function jsonRequest(headers: Record<string, string>, body = '{"model":"x"}'): Request {
  return new Request('http://localhost/api/subq', { method: 'POST', headers, body });
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('api/subq edge proxy', () => {
  it('is an edge function', () => {
    expect(config.runtime).toBe('edge');
  });

  it('rejects non-POST and missing auth', async () => {
    expect((await handler(new Request('http://x/api/subq'))).status).toBe(405);
    expect((await handler(jsonRequest({ 'content-type': 'application/json' }))).status).toBe(401);
  });

  it('forwards only safe headers and the exact body', async () => {
    const fetchMock = vi.fn(
      async (_input: RequestInfo | URL, _init?: RequestInit): Promise<Response> =>
        new Response('{"ok":true}', { status: 200, headers: { 'content-type': 'application/json' } }),
    );
    vi.stubGlobal('fetch', fetchMock);

    const response = await handler(
      jsonRequest(
        {
          authorization: 'Bearer sk-test',
          'x-session-id': 'substrate-1',
          cookie: 'secret=1',
          referer: 'http://evil',
          'content-type': 'application/json',
        },
        '{"model":"subq-savant-1.4"}',
      ),
    );
    expect(response.status).toBe(200);
    expect(await response.text()).toBe('{"ok":true}');

    const call = fetchMock.mock.calls[0];
    if (!call) throw new Error('fetch was not called');
    const [url, init] = call as unknown as [string, RequestInit];
    expect(url).toBe('https://api.subq.ai/v1/chat/completions');
    expect(init.method).toBe('POST');
    expect(init.body).toBe('{"model":"subq-savant-1.4"}');
    const headers = new Headers(init.headers);
    expect(headers.get('authorization')).toBe('Bearer sk-test');
    expect(headers.get('x-session-id')).toBe('substrate-1');
    expect(headers.get('cookie')).toBeNull();
    expect(headers.get('referer')).toBeNull();
  });

  it('passes SSE streams through unbuffered', async () => {
    const encoder = new TextEncoder();
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(encoder.encode('data: {"delta":"hi"}\n\n'));
        controller.close();
      },
    });
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(stream, { status: 200, headers: { 'content-type': 'text/event-stream' } })),
    );

    const response = await handler(jsonRequest({ authorization: 'Bearer sk-test' }));
    expect(response.headers.get('content-type')).toContain('text/event-stream');
    expect(response.headers.get('x-accel-buffering')).toBe('no');
    expect(response.headers.get('cache-control')).toBe('no-cache, no-transform');
    expect(await response.text()).toContain('data: {"delta":"hi"}');
  });

  it('forwards the request abort signal upstream', async () => {
    const fetchMock = vi.fn(
      async (_input: RequestInfo | URL, _init?: RequestInit): Promise<Response> =>
        new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } }),
    );
    vi.stubGlobal('fetch', fetchMock);
    const controller = new AbortController();
    const request = new Request('http://localhost/api/subq', {
      method: 'POST',
      headers: { authorization: 'Bearer sk-test' },
      body: '{"model":"x"}',
      signal: controller.signal,
    });
    const response = await handler(request);
    expect(response.headers.get('cache-control')).toBe('no-store');
    const call = fetchMock.mock.calls[0];
    if (!call) throw new Error('fetch was not called');
    const [, init] = call as unknown as [string, RequestInit];
    expect(init.signal).toBe(request.signal);
    controller.abort();
    expect(init.signal?.aborted).toBe(true);
  });

  it('starts an SSE stream immediately, keeps it alive, then pipes upstream chunks', async () => {
    vi.useFakeTimers();
    try {
      const encoder = new TextEncoder();
      let resolveFetch: ((response: Response) => void) | null = null;
      vi.stubGlobal(
        'fetch',
        vi.fn(
          () =>
            new Promise<Response>((resolve) => {
              resolveFetch = resolve;
            }),
        ),
      );

      const response = await handler(
        jsonRequest({ authorization: 'Bearer sk-test' }, JSON.stringify({ model: 'x', stream: true })),
      );
      expect(response.headers.get('content-type')).toContain('text/event-stream');
      expect(response.headers.get('cache-control')).toBe('no-cache, no-transform');
      expect(response.headers.get('x-accel-buffering')).toBe('no');

      const reader = response.body?.getReader();
      if (!reader) throw new Error('expected a stream body');

      // Keepalive while the upstream prefill is still pending.
      await vi.advanceTimersByTimeAsync(5_000);
      const first = await reader.read();
      expect(new TextDecoder().decode(first.value)).toBe(': keepalive\n\n');

      const upstream = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(encoder.encode('data: {"delta":"hi"}\n\n'));
          controller.close();
        },
      });
      if (!resolveFetch) throw new Error('fetch did not start');
      (resolveFetch as (response: Response) => void)(
        new Response(upstream, { status: 200, headers: { 'content-type': 'text/event-stream' } }),
      );

      const second = await reader.read();
      expect(new TextDecoder().decode(second.value)).toContain('data: {"delta":"hi"}');
      const third = await reader.read();
      expect(third.done).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });
});
