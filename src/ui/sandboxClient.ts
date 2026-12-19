/**
 * Sandbox client: the UI talks to this, never to the sandbox directly.
 *
 * In a browser it owns a dedicated Worker, so untrusted scripts cannot reach
 * `window`, `localStorage` or the BYOK key, and a runaway loop can be killed by
 * terminating the worker. In Node/jsdom tests (no Worker global) it falls back
 * to an in-process adapter with identical semantics.
 */

import { createSandbox } from '../runtime/sandbox';
import type { Sandbox, SandboxLogEntry } from '../runtime/sandbox';
import type { FlamegraphRow } from '../runtime/profiler';
import { createKvStore } from '../runtime/kv';
import { applyAction } from '../engine/world';
import type { PlayerAction, WorldState } from '../engine/types';
import type { SandboxRequest, SandboxResponse } from '../runtime/workerProtocol';

export interface SandboxInitResult {
  world: WorldState;
  scripts: string[];
  errors: string[];
}

export interface SandboxTickResult {
  world: WorldState;
  logs: SandboxLogEntry[];
  errors: string[];
  hud: Record<string, SubstrateHudPanel>;
  profiles: FlamegraphRow[];
}

export interface SandboxExecResult {
  ok: boolean;
  world: WorldState;
}

export interface SandboxSnapshot {
  world: WorldState;
  db: Record<string, string>;
  scripts: Record<string, string>;
}

export interface SandboxClient {
  readonly mode: 'worker' | 'in-process';
  start(): Promise<SandboxInitResult>;
  tick(): Promise<SandboxTickResult>;
  exec(action: PlayerAction): Promise<SandboxExecResult>;
  snapshot(): Promise<SandboxSnapshot>;
  stop(): void;
}

export interface SandboxClientOptions {
  /** Injectable for tests; defaults to a Vite module worker when available. */
  workerFactory?: () => Worker;
  /** Restored ctx.db contents (from a save file). */
  db?: Record<string, string>;
}

function defaultWorkerFactory(): Worker | null {
  if (typeof Worker === 'undefined') return null;
  return new Worker(new URL('../runtime/sandbox.worker.ts', import.meta.url), { type: 'module' });
}

export function createSandboxClient(
  world: WorldState,
  scripts: Record<string, string>,
  options: SandboxClientOptions = {},
): SandboxClient {
  const factory = options.workerFactory ?? defaultWorkerFactory;
  const worker = factory();
  return worker
    ? new WorkerSandboxClient(worker, world, scripts, options.db)
    : new InProcessSandboxClient(world, scripts, options.db);
}

class InProcessSandboxClient implements SandboxClient {
  readonly mode = 'in-process' as const;
  private sandbox: Sandbox | null = null;

  constructor(
    private world: WorldState,
    private readonly scripts: Record<string, string>,
    private readonly db?: Record<string, string>,
  ) {}

  async start(): Promise<SandboxInitResult> {
    const sandbox = createSandbox({
      world: this.world,
      scripts: this.scripts,
      ...(this.db ? { db: createKvStore(`sandbox:${this.world.seed}`, this.db) } : {}),
    });
    this.sandbox = sandbox;
    const result = await sandbox.runScripts();
    this.world = sandbox.world;
    return { world: this.world, scripts: sandbox.vfs.list('/scripts/'), errors: result.errors };
  }

  async tick(): Promise<SandboxTickResult> {
    const sandbox = this.sandbox;
    if (!sandbox) throw new Error('sandbox not started');
    await sandbox.step();
    this.world = sandbox.world;
    const hud: Record<string, SubstrateHudPanel> = {};
    for (const [id, panel] of sandbox.hud) hud[id] = panel;
    return {
      world: this.world,
      logs: sandbox.logs().slice(-50),
      errors: sandbox.errors().slice(-20),
      hud,
      profiles: sandbox.profiles(),
    };
  }

