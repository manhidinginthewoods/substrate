import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createSandbox } from '../../src/runtime/sandbox';
import { STARTER_SCRIPTS } from '../../src/runtime/vfs';
import { createWorld } from '../../src/engine/world';

describe('script sandbox', () => {
  it('runs scripts and dispatches tick handlers against the live world', async () => {
    const world = createWorld(5);
    const sandbox = createSandbox({
      world,
      scripts: {
        '/scripts/trader.ts': `
          ctx.events.on('tick', async () => {
            await ctx.market.trade('EQ:AETH', 'buy', 1, { orderKind: 'market', jitterMs: 137 });
          });
        `,
      },
    });
    const result = await sandbox.runScripts();
    expect(result.ok).toBe(true);
    const profile = sandbox.profiles().find((p) => p.script === '/scripts/trader.ts');
    expect(profile).toBeDefined();
    expect(profile?.durationMs).toBeGreaterThanOrEqual(0);
    await sandbox.dispatchTick();
    await sandbox.dispatchTick();
    expect(world.player.tradeTicks).toHaveLength(2);
    expect(world.player.positions['EQ:AETH']?.qty).toBeGreaterThan(0);
  });

  it('isolates compile failures while healthy scripts still run', async () => {
    const world = createWorld(6);
    const sandbox = createSandbox({
      world,
      scripts: {
        '/scripts/broken.ts': 'const x: = 1;',
        '/scripts/good.ts': `await ctx.db.set('answer', 42); ctx.log.info('healthy');`,
      },
    });
    const result = await sandbox.runScripts();
    expect(result.ok).toBe(false);
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0]).toContain('/scripts/broken.ts');
    expect(await sandbox.db.get('answer')).toBe(42);
    expect(sandbox.logs().some((l) => l.message === 'healthy')).toBe(true);
  });

  it('times out hanging scripts without killing the sandbox', async () => {
    const world = createWorld(7);
    const sandbox = createSandbox({
      world,
      timeoutMs: 25,
      scripts: {
        '/scripts/hang.ts': 'await new Promise<void>(() => {});',
        '/scripts/late.ts': `await ctx.db.set('late', true);`,
      },
    });
    const started = Date.now();
    const result = await sandbox.runScripts();
    expect(Date.now() - started).toBeLessThan(1500);
    expect(result.ok).toBe(false);
    expect(result.errors.join(' ')).toContain('timed out');
    expect(await sandbox.db.get('late')).toBe(true);
  });

  it('respects once semantics and unsubscribe during dispatch', async () => {
    const world = createWorld(8);
    const sandbox = createSandbox({
      world,
      scripts: {
        '/scripts/events.ts': `
          ctx.events.once('tick', () => { ctx.log.info('once'); });
          const off = ctx.events.on('tick', () => { ctx.log.info('on'); off(); });
        `,
      },
    });
    await sandbox.runScripts();
    await sandbox.dispatchTick();
    await sandbox.dispatchTick();
    const messages = sandbox.logs().map((l) => l.message);
    expect(messages.filter((m) => m === 'once')).toHaveLength(1);
    expect(messages.filter((m) => m === 'on')).toHaveLength(1);
  });

  it('advances the world before dispatching, so scripts see the new tick', async () => {
    const world = createWorld(9);
    const sandbox = createSandbox({
      world,
      scripts: {
        '/scripts/clock.ts': `ctx.events.on('tick', () => { void ctx.db.set('tick', ctx.tick); });`,
      },
    });
    await sandbox.runScripts();
    await sandbox.step();
    expect(await sandbox.db.get('tick')).toBe(1);
    expect(world.tick).toBe(1);
  });

  it('exposes hud panels and a writable virtual repo', async () => {
    const world = createWorld(10);
    const sandbox = createSandbox({
      world,
      scripts: {
        '/scripts/ui.ts': `
          ctx.hud.panel('pnl', { type: 'gauge', title: 'PnL', data: { value: 10, max: 100 } });
          await ctx.repo.write('/scripts/note.ts', '// written by script');
        `,
      },
    });
    await sandbox.runScripts();
    expect(sandbox.hud.get('pnl')?.title).toBe('PnL');
    expect(sandbox.vfs.read('/scripts/note.ts')).toBe('// written by script');
  });

  it('implements every top-level member declared in sdk.d.ts', () => {
    const world = createWorld(11);
    const sandbox = createSandbox({ world, scripts: {} });
    const dts = readFileSync(join(process.cwd(), 'src/runtime/sdk.d.ts'), 'utf8');
    const start = dts.indexOf('interface SubstrateContext {');
    expect(start).toBeGreaterThan(-1);
    const declared = new Set<string>();
    for (const line of dts.slice(start).split('\n')) {
      if (line === '}') break;
      const field = /^  (?:readonly )?([A-Za-z][A-Za-z0-9]*)\??:/.exec(line);
      const method = /^  ([A-Za-z][A-Za-z0-9]*)\??\(/.exec(line);
      const name = field?.[1] ?? method?.[1];
      if (name) declared.add(name);
    }
    expect(declared.size).toBeGreaterThan(15);
    const actual = new Set(Object.keys(sandbox.context));
    for (const name of declared) {
      expect(actual.has(name), `missing ctx.${name}`).toBe(true);
    }
  });

  it('hides unrevealed clusters and unaudited purity from scripts', async () => {
    const world = createWorld(12);
    const sandbox = createSandbox({ world, scripts: {} });
    expect(sandbox.context.grid.regions()).toHaveLength(6);
    expect(sandbox.context.data.purity('vektorfeed-tier2')).toBeNull();
    const audited = await sandbox.context.osint.auditVendor('vektorfeed-tier2');
    expect(audited).not.toBeNull();
    expect(sandbox.context.data.purity('vektorfeed-tier2')).not.toBeNull();
  });

  it('runs the shipped starter repo cleanly for several ticks', async () => {
    const world = createWorld(13);
    const sandbox = createSandbox({ world, scripts: STARTER_SCRIPTS });
    const result = await sandbox.runScripts();
    expect(result.errors).toEqual([]);
    for (let i = 0; i < 5; i += 1) await sandbox.dispatchTick();
    expect(sandbox.errors()).toEqual([]);
  });
});
