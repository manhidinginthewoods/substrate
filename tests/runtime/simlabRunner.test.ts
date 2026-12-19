import { describe, expect, it } from 'vitest';
import { runScriptedRace } from '../../src/runtime/simlabRunner';
import { createWorld } from '../../src/engine/world';
import type { ScriptedRaceRequest } from '../../src/runtime/simlabRunner';

function makeRequest(): ScriptedRaceRequest {
  const world = createWorld(42, 'mature');
  const kestrel = world.rivals.kestrel;
  kestrel.revealed = true;
  kestrel.intel.frontRunBps = 8;
  return {
    world,
    baselineScripts: {
      '/scripts/trader.ts': `
        ctx.events.on('tick', async () => {
          if (ctx.tick % 30 !== 0) return;
          await ctx.market.trade('EQ:AETH', 'buy', 1, { orderKind: 'market' });
        });
      `,
    },
    candidateScripts: {
      '/scripts/trader.ts': `
        ctx.events.on('tick', async () => {
          if (ctx.tick % 30 !== 0) return;
          await ctx.market.trade('EQ:AETH', 'buy', 1, { orderKind: 'market', jitterMs: 250 });
        });
      `,
    },
    ticks: 120,
  };
}

describe('scripted Sim-Lab race', () => {
  it('is deterministic for the same world and scripts', async () => {
    const request = makeRequest();
    const first = await runScriptedRace(request);
    const second = await runScriptedRace(request);
    expect({ ...first.baseline, wallMs: 0 }).toEqual({ ...second.baseline, wallMs: 0 });
    expect({ ...first.candidate, wallMs: 0 }).toEqual({ ...second.candidate, wallMs: 0 });
    expect(first.winner).toBe(second.winner);
  });

  it('rewards jittered execution over a fixed cadence when Kestrel is front-running', async () => {
    const race = await runScriptedRace(makeRequest());
    expect(race.candidate.finalEquity).toBeGreaterThan(race.baseline.finalEquity);
    expect(race.winner).toBe('candidate');
    expect(race.equityGain).toBeGreaterThan(0);
    expect(race.baseline.frames.length).toBeGreaterThan(5);
    expect(race.candidate.kwhCost).toBeGreaterThan(0);
  });

  it('captures script errors but still completes the race', async () => {
    const race = await runScriptedRace({
      world: createWorld(7),
      baselineScripts: { '/scripts/bad.ts': 'const x: = ;' },
      candidateScripts: {},
      ticks: 10,
    });
    expect(race.baseline.scriptErrors.length).toBeGreaterThan(0);
    expect(race.candidate.scriptErrors).toHaveLength(0);
    expect(Number.isFinite(race.candidate.finalEquity)).toBe(true);
  });

  it('streams progress for both runs and never mutates the source world', async () => {
    const request = makeRequest();
    const before = JSON.stringify(request.world);
    const progress: string[] = [];
    await runScriptedRace(request, (p) => progress.push(p.run));
    expect(progress).toContain('baseline');
    expect(progress).toContain('candidate');
    expect(JSON.stringify(request.world)).toBe(before);
  });
});
