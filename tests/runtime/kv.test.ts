import { describe, expect, it } from 'vitest';
import { createKvStore } from '../../src/runtime/kv';

describe('KvStore · JSON roundtrip', () => {
  it('round-trips objects, arrays, null and primitives', async () => {
    const store = createKvStore();
    const object = { name: 'forge', tiers: [1, 2, 3], nested: { ok: true, ratio: 0.5 } };
    const array = [1, 'two', { three: 3 }, null];

    await store.set('object', object);
    await store.set('array', array);
    await store.set('null', null);
    await store.set('number', 42);
    await store.set('string', 'hello');
    await store.set('boolean', false);

    expect(await store.get('object')).toEqual(object);
    expect(await store.get('array')).toEqual(array);
    expect(await store.get('null')).toBeNull();
    expect(await store.get('number')).toBe(42);
    expect(await store.get('string')).toBe('hello');
    expect(await store.get('boolean')).toBe(false);
    expect(await store.get('missing')).toBeUndefined();
  });

  it('returns a fresh copy on every read', async () => {
    const store = createKvStore();
    await store.set('obj', { count: 1 });

    const first = await store.get<{ count: number }>('obj');
    if (first === undefined) throw new Error('expected a stored value');
    first.count = 99;

    expect(await store.get('obj')).toEqual({ count: 1 });
  });

  it('rejects values that JSON cannot represent', async () => {
    const store = createKvStore();
    await expect(store.set('nope', undefined)).rejects.toThrow(/JSON-serializable/);
    expect(await store.get('nope')).toBeUndefined();
  });
});

describe('KvStore · basic operations', () => {
  it('overwrites an existing key', async () => {
    const store = createKvStore();
    await store.set('k', { version: 1 });
    await store.set('k', { version: 2 });

    expect(await store.get('k')).toEqual({ version: 2 });
    expect(await store.keys()).toEqual(['k']);
  });

  it('deletes keys', async () => {
    const store = createKvStore();
    await store.set('k', 'v');

    expect(await store.delete('k')).toBe(true);
    expect(await store.get('k')).toBeUndefined();
    expect(await store.delete('k')).toBe(false);
    expect(await store.keys()).toEqual([]);
  });

  it('filters by prefix and sorts keys lexicographically', async () => {
    const store = createKvStore();
    for (const key of ['user:2', 'alpha', 'user:10', 'user:1', 'zeta']) {
      await store.set(key, key);
    }

    expect(await store.keys()).toEqual(['alpha', 'user:1', 'user:10', 'user:2', 'zeta']);
    expect(await store.keys('user:')).toEqual(['user:1', 'user:10', 'user:2']);
    expect(await store.keys('nothing:')).toEqual([]);
  });

  it('serializes concurrent operations in call order', async () => {
    const store = createKvStore();
    const writes: Array<Promise<void>> = [];
    for (let i = 0; i < 50; i += 1) writes.push(store.set('counter', i));
    await Promise.all(writes);

    expect(await store.get('counter')).toBe(49);
  });
});

describe('KvStore · namespaces', () => {
  it('isolates logical keys between namespaces', async () => {
    const a = createKvStore('a');
    const b = createKvStore('b');
    const plain = createKvStore();

    await a.set('shared', 'from-a');
    await b.set('shared', 'from-b');
    await plain.set('shared', 'from-plain');

    expect(await a.get('shared')).toBe('from-a');
    expect(await b.get('shared')).toBe('from-b');
    expect(await plain.get('shared')).toBe('from-plain');

    await a.delete('shared');
    expect(await a.get('shared')).toBeUndefined();
    expect(await b.get('shared')).toBe('from-b');
  });

  it('only exposes its own namespace when rehydrating foreign snapshot data', async () => {
    const source = createKvStore('a');
    await source.set('k', 1);

    const restored = createKvStore('b', source.snapshot());
    expect(await restored.get('k')).toBeUndefined();
    expect(await restored.keys()).toEqual([]);
  });
});

