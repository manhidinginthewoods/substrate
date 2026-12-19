/**
 * Sim-Lab services: run the deterministic 200x race or the Context Ablation
 * Arena, streaming progress into the Zustand store.
 *
 * In a browser both run in `simlab.worker.ts` so the UI stays at 60fps; in
 * tests/headless there is no Worker global, so the same calls run the direct
 * engine loop instead. Behavior is identical either way - the worker only
 * moves the exact same functions off the main thread.
 */

import { useSubstrate } from './store';
import { runScriptedRace } from '../runtime/simlabRunner';
import type { ScriptedRaceRequest, ScriptedRaceResult, SimlabProgressFn } from '../runtime/simlabRunner';
import { runAblation } from '../engine/ablation';
import type { AblationOptions, AblationResult } from '../engine/ablation';
import { generateWorldLedger, generateForgedLedger } from '../engine/haystack';
import type { CrisisId, LedgerOptions, WorldLedger } from '../engine/haystack';
import { applyPatches } from '../architect/patchEngine';
import { createVfs } from '../runtime/vfs';
import type { SimlabWorkerRequest, SimlabWorkerResponse } from '../runtime/simlabProtocol';

export interface SimlabTransport {
  race(request: ScriptedRaceRequest, onProgress?: SimlabProgressFn): Promise<ScriptedRaceResult>;
  ablation(options: AblationOptions): Promise<AblationResult>;
  ledger(options: LedgerOptions, forgeVectors?: CrisisId[]): Promise<WorldLedger>;
}

class DirectTransport implements SimlabTransport {
  race(request: ScriptedRaceRequest, onProgress?: SimlabProgressFn): Promise<ScriptedRaceResult> {
    return runScriptedRace(request, onProgress);
  }

  async ablation(options: AblationOptions): Promise<AblationResult> {
    return runAblation(options);
  }

  async ledger(options: LedgerOptions, forgeVectors?: CrisisId[]): Promise<WorldLedger> {
    if (forgeVectors && forgeVectors.length > 0) {
      return generateForgedLedger({ seed: options.seed, crisisIds: forgeVectors, targetTokens: options.targetTokens ?? 200_000 });
    }
    return generateWorldLedger(options);
  }
}

class WorkerTransport implements SimlabTransport {
  constructor(private readonly factory: () => Worker) {}

  race(request: ScriptedRaceRequest, onProgress?: SimlabProgressFn): Promise<ScriptedRaceResult> {
    return new Promise<ScriptedRaceResult>((resolve, reject) => {
      const worker = this.factory();
      worker.addEventListener('message', (event: MessageEvent<SimlabWorkerResponse>) => {
        const message = event.data;
        if (message.type === 'progress') {
          onProgress?.(message.progress);
          return;
        }
        if (message.type === 'race-result') {
          worker.terminate();
          resolve(message.result);
          return;
        }
        if (message.type === 'error') {
          worker.terminate();
          reject(new Error(message.message));
          return;
        }
        if (message.type === 'cancelled') {
          worker.terminate();
          reject(new Error('Sim-Lab race cancelled'));
        }
      });
      const outgoing: SimlabWorkerRequest = { type: 'race', request };
      worker.postMessage(outgoing);
    });
  }

  ablation(options: AblationOptions): Promise<AblationResult> {
    return new Promise<AblationResult>((resolve, reject) => {
      const worker = this.factory();
      worker.addEventListener('message', (event: MessageEvent<SimlabWorkerResponse>) => {
        const message = event.data;
        if (message.type === 'ablation-result') {
          worker.terminate();
          resolve(message.result);
          return;
        }
        if (message.type === 'error') {
          worker.terminate();
          reject(new Error(message.message));
        }
      });
      const outgoing: SimlabWorkerRequest = { type: 'ablation', options };
      worker.postMessage(outgoing);
    });
  }

