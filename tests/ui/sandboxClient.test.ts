import { describe, expect, it } from 'vitest';
import { createSandboxClient } from '../../src/ui/sandboxClient';
import { createWorld } from '../../src/engine/world';
import type { SandboxRequest, SandboxResponse } from '../../src/runtime/workerProtocol';

class FakeWorker {
  private readonly listeners: Array<(event: { data: SandboxResponse }) => void> = [];
  readonly posted: SandboxRequest[] = [];
  terminated = false;
  private world = createWorld(2);

  addEventListener(type: string, listener: (event: { data: SandboxResponse }) => void): void {
    if (type === 'message') this.listeners.push(listener);
  }

  private reply(response: SandboxResponse): void {
    for (const listener of this.listeners) listener({ data: response });
  }

  postMessage(message: SandboxRequest): void {
    this.posted.push(message);
    queueMicrotask(() => {
      switch (message.type) {
        case 'init':
          this.world = message.world;
          this.reply({ type: 'ready', id: message.id, scripts: ['/scripts/a.ts'] });
          break;
        case 'run':
          this.reply({
            type: 'run-result',
            id: message.id,
            world: this.world,
            result: { ok: true, errors: [], scripts: ['/scripts/a.ts'], profiles: [], timings: [] },
          });
          break;
        case 'tick': {
          const next = structuredClone(this.world);
          next.tick += 1;
          this.world = next;
          this.reply({ type: 'tick-result', id: message.id, world: next, logs: [], errors: [], hud: [], profiles: [] });
          break;
        }
        case 'exec': {
          const next = structuredClone(this.world);
          next.flags.autopilotEnabled = message.action.type === 'set-autopilot' ? message.action.enabled : false;
          this.world = next;
          this.reply({ type: 'exec-result', id: message.id, ok: true, world: next });
          break;
        }
        case 'stop':
          break;
      }
    });
  }

  terminate(): void {
    this.terminated = true;
  }
}

describe('sandbox client', () => {
  it('falls back to in-process execution when no Worker exists', async () => {
    const world = createWorld(5);
    const client = createSandboxClient(world, {
      '/scripts/trader.ts': `ctx.events.on('tick', async () => { await ctx.market.trade('EQ:AETH', 'buy', 1, { orderKind: 'market' }); });`,
    });
    expect(client.mode).toBe('in-process');
    const init = await client.start();
    expect(init.scripts).toContain('/scripts/trader.ts');
    expect(init.errors).toEqual([]);
    const first = await client.tick();
    expect(first.world.tick).toBe(1);
    const second = await client.tick();
    expect(second.world.player.tradeTicks.length).toBeGreaterThanOrEqual(1);
    const exec = await client.exec({ type: 'set-guardrails', maxDrawdown: 0.2, maxAuditHeat: 55 });
    expect(exec.ok).toBe(true);
    expect(exec.world.player.doctrineGuardrails.maxAuditHeat).toBe(55);
    client.stop();
  });

  it('speaks the worker protocol with an injected worker', async () => {
    const fake = new FakeWorker();
    const client = createSandboxClient(
      createWorld(3),
      { '/scripts/a.ts': '// a' },
      { workerFactory: () => fake as unknown as Worker },
    );
    expect(client.mode).toBe('worker');
    const init = await client.start();
    expect(init.scripts).toEqual(['/scripts/a.ts']);
    const tick = await client.tick();
    expect(tick.world.tick).toBe(1);
    const exec = await client.exec({ type: 'set-autopilot', enabled: true });
    expect(exec.ok).toBe(true);
    expect(exec.world.flags.autopilotEnabled).toBe(true);
    client.stop();
    expect(fake.terminated).toBe(true);
    expect(fake.posted.map((m) => m.type)).toEqual(['init', 'run', 'tick', 'exec', 'stop']);
  });
});
