/**
 * Script sandbox.
 *
 * This module is the body of `sandbox.worker.ts`: it compiles the virtual
 * /scripts repo, executes each script once with a `ctx` bound to a live
 * WorldState, and dispatches a `tick` event to registered handlers. It is
 * deliberately free of worker globals so it can be exercised in Node tests.
 *
 * Isolation boundary in production is the Web Worker (terminable, no DOM
 * access to the host page). Timeouts here catch async hangs; a synchronous
 * infinite loop is terminated by the worker boundary, not by this module.
 */

import { compileScript } from './compiler';
import { createEventBus } from './events';
import { createKvStore } from './kv';
import { createProfiler } from './profiler';
import { createVfs } from './vfs';
import { createSubstrateContext } from './context';
import { tickWorld } from '../engine/world';
import { totalAllocatedVram } from '../engine/sla';
import type { CompileDiagnostic } from './compiler';
import type { EventBus } from './events';
import type { KvStore } from './kv';
import type { FlamegraphRow, Profiler } from './profiler';
import type { Vfs } from './vfs';
import type { WorldState } from '../engine/types';

export interface SandboxLogEntry {
  script: string;
  level: 'info' | 'warn' | 'crit' | 'error';
  message: string;
  tick: number;
}

export interface SandboxTiming {
  script: string;
  ms: number;
}

export interface SandboxResult {
  ok: boolean;
  errors: string[];
  scripts: string[];
  profiles: FlamegraphRow[];
  timings: SandboxTiming[];
}

export interface SandboxOptions {
  world: WorldState;
  scripts: Record<string, string> | Vfs;
  /** Per-script wall-clock budget for the initial run. */
  timeoutMs?: number;
  /** Per-tick budget for the whole event dispatch. */
  tickTimeoutMs?: number;
  db?: KvStore;
}

export interface Sandbox {
  readonly world: WorldState;
  readonly vfs: Vfs;
  readonly db: KvStore;
  readonly events: EventBus;
  readonly hud: ReadonlyMap<string, SubstrateHudPanel>;
  readonly context: SubstrateContext;
  runScripts(): Promise<SandboxResult>;
  dispatchTick(): Promise<void>;
  /** Advance the world one tick, then let scripts react to it. */
  step(): Promise<void>;
  stop(): void;
  profiles(): FlamegraphRow[];
  logs(): SandboxLogEntry[];
  errors(): string[];
}

const DEFAULT_TIMEOUT_MS = 2_000;
const DEFAULT_TICK_TIMEOUT_MS = 500;

function isVfs(value: Vfs | Record<string, string>): value is Vfs {
  return typeof (value as Partial<Vfs>).list === 'function';
}

function describeError(error: unknown): string {
  if (error instanceof Error) return error.message;
  return String(error);
}

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

type AsyncScriptFn = (...args: unknown[]) => Promise<unknown>;
const AsyncFunctionCtor = Object.getPrototypeOf(async function noop() {}).constructor as new (
  ...args: string[]
) => AsyncScriptFn;

interface CompiledScript {
  path: string;
  js: string;
  ok: boolean;
  diagnostics: CompileDiagnostic[];
}

export function createSandbox(options: SandboxOptions): Sandbox {
  const world = options.world;
  const vfs = isVfs(options.scripts) ? options.scripts : createVfs(options.scripts);
  const db = options.db ?? createKvStore(`sandbox:${world.seed}`);
  const hud = new Map<string, SubstrateHudPanel>();
  const logs: SandboxLogEntry[] = [];
  const errorList: string[] = [];
  const timings: SandboxTiming[] = [];
  const profiler: Profiler = createProfiler();
  let stopped = false;

  const onError = (error: unknown, event: string): void => {
    errorList.push(`[event ${event}] ${describeError(error)}`);
  };
  const events = createEventBus(onError);

  const compiled: CompiledScript[] = vfs
    .list('/scripts/')
    .filter((path: string) => path.endsWith('.ts'))
    .map((path: string) => {
      const source = vfs.read(path) ?? '';
      const result = compileScript(source, path);
      return { path, js: result.js, ok: result.ok, diagnostics: result.diagnostics };
    });

  const log = (script: string, level: 'info' | 'warn' | 'crit' | 'error', message: string): void => {
    logs.push({ script, level, message, tick: world.tick });
    if (logs.length > 1000) logs.shift();
  };

  const makeContext = (scriptPath: string): SubstrateContext =>
    createSubstrateContext({
      world,
      vfs,
      db,
      events,
      hud,
      log: (level, message) => log(scriptPath, level, message),
      scriptPath,
    });

  const context = makeContext('<inspection>');

  async function runScripts(): Promise<SandboxResult> {
    for (const script of compiled) {
      if (stopped) break;
      if (!script.ok) {
        const diag = script.diagnostics[0];
        errorList.push(
          `${script.path}:${diag?.line ?? 1}:${diag?.column ?? 0} ${diag?.message ?? 'compile failed'}`,
        );
        continue;
      }
      const scriptCtx = makeContext(script.path);
      const moduleObj: { exports: unknown } = { exports: {} };
      const started = Date.now();
      profiler.beginScript(script.path);
      try {
        const fn = new AsyncFunctionCtor('ctx', 'module', 'exports', script.js);
        await withTimeout(
          fn(scriptCtx, moduleObj, moduleObj.exports),
          options.timeoutMs ?? DEFAULT_TIMEOUT_MS,
          `${script.path} run`,
        );
      } catch (error) {
        errorList.push(`${script.path}: ${describeError(error)}`);
        log(script.path, 'error', describeError(error));
      } finally {
        const elapsed = Date.now() - started;
        timings.push({ script: script.path, ms: elapsed });
        profiler.sampleEventLoopLag(0, elapsed);
        profiler.recordRoi(script.path, world.player.netPerHour, Math.max(1, world.metrics.powerMW * 60));
        profiler.recordSpan('execute', elapsed, {
          flops: world.metrics.pflops * (elapsed / 1000),
          vramGB: totalAllocatedVram(world),
        });
        profiler.endScript(script.path);
      }
    }
    return {
      ok: errorList.length === 0,
      errors: [...errorList],
      scripts: compiled.map((c) => c.path),
      profiles: profiler.flamegraph(),
      timings: [...timings],
    };
  }

  async function dispatchTick(): Promise<void> {
    if (stopped) return;
    try {
      await withTimeout(
        events.emit('tick', { tick: world.tick }),
        options.tickTimeoutMs ?? DEFAULT_TICK_TIMEOUT_MS,
        'tick dispatch',
      );
    } catch (error) {
      errorList.push(`tick ${world.tick}: ${describeError(error)}`);
    }
  }

  return {
    world,
    vfs,
    db,
    events,
    hud,
    context,
    runScripts,
    dispatchTick,
    async step() {
      tickWorld(world);
      await dispatchTick();
    },
    stop() {
      stopped = true;
      events.clear();
    },
    profiles: () => profiler.flamegraph(),
    logs: () => [...logs],
    errors: () => [...errorList],
  };
}
