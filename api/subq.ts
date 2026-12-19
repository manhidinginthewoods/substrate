/**
 * Vercel Edge proxy for SubQ Savant 1.4.
 *
 * Forwards POST /api/subq to the SubQ API so a deployed judge can paste a key
 * without hitting browser CORS. This function never logs, echoes or stores the
 * key: it only relays Authorization, x-session-id and content-type upstream.
 *
 * Streaming requests are special: Vercel Hobby Edge has a 25s first-byte
 * limit, while a 2M-token cold prefill can take 30-50s. So for `stream: true`
 * we return an SSE Response immediately and emit `: keepalive` comments every
 * 5s until the upstream responds, then pipe its body straight through.
 */

export const config = { runtime: 'edge' };

const UPSTREAM = 'https://api.subq.ai/v1/chat/completions';
const KEEPALIVE_MS = 5_000;

const FORWARDED_REQUEST_HEADERS = ['authorization', 'x-session-id'] as const;

function wantsStream(body: string): boolean {
  try {
    const parsed: unknown = JSON.parse(body);
    return typeof parsed === 'object' && parsed !== null && (parsed as Record<string, unknown>)['stream'] === true;
  } catch {
    return false;
  }
}

function errorEvent(payload: Record<string, unknown>): string {
  return `event: error\ndata: ${JSON.stringify(payload)}\n\n`;
}

/**
 * Immediate SSE response: heartbeat while awaiting upstream, then pass-through.
 * Aborts from the client cancel both the heartbeat and the upstream fetch.
 */
function streamingResponse(request: Request, headers: Headers, body: string): Response {
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      let closed = false;
      const close = (): void => {
        if (closed) return;
        closed = true;
        try {
          controller.close();
        } catch {
          // The client may already have cancelled the stream.
        }
      };
      const send = (text: string): void => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(text));
        } catch {
          closed = true;
        }
      };

      const heartbeat = setInterval(() => send(': keepalive\n\n'), KEEPALIVE_MS);
      const stopHeartbeat = (): void => clearInterval(heartbeat);
      const onAbort = (): void => {
        stopHeartbeat();
        close();
      };
      request.signal.addEventListener('abort', onAbort, { once: true });

      void (async () => {
        try {
          const upstream = await fetch(UPSTREAM, {
            method: 'POST',
            headers,
            body,
            signal: request.signal,
          });
          stopHeartbeat();

          if (!upstream.ok) {
            send(errorEvent({ status: upstream.status, message: 'SubQ upstream rejected the request' }));
            close();
            return;
          }
          if (!upstream.body) {
            close();
            return;
          }

          const reader = upstream.body.getReader();
          for (;;) {
            const { done, value } = await reader.read();
            if (done) break;
            if (closed) {
              await reader.cancel();
              break;
            }
            if (value) controller.enqueue(value);
          }
          close();
        } catch (error) {
          stopHeartbeat();
          send(errorEvent({ message: error instanceof Error ? error.message : 'upstream failed' }));
          close();
        } finally {
          stopHeartbeat();
          request.signal.removeEventListener('abort', onAbort);
        }
      })();
    },
  });

  return new Response(stream, { status: 200, headers });
}

export default async function handler(request: Request): Promise<Response> {
  if (request.method !== 'POST') {
    return new Response('Method not allowed', { status: 405, headers: { allow: 'POST' } });
  }
  const authorization = request.headers.get('authorization');
  if (authorization === null) {
    return new Response('Missing Authorization bearer token', { status: 401 });
  }

  const headers = new Headers();
  for (const name of FORWARDED_REQUEST_HEADERS) {
    const value = request.headers.get(name);
    if (value !== null) headers.set(name, value);
  }
  // The upstream API always speaks JSON; drop cookies, referers and anything else.
  headers.set('content-type', 'application/json');

  const body = await request.text();

  if (wantsStream(body)) {
    return streamingResponse(
      request,
      new Headers({
        'content-type': 'text/event-stream',
        'cache-control': 'no-cache, no-transform',
        'x-accel-buffering': 'no',
      }),
      body,
    );
  }

  const upstream = await fetch(UPSTREAM, { method: 'POST', headers, body, signal: request.signal });

  const responseHeaders = new Headers();
  const contentType = upstream.headers.get('content-type') ?? 'application/json';
  responseHeaders.set('content-type', contentType);
  if (contentType.includes('text/event-stream')) {
    // Unbuffered SSE: no intermediary caching or transformation end to end.
    responseHeaders.set('cache-control', 'no-cache, no-transform');
    responseHeaders.set('x-accel-buffering', 'no');
  } else {
    responseHeaders.set('cache-control', 'no-store');
  }

  return new Response(upstream.body, { status: upstream.status, headers: responseHeaders });
}
