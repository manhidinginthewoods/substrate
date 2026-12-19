import { describe, expect, it } from 'vitest';
import { createSimlabTransport } from '../../src/ui/simlabActions';
import { runScriptedRace } from '../../src/runtime/simlabRunner';
import type { ScriptedRaceResult } from '../../src/runtime/simlabRunner';
import { runAblation } from '../../src/engine/ablation';
import type { AblationResult } from '../../src/engine/ablation';
import { generateWorldLedger } from '../../src/engine/haystack';
import type { WorldLedger } from '../../src/engine/haystack';
import { createWorld } from '../../src/engine/world';
import type { SimlabWorkerRequest, SimlabWorkerResponse } from '../../src/runtime/simlabProtocol';

class FakeSimlabWorker {
  private readonly listeners: Array<(event: { data: SimlabWorkerResponse }) => void> = [];
  readonly posted: SimlabWorkerRequest[] = [];
  terminated = false;

  constructor(
    private readonly raceResult: ScriptedRaceResult,
    private readonly ablationResult: AblationResult,
    private readonly ledgerResult: WorldLedger,
  ) {}

  addEventListener(type: string, listener: (event: { data: SimlabWorkerResponse }) => void): void {
    if (type === 'message') this.listeners.push(listener);
  }

  private reply(response: SimlabWorkerResponse): void {
    for (const listener of this.listeners) listener({ data: response });
  }

  postMessage(message: SimlabWorkerRequest): void {
    this.posted.push(message);
    queueMicrotask(() => {
      if (message.type === 'race') {
        this.reply({ type: 'progress', progress: { run: 'baseline', tick: 0, equity: 100 } });
        this.reply({ type: 'race-result', result: this.raceResult });
      } else if (message.type === 'ablation') {
        this.reply({ type: 'ablation-result', result: this.ablationResult });
      } else if (message.type === 'ledger') {
        this.reply({ type: 'ledger-result', ledger: this.ledgerResult });
      }
    });
  }

  terminate(): void {
    this.terminated = true;
  }
}

describe('Sim-Lab transport', () => {
  it('drives the worker protocol for races and ablations', async () => {
    const race = await runScriptedRace({
      world: createWorld(1),
      baselineScripts: {},
      candidateScripts: {},
      ticks: 4,
    });
    const ablation = runAblation({
      seed: 1,
      crisisId: 'crisis-1-ghost-slippage',
      targetTokens: 20_000,
      ticks: 4,
    });
    const ledger = generateWorldLedger({
      seed: 1,
      crisisId: 'crisis-1-ghost-slippage',
      targetTokens: 20_000,
    });
    const fake = new FakeSimlabWorker(race, ablation, ledger);
    const transport = createSimlabTransport(() => fake as unknown as Worker);

    const progress: number[] = [];
    const raced = await transport.race(
      { world: createWorld(1), baselineScripts: {}, candidateScripts: {}, ticks: 4 },
      (p) => progress.push(p.tick),
    );
    expect(raced).toBe(race);
    expect(progress).toEqual([0]);

    const ablated = await transport.ablation({
      seed: 1,
      crisisId: 'crisis-1-ghost-slippage',
      targetTokens: 20_000,
      ticks: 4,
    });
    expect(ablated).toBe(ablation);
    const loaded = await transport.ledger({
      seed: 1,
      crisisId: 'crisis-1-ghost-slippage',
      targetTokens: 20_000,
    });
    expect(loaded).toBe(ledger);
    expect(fake.posted.map((m) => m.type)).toEqual(['race', 'ablation', 'ledger']);
    expect(fake.terminated).toBe(true);
  });

  it('runs the direct loop when workers are unavailable', async () => {
    const transport = createSimlabTransport();
    const result = await transport.race({
      world: createWorld(2),
      baselineScripts: {},
      candidateScripts: {},
      ticks: 3,
    });
    expect(result.baseline.frames.length).toBeGreaterThan(0);
    expect(Number.isFinite(result.baseline.finalEquity)).toBe(true);
  });
});
