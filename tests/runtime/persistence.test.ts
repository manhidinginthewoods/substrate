import { describe, expect, it } from 'vitest';
import { createPersistence } from '../../src/runtime/persistence';
import type { SaveGame } from '../../src/runtime/persistence';
import { createWorld } from '../../src/engine/world';

function makeSave(overrides: Partial<SaveGame> = {}): SaveGame {
  const world = createWorld(77);
  world.tick = 42;
  return {
    version: 1,
    savedAt: 1_700_000_000_000,
    seed: world.seed,
    tick: world.tick,
    preset: 'scratch',
    activeCrisis: 'crisis-1-ghost-slippage',
    world,
    scripts: { '/scripts/trader.ts': 'ctx.log.info("hi");' },
    db: { 'trader:state': '{"lastTick":41}' },
    ...overrides,
  };
}

describe('persistence (memory fallback)', () => {
  it('names its backend and reports availability honestly', () => {
    const memory = createPersistence({ indexedDB: null });
    expect(memory.backend).toBe('memory');
    expect(memory.available()).toBe(false);
  });

  it('round-trips a save through the slot', async () => {
    const persistence = createPersistence({ indexedDB: null });
    expect(await persistence.load()).toBeNull();
    const game = makeSave();
    await persistence.save(game);
    const loaded = await persistence.load();
    expect(loaded?.seed).toBe(game.seed);
    expect(loaded?.tick).toBe(42);
    expect(loaded?.scripts['/scripts/trader.ts']).toBe('ctx.log.info("hi");');
    expect(loaded?.db['trader:state']).toContain('lastTick');
  });

  it('summarizes the saved empire', async () => {
    const persistence = createPersistence({ indexedDB: null });
    await persistence.save(makeSave());
    const summaries = await persistence.list();
    expect(summaries).toHaveLength(1);
    expect(summaries[0]?.tick).toBe(42);
    expect(summaries[0]?.preset).toBe('scratch');
    expect(summaries[0]?.activeCrisis).toBe('crisis-1-ghost-slippage');
    expect(typeof summaries[0]?.capital).toBe('number');
  });

  it('wipes the slot', async () => {
    const persistence = createPersistence({ indexedDB: null });
    await persistence.save(makeSave());
    await persistence.wipe();
    expect(await persistence.load()).toBeNull();
    expect(await persistence.list()).toEqual([]);
  });

  it('exports and imports JSON', async () => {
    const persistence = createPersistence({ indexedDB: null });
    expect(await persistence.exportJson()).toBeNull();
    await persistence.save(makeSave());
    const json = await persistence.exportJson();
    expect(json).toContain('"version": 1');
    await persistence.wipe();
    const imported = await persistence.importJson(json ?? '{}');
    expect(imported.tick).toBe(42);
    expect((await persistence.load())?.tick).toBe(42);
  });

  it('rejects malformed and hostile payloads', async () => {
    const persistence = createPersistence({ indexedDB: null });
    await expect(persistence.importJson('{not json')).rejects.toThrow(/invalid JSON/);
    await expect(persistence.importJson(JSON.stringify({ version: 2 }))).rejects.toThrow(/unsupported version/);
    const bad = makeSave() as unknown as Record<string, unknown>;
    bad['scripts'] = { '/scripts/x.ts': 42 };
    await expect(persistence.importJson(JSON.stringify(bad))).rejects.toThrow(/scripts/);
    const noWorld = { ...makeSave(), world: undefined };
    await expect(persistence.importJson(JSON.stringify(noWorld))).rejects.toThrow(/missing world/);
  });

  it('round-trips a megabyte-scale script repo', async () => {
    const persistence = createPersistence({ indexedDB: null });
    const big = makeSave({ scripts: { '/scripts/big.ts': 'x'.repeat(1_000_000) } });
    await persistence.save(big);
    const loaded = await persistence.load();
    expect(loaded?.scripts['/scripts/big.ts']?.length).toBe(1_000_000);
  });

  it('round-trips campaign progress', async () => {    const persistence = createPersistence({ indexedDB: null });
    await persistence.save(
      makeSave({
        campaign: {
          acts: {
            'crisis-1-ghost-slippage': {
              crisisId: 'crisis-1-ghost-slippage',
              clearedAtTick: 12,
              bestEquityGain: 500,
              peakHeat: 40,
              mode: 'detective',
            },
          },
          distilledAwarded: 2,
        },
      }),
    );
    const loaded = await persistence.load();
    expect(loaded?.campaign?.distilledAwarded).toBe(2);
    expect(loaded?.campaign?.acts['crisis-1-ghost-slippage']?.bestEquityGain).toBe(500);
    expect(loaded?.campaign?.acts['crisis-1-ghost-slippage']?.mode).toBe('detective');
  });

  it('round-trips codex unlocks', async () => {
    const persistence = createPersistence({ indexedDB: null });
    await persistence.save(makeSave({ codex: ['era-1', 'rival-kestrel'] }));
    expect((await persistence.load())?.codex).toEqual(['era-1', 'rival-kestrel']);
  });

  it('preserves synthesized custom models inside the world', async () => {
    const persistence = createPersistence({ indexedDB: null });
    const game = makeSave();
    game.world.customModels['custom/test-int4-1'] = {
      id: 'custom/test-int4-1',
      name: 'Test · INT4 · #1',
      vramGB: 3,
      tokPerSec: 300,
      baseP99Ms: 50,
      driftSensitivity: 1.4,
      quantization: 'q4',
      flops: 8,
      qualityMargin: 0.9,
      baseModelId: 'local/nano-8b-q4',
      precision: 'INT4',
      createdTick: 1,
    };
    await persistence.save(game);
    const loaded = await persistence.load();
    expect(loaded?.world.customModels['custom/test-int4-1']?.tokPerSec).toBe(300);
    expect(loaded?.world.customModels['custom/test-int4-1']?.driftSensitivity).toBe(1.4);
  });

  it('keeps the savedAt stamp and can fill it on import', async () => {
    const clock = () => 123_456;
    const persistence = createPersistence({ indexedDB: null, now: clock });
    await persistence.save(makeSave({ savedAt: 999 }));
    expect((await persistence.load())?.savedAt).toBe(999);
    const withoutStamp = makeSave() as unknown as Record<string, unknown>;
    delete withoutStamp['savedAt'];
    const imported = await persistence.importJson(JSON.stringify(withoutStamp));
    expect(imported.savedAt).toBe(123_456);
  });
});
