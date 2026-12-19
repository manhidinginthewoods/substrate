/**
 * Namespaced, JSON-serializing, transactional key-value store backing `ctx.db`.
 *
 * Stored keys are `${namespace}:${key}` (a store created without a namespace
 * keeps bare keys); callers only ever see logical keys. Every value is
 * JSON-encoded on write and decoded on read, so the backing data is plain
 * strings suitable for IndexedDB/localStorage persistence.
 *
 * All operations are funneled through one promise chain per store instance, so
 * writes never interleave. Transactions stage their writes in a private map and
 * commit atomically only when the callback fulfills; a throw or rejection
 * discards the whole stage.
 */

export interface KvTransaction {
  get<T = unknown>(key: string): T | undefined;
  set<T = unknown>(key: string, value: T): void;
  delete(key: string): boolean;
  keys(prefix?: string): string[];
}

export interface KvStore {
  get<T = unknown>(key: string): Promise<T | undefined>;
  set<T = unknown>(key: string, value: T): Promise<void>;
  delete(key: string): Promise<boolean>;
  keys(prefix?: string): Promise<string[]>;
  transaction<T>(fn: (tx: KvTransaction) => T | Promise<T>): Promise<T>;
  snapshot(): Record<string, string>;
}

type StagedOp =
  | { readonly kind: 'set'; readonly raw: string }
  | { readonly kind: 'delete' };

function encodeValue(key: string, value: unknown): string {
  const raw: string | undefined = JSON.stringify(value);
  if (raw === undefined) {
    throw new TypeError(`KvStore value for "${key}" is not JSON-serializable`);
  }
  return raw;
}

function decodeValue<T>(raw: string): T {
  const parsed: unknown = JSON.parse(raw);
  return parsed as T;
}

function compareKeys(a: string, b: string): number {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

export function createKvStore(namespace = '', initial: Record<string, string> = {}): KvStore {
  const prefix = namespace.length === 0 ? '' : `${namespace}:`;
  const data = new Map<string, string>();

  for (const [storedKey, raw] of Object.entries(initial)) {
    try {
      JSON.parse(raw);
    } catch {
      throw new SyntaxError(`KvStore initial value for "${storedKey}" is not valid JSON`);
    }
    data.set(storedKey, raw);
  }

  const toStoredKey = (key: string): string => `${prefix}${key}`;

  const toLogicalKey = (storedKey: string): string | null =>
    storedKey.startsWith(prefix) ? storedKey.slice(prefix.length) : null;

  const sortedLogicalKeys = (filter: string | undefined): string[] => {
    const result: string[] = [];
    for (const storedKey of data.keys()) {
      const key = toLogicalKey(storedKey);
      if (key === null) continue;
      if (filter !== undefined && !key.startsWith(filter)) continue;
      result.push(key);
    }
    return result.sort(compareKeys);
  };

  let tail: Promise<unknown> = Promise.resolve();

  function enqueue<T>(task: () => T | Promise<T>): Promise<T> {
    const result = tail.then(task);
    tail = result.then(
      () => undefined,
      () => undefined,
    );
    return result;
  }

  let activeTransaction = false;

  return {
    get<T = unknown>(key: string): Promise<T | undefined> {
      const storedKey = toStoredKey(key);
      return enqueue(() => {
        const raw = data.get(storedKey);
        return raw === undefined ? undefined : decodeValue<T>(raw);
      });
    },

    set<T = unknown>(key: string, value: T): Promise<void> {
      const storedKey = toStoredKey(key);
      return enqueue(() => {
        data.set(storedKey, encodeValue(key, value));
      });
    },

    delete(key: string): Promise<boolean> {
      const storedKey = toStoredKey(key);
      return enqueue(() => data.delete(storedKey));
    },

    keys(prefixFilter?: string): Promise<string[]> {
      return enqueue(() => sortedLogicalKeys(prefixFilter));
    },

    transaction<T>(fn: (tx: KvTransaction) => T | Promise<T>): Promise<T> {
      if (activeTransaction) {
        return Promise.reject(
          new Error('KvStore transaction cannot be nested inside another transaction'),
        );
      }

      return enqueue(async () => {
        activeTransaction = true;
        const staged = new Map<string, StagedOp>();

        const tx: KvTransaction = {
          get<U = unknown>(key: string): U | undefined {
            const storedKey = toStoredKey(key);
            const op = staged.get(storedKey);
            if (op !== undefined) {
              return op.kind === 'set' ? decodeValue<U>(op.raw) : undefined;
            }
            const raw = data.get(storedKey);
            return raw === undefined ? undefined : decodeValue<U>(raw);
          },

          set<U = unknown>(key: string, value: U): void {
            staged.set(toStoredKey(key), { kind: 'set', raw: encodeValue(key, value) });
          },

          delete(key: string): boolean {
            const storedKey = toStoredKey(key);
            const op = staged.get(storedKey);
            const existed = op === undefined ? data.has(storedKey) : op.kind === 'set';
            staged.set(storedKey, { kind: 'delete' });
            return existed;
          },

          keys(prefixFilter?: string): string[] {
            const merged = new Map<string, true>();
            for (const storedKey of data.keys()) {
              const key = toLogicalKey(storedKey);
              if (key !== null) merged.set(key, true);
            }
            for (const [storedKey, op] of staged) {
              const key = toLogicalKey(storedKey);
              if (key === null) continue;
              if (op.kind === 'set') merged.set(key, true);
              else merged.delete(key);
            }
            return [...merged.keys()]
              .filter((key) => prefixFilter === undefined || key.startsWith(prefixFilter))
              .sort(compareKeys);
          },
        };

        try {
          const result = await fn(tx);
          for (const [storedKey, op] of staged) {
            if (op.kind === 'set') data.set(storedKey, op.raw);
            else data.delete(storedKey);
          }
          return result;
        } finally {
          activeTransaction = false;
        }
      });
    },

    /**
     * Raw stored map (namespaced keys, JSON strings) with sorted keys.
     * Reflects the latest committed state; await pending operations first.
     */
    snapshot(): Record<string, string> {
      const entries = [...data.entries()].sort(([a], [b]) => compareKeys(a, b));
      return Object.fromEntries(entries);
    },
  };
}