  async exec(action: PlayerAction): Promise<SandboxExecResult> {
    const sandbox = this.sandbox;
    if (!sandbox) return { ok: false, world: this.world };
    const ok = applyAction(sandbox.world, action);
    this.world = sandbox.world;
    return { ok, world: this.world };
  }

  stop(): void {
    this.sandbox?.stop();
    this.sandbox = null;
  }

  async snapshot(): Promise<SandboxSnapshot> {
    const sandbox = this.sandbox;
    if (!sandbox) throw new Error('sandbox not started');
    return { world: sandbox.world, db: sandbox.db.snapshot(), scripts: sandbox.vfs.snapshot() };
  }
}

class WorkerSandboxClient implements SandboxClient {
  readonly mode = 'worker' as const;
  private world: WorldState;
  private seq = 0;
  private readonly pending = new Map<
    number,
    { resolve: (response: SandboxResponse) => void; reject: (error: Error) => void }
  >();
  private chain: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly worker: Worker,
    world: WorldState,
    private readonly scripts: Record<string, string>,
    private readonly db?: Record<string, string>,
  ) {
    this.world = world;
    worker.addEventListener('message', (event: MessageEvent<SandboxResponse>) => {
      const response = event.data;
      const entry = this.pending.get(response.id);
      if (!entry) return;
      this.pending.delete(response.id);
      if (response.type === 'error') entry.reject(new Error(response.message));
      else entry.resolve(response);
    });
  }

  /** Serialize requests: the worker handles one world mutation at a time. */
  private request(build: (id: number) => SandboxRequest): Promise<SandboxResponse> {
    const run = (): Promise<SandboxResponse> =>
      new Promise<SandboxResponse>((resolve, reject) => {
        this.seq += 1;
        const id = this.seq;
        this.pending.set(id, { resolve, reject });
        this.worker.postMessage(build(id));
      });
    const next = this.chain.then(run, run);
    this.chain = next.catch(() => undefined);
    return next;
  }

  async start(): Promise<SandboxInitResult> {
    const ready = await this.request((id) => ({
      type: 'init',
      id,
      world: this.world,
      scripts: this.scripts,
      ...(this.db ? { db: this.db } : {}),
    }));
    if (ready.type !== 'ready') throw new Error(`unexpected init response: ${ready.type}`);
    const run = await this.request((id) => ({ type: 'run', id }));
    if (run.type !== 'run-result') throw new Error(`unexpected run response: ${run.type}`);
    this.world = run.world;
    return { world: run.world, scripts: ready.scripts, errors: run.result.errors };
  }

  async tick(): Promise<SandboxTickResult> {
    const response = await this.request((id) => ({ type: 'tick', id }));
    if (response.type !== 'tick-result') throw new Error(`unexpected tick response: ${response.type}`);
    this.world = response.world;
    return {
      world: response.world,
      logs: response.logs,
      errors: response.errors,
      hud: Object.fromEntries(response.hud),
      profiles: response.profiles,
    };
  }

  async exec(action: PlayerAction): Promise<SandboxExecResult> {
    const response = await this.request((id) => ({ type: 'exec', id, action }));
    if (response.type !== 'exec-result') throw new Error(`unexpected exec response: ${response.type}`);
    this.world = response.world;
    return { ok: response.ok, world: response.world };
  }

  stop(): void {
    const id = (this.seq += 1);
    this.worker.postMessage({ type: 'stop', id } satisfies SandboxRequest);
    this.worker.terminate();
    for (const [, entry] of this.pending) entry.reject(new Error('sandbox stopped'));
    this.pending.clear();
  }

  async snapshot(): Promise<SandboxSnapshot> {
    const response = await this.request((id) => ({ type: 'snapshot', id }));
    if (response.type !== 'snapshot-result') throw new Error(`unexpected snapshot response: ${response.type}`);
    return { world: response.world, db: response.db, scripts: response.scripts };
  }
}