describe('KvStore · transactions', () => {
  it('commits staged writes and deletes when the callback resolves', async () => {
    const store = createKvStore('tx');
    await store.set('removed', true);

    const result = await store.transaction(async (tx) => {
      tx.set('added', { n: 1 });
      tx.set('updated', 'new');
      tx.delete('removed');
      await Promise.resolve();
      return 'committed';
    });

    expect(result).toBe('committed');
    expect(await store.get('added')).toEqual({ n: 1 });
    expect(await store.get('updated')).toBe('new');
    expect(await store.get('removed')).toBeUndefined();
  });

  it('rolls back completely when the callback throws', async () => {
    const store = createKvStore();
    await store.set('kept', 'original');

    await expect(
      store.transaction((tx) => {
        tx.set('kept', 'changed');
        tx.set('added', 1);
        tx.delete('kept');
        throw new Error('boom');
      }),
    ).rejects.toThrow('boom');

    expect(await store.get('kept')).toBe('original');
    expect(await store.get('added')).toBeUndefined();
  });

  it('rolls back when an async callback rejects', async () => {
    const store = createKvStore();

    await expect(
      store.transaction(async (tx) => {
        tx.set('x', 1);
        await Promise.resolve();
        throw new Error('async boom');
      }),
    ).rejects.toThrow('async boom');

    expect(await store.get('x')).toBeUndefined();
  });

  it('reads staged values before committed ones', async () => {
    const store = createKvStore();
    await store.set('k', 'committed');
    await store.set('gone', 1);

    await store.transaction((tx) => {
      expect(tx.get('k')).toBe('committed');

      tx.set('k', 'staged');
      expect(tx.get('k')).toBe('staged');

      tx.set('fresh', [1, 2]);
      expect(tx.get('fresh')).toEqual([1, 2]);
      expect(tx.keys('f')).toEqual(['fresh']);

      expect(tx.delete('gone')).toBe(true);
      expect(tx.delete('gone')).toBe(false);
      expect(tx.delete('never')).toBe(false);
      expect(tx.get('gone')).toBeUndefined();
      expect(tx.keys()).toEqual(['fresh', 'k']);
    });

    expect(await store.get('k')).toBe('staged');
    expect(await store.get('fresh')).toEqual([1, 2]);
    expect(await store.get('gone')).toBeUndefined();
  });

  it('keeps staged reads visible across awaits', async () => {
    const store = createKvStore();

    await store.transaction(async (tx) => {
      tx.set('a', 1);
      await Promise.resolve();
      expect(tx.get('a')).toBe(1);
      tx.set('a', 2);
      await Promise.resolve();
      expect(tx.get('a')).toBe(2);
    });

    expect(await store.get('a')).toBe(2);
  });

  it('rejects nested transactions', async () => {
    const store = createKvStore();

    await expect(
      store.transaction(async () => {
        await store.transaction(() => 1);
      }),
    ).rejects.toThrow(/nested/i);

    await expect(store.transaction(() => store.transaction(() => 1))).rejects.toThrow(/nested/i);
  });

  it('rejects nested transactions after an await', async () => {
    const store = createKvStore();

    await expect(
      store.transaction(async () => {
        await Promise.resolve();
        await store.transaction(() => 1);
      }),
    ).rejects.toThrow(/nested/i);
  });

  it('serializes transactions queued in the same tick', async () => {
    const store = createKvStore();

    const first = store.transaction((tx) => {
      tx.set('a', 1);
    });
    const second = store.transaction((tx) => {
      tx.set('b', 2);
    });

    await Promise.all([first, second]);
    expect(await store.keys()).toEqual(['a', 'b']);
  });

  it('keeps the store usable after a rejected transaction', async () => {
    const store = createKvStore();

    await expect(
      store.transaction(() => {
        throw new Error('bad');
      }),
    ).rejects.toThrow('bad');

    await store.set('ok', true);
    expect(await store.get('ok')).toBe(true);

    await store.transaction((tx) => tx.set('ok', false));
    expect(await store.get('ok')).toBe(false);
  });
});

describe('KvStore · snapshot', () => {
  it('returns the raw namespaced map with sorted keys', async () => {
    const store = createKvStore('world');
    await store.set('b', { n: 2 });
    await store.set('a', [1, 2]);
    await store.set('c', null);

    const snapshot = store.snapshot();
    expect(snapshot).toEqual({
      'world:a': '[1,2]',
      'world:b': '{"n":2}',
      'world:c': 'null',
    });
    expect(Object.keys(snapshot)).toEqual(['world:a', 'world:b', 'world:c']);
  });

  it('round-trips through createKvStore', async () => {
    const source = createKvStore('ns');
    await source.set('one', { a: 1 });
    await source.set('two', [true, false]);

    const restored = createKvStore('ns', source.snapshot());
    expect(await restored.get('one')).toEqual({ a: 1 });
    expect(await restored.get('two')).toEqual([true, false]);
    expect(await restored.keys()).toEqual(['one', 'two']);
  });

  it('rejects invalid JSON in initial data', () => {
    expect(() => createKvStore('ns', { 'ns:broken': '{not json' })).toThrow(/valid JSON/);
    expect(() => createKvStore('ns', { 'ns:empty': '' })).toThrow(/valid JSON/);
  });
});
