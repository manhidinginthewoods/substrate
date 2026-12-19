/**
 * Save-game persistence.
 *
 * One save slot holding the full empire: WorldState, /scripts/, ctx.db and
 * progression. Backed by IndexedDB in the browser and by an in-memory Map in
 * jsdom/Node (or any environment without `indexedDB`), with identical
 * semantics so the store and tests exercise the same code path.
 */

import type { WorldState } from '../engine/types';
import type { CampaignState } from '../engine/campaign';

export interface SaveGame {
  version: 1;
  savedAt: number;
  seed: number;
  tick: number;
  preset: 'crisis' | 'scratch';
  activeCrisis: string;
  /** Seed supplied by the player/link; crisis worlds derive their world seed. */
  rootSeed?: number;
  world: WorldState;
  scripts: Record<string, string>;
  db: Record<string, string>;
  campaign?: CampaignState;
  /** Unlocked Codex entry ids. */
  codex?: string[];
}

export interface SaveSummary {
  savedAt: number;
  tick: number;
  era: string;
  capital: number;
  preset: string;
  activeCrisis: string;
}

export interface Persistence {
  readonly backend: 'indexeddb' | 'memory';
  available(): boolean;
  list(): Promise<SaveSummary[]>;
  load(): Promise<SaveGame | null>;
  save(game: SaveGame): Promise<void>;
  wipe(): Promise<void>;
  exportJson(): Promise<string | null>;
  importJson(json: string): Promise<SaveGame>;
}

export interface PersistenceOptions {
  indexedDB?: IDBFactory | null;
  now?: () => number;
}

const DB_NAME = 'substrate-saves';
const DB_VERSION = 1;
const STORE = 'empire';
const KEY = 'primary';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isStringRecord(value: unknown): value is Record<string, string> {
  if (!isRecord(value)) return false;
  return Object.values(value).every((entry) => typeof entry === 'string');
}

function isCampaignLike(value: unknown): value is CampaignState {
  if (!isRecord(value)) return false;
  return isRecord(value['acts']) && typeof value['distilledAwarded'] === 'number';
}

/** Validate an untrusted JSON payload and rebuild a SaveGame from known fields. */
export function parseSaveGame(value: unknown, now: () => number = Date.now): SaveGame {
  if (!isRecord(value)) throw new Error('save: expected a JSON object');
  if (value['version'] !== 1) throw new Error(`save: unsupported version ${String(value['version'])}`);
  const world = value['world'];
  if (!isRecord(world)) throw new Error('save: missing world');
  if (typeof world['seed'] !== 'number' || typeof world['tick'] !== 'number') {
    throw new Error('save: world.seed and world.tick must be numbers');
  }
  const scripts = value['scripts'];
  if (!isStringRecord(scripts)) throw new Error('save: scripts must be a flat string map');
  const db = value['db'];
  if (!isStringRecord(db)) throw new Error('save: db must be a flat string map');
  const preset = value['preset'];
  if (preset !== 'crisis' && preset !== 'scratch') throw new Error('save: preset must be crisis or scratch');
  if (typeof value['activeCrisis'] !== 'string') throw new Error('save: activeCrisis must be a string');

  return {
    version: 1,
    savedAt: typeof value['savedAt'] === 'number' ? value['savedAt'] : now(),
    seed: world['seed'],
    tick: world['tick'],
    preset,
    activeCrisis: value['activeCrisis'],
    ...(typeof value['rootSeed'] === 'number' ? { rootSeed: value['rootSeed'] } : {}),
    world: world as unknown as WorldState,
    scripts: { ...scripts },
    db: { ...db },
    ...(isCampaignLike(value['campaign']) ? { campaign: value['campaign'] } : {}),
    ...(Array.isArray(value['codex']) && value['codex'].every((id) => typeof id === 'string')
      ? { codex: [...(value['codex'] as string[])] }
      : {}),
  };
}

interface Backend {
  kind: 'indexeddb' | 'memory';
  read(): Promise<SaveGame | null>;
  write(game: SaveGame): Promise<void>;
  clear(): Promise<void>;
}

function createMemoryBackend(): Backend {
  const slot = new Map<string, SaveGame>();
  return {
    kind: 'memory',
    async read() {
      return slot.get(KEY) ?? null;
    },
    async write(game) {
      slot.set(KEY, structuredClone(game));
    },
    async clear() {
      slot.clear();
    },
  };
}

function createIndexedDbBackend(factory: IDBFactory): Backend {
  let handle: Promise<IDBDatabase> | null = null;

  const open = (): Promise<IDBDatabase> => {
    if (handle) return handle;
    handle = new Promise<IDBDatabase>((resolve, reject) => {
      const request = factory.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () =>
        reject(new Error(`IndexedDB open failed: ${request.error?.message ?? 'unknown error'}`));
      request.onblocked = () => reject(new Error('IndexedDB open blocked by another tab'));
    });
    return handle;
  };

  const run = async <T>(mode: IDBTransactionMode, fn: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> => {
    const db = await open();
    return new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const request = fn(tx.objectStore(STORE));
      request.onsuccess = () => resolve(request.result);
      request.onerror = () =>
        reject(new Error(`IndexedDB request failed: ${request.error?.message ?? 'unknown error'}`));
      tx.onerror = () =>
        reject(new Error(`IndexedDB transaction failed: ${tx.error?.message ?? 'unknown error'}`));
      tx.onabort = () => reject(new Error('IndexedDB transaction aborted'));
    });
  };

  return {
    kind: 'indexeddb',
    async read() {
      const value: unknown = await run('readonly', (store) => store.get(KEY));
      if (value === undefined || value === null) return null;
      return parseSaveGame(value);
    },
    async write(game) {
      await run('readwrite', (store) => store.put(game, KEY));
    },
    async clear() {
      await run('readwrite', (store) => store.delete(KEY));
    },
  };
}

export function createPersistence(options: PersistenceOptions = {}): Persistence {
  const now = options.now ?? Date.now;
  const factory =
    options.indexedDB !== undefined
      ? options.indexedDB
      : typeof indexedDB === 'undefined'
        ? null
        : indexedDB;
  const backend: Backend = factory ? createIndexedDbBackend(factory) : createMemoryBackend();

  return {
    backend: backend.kind,
    available() {
      return backend.kind === 'indexeddb';
    },
    async list() {
      const game = await backend.read();
      if (!game) return [];
      return [
        {
          savedAt: game.savedAt,
          tick: game.tick,
          era: game.world.era,
          capital: game.world.player.capital,
          preset: game.preset,
          activeCrisis: game.activeCrisis,
        },
      ];
    },
    load() {
      return backend.read();
    },
    save(game) {
      return backend.write(game);
    },
    wipe() {
      return backend.clear();
    },
    async exportJson() {
      const game = await backend.read();
      return game ? JSON.stringify(game, null, 2) : null;
    },
    async importJson(json) {
      let parsed: unknown;
      try {
        parsed = JSON.parse(json);
      } catch {
        throw new Error('save: invalid JSON');
      }
      const game = parseSaveGame(parsed, now);
      await backend.write(game);
      return game;
    },
  };
}
