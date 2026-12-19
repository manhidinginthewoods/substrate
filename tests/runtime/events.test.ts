import { describe, expect, it, vi } from 'vitest';
import { createEventBus } from '../../src/runtime/events';

describe('event bus', () => {
  it('awaits sync and async handlers sequentially in registration order', async () => {
    const bus = createEventBus();
    const order: string[] = [];

    bus.on('tick', () => {
      order.push('sync-1');
    });
    bus.on('tick', async () => {
      order.push('async-start');
      await Promise.resolve();
      order.push('async-end');
    });
    bus.on('tick', () => {
      order.push('sync-2');
    });

    await bus.emit('tick');

    expect(order).toEqual(['sync-1', 'async-start', 'async-end', 'sync-2']);
  });

  it('does not resolve emit until an async handler settles', async () => {
    const bus = createEventBus();
    const order: string[] = [];
    let release = (): void => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });

    bus.on('tick', async () => {
      await gate;
      order.push('gated');
    });

    const emitted = bus.emit('tick');
    expect(order).toEqual([]);

    release();
    await emitted;
    expect(order).toEqual(['gated']);
  });

  it('passes the payload to every handler', async () => {
    const bus = createEventBus();
    const seen: unknown[] = [];

    bus.on('data', (payload) => {
      seen.push(payload);
    });
    bus.on('data', async (payload) => {
      await Promise.resolve();
      seen.push(payload);
    });

    const payload = { id: 7 };
    await bus.emit('data', payload);

    expect(seen).toEqual([payload, payload]);
  });

  it('fires once handlers exactly once', async () => {
    const bus = createEventBus();
    const calls: unknown[] = [];

    bus.once('ping', (payload) => {
      calls.push(payload);
    });

    await bus.emit('ping', 1);
    await bus.emit('ping', 2);

    expect(calls).toEqual([1]);
    expect(bus.listenerCount('ping')).toBe(0);
  });

  it('removes once handlers before invoking them, even when they throw', async () => {
    const errors: unknown[] = [];
    const bus = createEventBus((error) => {
      errors.push(error);
    });
    let calls = 0;

    bus.once('boom', () => {
      calls += 1;
      throw new Error('nope');
    });

    await bus.emit('boom');
    await bus.emit('boom');

    expect(calls).toBe(1);
    expect(bus.listenerCount('boom')).toBe(0);
    expect(errors).toHaveLength(1);
  });

  it('makes the unsubscribe functions from on and once idempotent', async () => {
    const bus = createEventBus();
    const handler = vi.fn();

    const offOn = bus.on('x', handler);
    const offOnce = bus.once('x', handler);
    expect(bus.listenerCount('x')).toBe(2);

    offOn();
    offOn();
    expect(bus.listenerCount('x')).toBe(1);

    offOnce();
    offOnce();
    expect(bus.listenerCount('x')).toBe(0);

    await bus.emit('x');
    expect(handler).not.toHaveBeenCalled();
  });

  it('removes handlers by reference with off', async () => {
    const bus = createEventBus();
    const kept = vi.fn();
    const dropped = vi.fn();

    bus.on('x', kept);
    bus.on('x', dropped);
    bus.off('x', dropped);

    expect(bus.listenerCount('x')).toBe(1);
    await bus.emit('x');
    expect(kept).toHaveBeenCalledTimes(1);
    expect(dropped).not.toHaveBeenCalled();
  });

  it('dispatches a snapshot so mutations during emit do not affect that dispatch', async () => {
    const bus = createEventBus();
    const order: string[] = [];

    const late = (): void => {
      order.push('late');
    };
    const removed = (): void => {
      order.push('removed');
    };

    bus.on('go', () => {
      order.push('first');
      bus.on('go', late);
      bus.off('go', removed);
    });
    bus.on('go', removed);

    await bus.emit('go');
    expect(order).toEqual(['first', 'removed']);

    await bus.emit('go');
    expect(order).toEqual(['first', 'removed', 'first', 'late']);
  });

  it('isolates handler errors when onError is provided', async () => {
    const errors: Array<[unknown, string]> = [];
    const bus = createEventBus((error, event) => {
      errors.push([error, event]);
    });
    const order: string[] = [];
    const syncError = new Error('sync boom');

    bus.on('job', () => {
      order.push('one');
      throw syncError;
    });
    bus.on('job', async () => {
      order.push('two');
      throw new Error('async boom');
    });
    bus.on('job', () => {
      order.push('three');
    });

    await expect(bus.emit('job')).resolves.toBeUndefined();

    expect(order).toEqual(['one', 'two', 'three']);
    expect(errors).toHaveLength(2);
    expect(errors[0]).toEqual([syncError, 'job']);
    expect(errors[1][1]).toBe('job');
    expect(errors[1][0]).toBeInstanceOf(Error);
  });

  it('runs every handler then rejects with the first error when no onError is provided', async () => {
    const bus = createEventBus();
    const order: string[] = [];
    const firstError = new Error('first');

    bus.on('job', () => {
      order.push('one');
      throw firstError;
    });
    bus.on('job', async () => {
      order.push('two');
      throw new Error('second');
    });
    bus.on('job', () => {
      order.push('three');
    });

    await expect(bus.emit('job')).rejects.toBe(firstError);
    expect(order).toEqual(['one', 'two', 'three']);
  });

  it('counts listeners per event and clears everything', async () => {
    const bus = createEventBus();
    const handler = (): void => {};

    bus.on('a', handler);
    bus.on('a', handler);
    bus.once('b', handler);

    expect(bus.listenerCount('a')).toBe(2);
    expect(bus.listenerCount('b')).toBe(1);
    expect(bus.listenerCount('missing')).toBe(0);

    bus.clear();

    expect(bus.listenerCount('a')).toBe(0);
    expect(bus.listenerCount('b')).toBe(0);
    await bus.emit('a');
    expect(bus.listenerCount('a')).toBe(0);
  });
});
