import { createSandbox } from './sandbox';
import type { Sandbox } from './sandbox';
import { createKvStore } from './kv';
import { applyAction } from '../engine/world';
import type { SandboxRequest, SandboxResponse } from './workerProtocol';

/**
 * Sandbox Web Worker entry: owns a WorldState clone and executes player or
 * LLM-authored TypeScript against it. The worker is the isolation boundary -
 * scripts cannot reach the host page's localStorage (and therefore the BYOK
 * key), and terminating the worker kills synchronous infinite loops.
 */

interface WorkerScope {
  postMessage(message: SandboxResponse): void;
  addEventListener(type: 'message', listener: (event: MessageEvent<unknown>) => void): void;
}

const scope = globalThis as unknown as WorkerScope;

let sandbox: Sandbox | null = null;

scope.addEventListener('message', (event) => {
  void handle(event.data as SandboxRequest);
});

function fail(id: number, message: string): void {
  scope.postMessage({ type: 'error', id, message });
}

async function handle(message: SandboxRequest): Promise<void> {
  const { id } = message;
  switch (message.type) {
    case 'init':
      sandbox = createSandbox({
        world: message.world,
        scripts: message.scripts,
        ...(message.db
          ? { db: createKvStore(`sandbox:${message.world.seed}`, message.db) }
          : {}),
      });
      scope.postMessage({ type: 'ready', id, scripts: sandbox.vfs.list('/scripts/') });
      return;
    case 'run': {
      if (!sandbox) {
        fail(id, 'sandbox not initialized');
        return;
      }
      const result = await sandbox.runScripts();
      scope.postMessage({ type: 'run-result', id, world: sandbox.world, result });
      return;
    }
    case 'tick': {
      if (!sandbox) {
        fail(id, 'sandbox not initialized');
        return;
      }
      await sandbox.step();
      scope.postMessage({
        type: 'tick-result',
        id,
        world: sandbox.world,
        logs: sandbox.logs().slice(-50),
        errors: sandbox.errors().slice(-20),
        hud: [...sandbox.hud.entries()],
        profiles: sandbox.profiles(),
      });
      return;
    }
    case 'exec': {
      if (!sandbox) {
        fail(id, 'sandbox not initialized');
        return;
      }
      const ok = applyAction(sandbox.world, message.action);
      scope.postMessage({ type: 'exec-result', id, ok, world: sandbox.world });
      return;
    }
    case 'stop':
      sandbox?.stop();
      sandbox = null;
      return;
    case 'snapshot':
      if (!sandbox) {
        fail(id, 'sandbox not initialized');
        return;
      }
      scope.postMessage({
        type: 'snapshot-result',
        id,
        world: sandbox.world,
        db: sandbox.db.snapshot(),
        scripts: sandbox.vfs.snapshot(),
      });
      return;
  }
}
