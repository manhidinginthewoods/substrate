import { describe, expect, it } from 'vitest';
import { createWorld, runTicks } from '../../src/engine/world';
import { runHeadless } from '../../src/engine/simlab';
import type { PlayerAction, WorldState } from '../../src/engine/types';

const policy = (state: WorldState, i: number): PlayerAction[] => {
  const actions: PlayerAction[] = [];
  if (i % 7 === 0) {
    actions.push({ type: 'trade', instrument: 'EQ:AETH', side: 'buy', qty: 5, orderKind: 'market' });
  }
  const trader = state.agents.find((a) => a.role === 'TRADER');
  if (trader && i % 11 === 0) {
    actions.push({ type: 'consensus', agentId: trader.id, replicaCount: 3 });
  }
  return actions;
};

describe('deterministic replay', () => {
  it('is bit-identical across two runs of a mature empire', () => {
    const a = createWorld(2027, 'mature');
    const b = createWorld(2027, 'mature');
    runTicks(a, 90, policy);
    runTicks(b, 90, policy);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });

  it('continues identically after a structured clone', () => {
    const a = createWorld(31337, 'mature');
    runTicks(a, 30, policy);
    const clone = structuredClone(a);
    runTicks(a, 30, policy);
    runTicks(clone, 30, policy);
    expect(JSON.stringify(clone)).toBe(JSON.stringify(a));
  });

  it('diverges for different seeds', () => {
    const a = createWorld(1, 'mature');
    const b = createWorld(2, 'mature');
    runTicks(a, 20);
    runTicks(b, 20);
    expect(JSON.stringify(a)).not.toBe(JSON.stringify(b));
  });
});

describe('headless Sim-Lab', () => {
  it('is reproducible and does not mutate its source state', () => {
    const source = createWorld(777, 'mature');
    const before = JSON.stringify(source);
    const reportA = runHeadless(source, policy, { label: 'a', ticks: 60 });
    const reportB = runHeadless(source, policy, { label: 'b', ticks: 60 });
    expect(JSON.stringify(source)).toBe(before);
    expect({ ...reportA, label: 'x', wallMs: 0 }).toEqual({ ...reportB, label: 'x', wallMs: 0 });
    expect(reportA.ticks).toBe(60);
    expect(reportA.samples.length).toBeGreaterThan(5);
    expect(Number.isFinite(reportA.finalEquity)).toBe(true);
    expect(Number.isFinite(reportA.kwhCost)).toBe(true);
    expect(reportA.kwhCost).toBeGreaterThan(0);
  });

  it('runs four simulated hours quickly', () => {
    const source = createWorld(9, 'crisis');
    const report = runHeadless(source, () => [], { label: 'crisis', ticks: 240, sampleEvery: 10 });
    expect(report.samples.length).toBe(24);
    expect(report.peakHeat).toBeGreaterThanOrEqual(0);
    expect(report.peakHeat).toBeLessThanOrEqual(100);
  });
});