  ledger(options: LedgerOptions, forgeVectors?: CrisisId[]): Promise<WorldLedger> {
    return new Promise<WorldLedger>((resolve, reject) => {
      const worker = this.factory();
      worker.addEventListener('message', (event: MessageEvent<SimlabWorkerResponse>) => {
        const message = event.data;
        if (message.type === 'ledger-result') {
          worker.terminate();
          resolve(message.ledger);
          return;
        }
        if (message.type === 'error') {
          worker.terminate();
          reject(new Error(message.message));
        }
      });
      const outgoing: SimlabWorkerRequest = {
        type: 'ledger',
        options,
        ...(forgeVectors && forgeVectors.length > 0 ? { forgeVectors } : {}),
      };
      worker.postMessage(outgoing);
    });
  }
}

function defaultWorkerFactory(): Worker | null {
  if (typeof Worker === 'undefined') return null;
  return new Worker(new URL('../runtime/simlab.worker.ts', import.meta.url), { type: 'module' });
}

export function createSimlabTransport(workerFactory?: () => Worker | null): SimlabTransport {
  if (workerFactory) {
    const factory = workerFactory;
    return new WorkerTransport(() => {
      const worker = factory();
      if (!worker) throw new Error('Worker factory returned null');
      return worker;
    });
  }
  if (typeof Worker === 'undefined') return new DirectTransport();
  return new WorkerTransport(() => {
    const worker = defaultWorkerFactory();
    if (!worker) throw new Error('Web Workers are not available');
    return worker;
  });
}

const transport = createSimlabTransport();

function candidateScripts(baseline: Record<string, string>): Record<string, string> {
  const patches = useSubstrate.getState().pendingPatches;
  if (patches.length === 0) return baseline;
  const applied = applyPatches(createVfs(baseline), patches);
  if (!applied.ok) {
    throw new Error(`Candidate patch set does not compile: ${applied.errors.join(' · ')}`);
  }
  return applied.vfs.snapshot();
}

/** Race the current repo against the current repo + pending Savant patches. */
export async function runAbRace(): Promise<void> {
  const state = useSubstrate.getState();
  if (state.simlab.running) return;
  state.setSimlab({ running: true, progress: [], result: null, error: null });
  try {
    const baseline = state.vfs.snapshot();
    const candidate = candidateScripts(baseline);
    const result = await transport.race(
      { world: state.world, baselineScripts: baseline, candidateScripts: candidate, ticks: 240 },
      (progress) => {
        const current = useSubstrate.getState().simlab.progress;
        useSubstrate.getState().setSimlab({ progress: [...current.slice(-48), progress] });
      },
    );
    useSubstrate.getState().setSimlab({ running: false, result });
    await useSubstrate.getState().execAction({ type: 'record-simlab-result', equityGain: result.equityGain });
    if (result.equityGain > 0) {
      const detectiveActive = useSubstrate.getState().detective.active;
      await useSubstrate.getState().clearCampaignAct({
        crisisId: useSubstrate.getState().activeCrisis,
        equityGain: result.equityGain,
        peakHeat: result.candidate.peakHeat,
        mode: detectiveActive ? 'detective' : 'architect',
        tick: useSubstrate.getState().world.tick,
      });
      const detective = useSubstrate.getState().detective;
      if (detective.active) useSubstrate.getState().finishDetective('solved', result.equityGain);
    }
  } catch (error) {
    useSubstrate
      .getState()
      .setSimlab({ running: false, error: error instanceof Error ? error.message : String(error) });
  }
}

/** Run the three-regime ablation at the empire's current ledger scale. */
export async function runAblationArena(query?: string): Promise<void> {
  const state = useSubstrate.getState();
  if (state.simlab.ablationRunning) return;
  state.setSimlab({ ablationRunning: true, ablation: null, error: null });
  // Yield so the running state paints before the deterministic run blocks.
  await new Promise<void>((resolve) => setTimeout(resolve, 0));
  try {
    const result = await transport.ablation({
      seed: state.world.seed,
      crisisId: state.activeCrisis,
      targetTokens: Math.max(50_000, state.world.ledger.targetTokens || 1_842_610),
      ticks: 240,
      ...(query && query.trim().length > 0 ? { query: query.trim() } : {}),
      decoyDensity: state.decoyDensity,
    });
    useSubstrate.getState().setSimlab({ ablationRunning: false, ablation: result });
  } catch (error) {
    useSubstrate
      .getState()
      .setSimlab({ ablationRunning: false, error: error instanceof Error ? error.message : String(error) });
  }
}
