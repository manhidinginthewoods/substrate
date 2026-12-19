import { runScriptedRace } from './simlabRunner';
import { runAblation } from '../engine/ablation';
import { generateWorldLedger, generateForgedLedger } from '../engine/haystack';
import type { SimlabWorkerRequest, SimlabWorkerResponse } from './simlabProtocol';

/**
 * Sim-Lab Web Worker entry. Runs the deterministic 200x race or the Context
 * Ablation Arena off the UI thread and streams progress frames back.
 *
 * Protocol: see `simlabProtocol.ts`.
 */

interface WorkerScope {
  postMessage(message: SimlabWorkerResponse): void;
  addEventListener(type: 'message', listener: (event: MessageEvent<unknown>) => void): void;
}

const scope = globalThis as unknown as WorkerScope;

let controller: AbortController | null = null;

scope.addEventListener('message', (event) => {
  void handle(event.data as SimlabWorkerRequest);
});

function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

async function handle(message: SimlabWorkerRequest): Promise<void> {
  switch (message.type) {
    case 'cancel':
      controller?.abort();
      return;
    case 'race': {
      controller = new AbortController();
      const signal = controller.signal;
      try {
        const result = await runScriptedRace(
          message.request,
          (progress) => scope.postMessage({ type: 'progress', progress }),
          signal,
        );
        scope.postMessage(signal.aborted ? { type: 'cancelled' } : { type: 'race-result', result });
      } catch (error) {
        scope.postMessage({ type: 'error', message: describeError(error) });
      }
      return;
    }
    case 'ablation': {
      try {
        const result = runAblation(message.options);
        scope.postMessage({ type: 'ablation-result', result });
      } catch (error) {
        scope.postMessage({ type: 'error', message: describeError(error) });
      }
      return;
    }
    case 'ledger': {
      try {
        const ledger =
          message.forgeVectors && message.forgeVectors.length > 0
            ? generateForgedLedger({
                seed: message.options.seed,
                crisisIds: message.forgeVectors,
                targetTokens: message.options.targetTokens ?? 200_000,
              })
            : generateWorldLedger(message.options);
        scope.postMessage({ type: 'ledger-result', ledger });
      } catch (error) {
        scope.postMessage({ type: 'error', message: describeError(error) });
      }
      return;
    }
  }
}
