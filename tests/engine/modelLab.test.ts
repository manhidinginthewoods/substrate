import { describe, expect, it } from 'vitest';
import { applyAction, createWorld } from '../../src/engine/world';
import { MODEL_ZOO, createCustomModel, freeVram, previewQuantization, resolveModelSpec } from '../../src/engine/sla';
import { stepAgents } from '../../src/engine/agents';

describe('Model Lab', () => {
  it('resolves built-in and custom models consistently', () => {
    const world = createWorld(1, 'mature');
    expect(resolveModelSpec(world, 'local/nano-8b-q4')).toEqual(MODEL_ZOO['local/nano-8b-q4']);

    const custom = createCustomModel(world, 'local/forge-70b-fp8', 'INT4');
    world.customModels[custom.id] = custom;
    const resolved = resolveModelSpec(world, custom.id);
    expect(resolved.id).toBe(custom.id);
    expect(resolved.tokPerSec).toBe(custom.tokPerSec);
    expect(resolved.driftSensitivity).toBe(custom.driftSensitivity);
  });

  it('trades VRAM and drift against throughput across precisions', () => {
    const world = createWorld(1);
    const fp16 = previewQuantization(world, 'local/apex-405b-fp8', 'FP16');
    const int4 = previewQuantization(world, 'local/apex-405b-fp8', 'INT4');
    expect(int4.vramGB).toBeLessThan(fp16.vramGB);
    expect(int4.tokPerSec).toBeGreaterThan(fp16.tokPerSec);
    expect(int4.driftSensitivity).toBeGreaterThan(fp16.driftSensitivity);
    expect(int4.qualityMargin).toBeLessThan(fp16.qualityMargin);
  });

  it('synthesizes and places a custom model through the real action', () => {
    const world = createWorld(1, 'mature');
    const spot = Object.values(world.regions)
      .filter((region) => !region.darkFiber || region.revealed)
      .flatMap((region) => region.pods.map((pod) => ({ regionId: region.id, podId: pod.id, free: freeVram(pod) })))
      .find((candidate) => candidate.free >= 8);
    if (!spot) throw new Error('no pod with free VRAM');

    const ok = applyAction(world, {
      type: 'quantize-model',
      baseModelId: 'local/nano-8b-q4',
      precision: 'Q4',
      regionId: spot.regionId,
      podId: spot.podId,
    });
    expect(ok).toBe(true);

    const custom = Object.values(world.customModels)[0];
    expect(custom).toBeDefined();
    const allocation = Object.values(world.regions)
      .flatMap((region) => region.pods)
      .flatMap((pod) => pod.allocations)
      .find((entry) => entry.modelId === custom?.id);
    expect(allocation).toBeDefined();
    expect(allocation?.tokPerSec).toBe(custom?.tokPerSec);
  });

  it('elevates silent drift when low-precision models are in the fleet', () => {
    const clean = createWorld(5, 'mature');
    const quantized = createWorld(5, 'mature');
    const custom = createCustomModel(quantized, 'local/apex-405b-fp8', 'INT4');
    quantized.customModels[custom.id] = custom;

    for (let i = 0; i < 120; i += 1) {
      clean.tick = i;
      quantized.tick = i;
      stepAgents(clean);
      stepAgents(quantized);
    }
    const mean = (world: typeof clean): number =>
      world.agents.reduce((sum, agent) => sum + agent.trueCalibration, 0) / world.agents.length;
    expect(mean(quantized)).toBeLessThan(mean(clean));
  });
});
