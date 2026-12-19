/**
 * Inference SLA layer: model zoo, VRAM bin-packing, quantization and the
 * live contract exchange. Contracts are priced against real region latency,
 * thermals and pod headroom, not scripted numbers.
 */

import { rngFor } from './prng';
import { fiberLatencyMs } from './grid';
import type {
  BuiltinModelId,
  CustomModelRecord,
  EraId,
  ModelAllocation,
  ModelId,
  ModelPrecision,
  Quantization,
  RegionState,
  SlaContract,
  WorldState,
} from './types';

export interface ModelSpec {
  id: ModelId;
  name: string;
  /** VRAM at native quantization. */
  vramGB: number;
  tokPerSec: number;
  baseP99Ms: number;
  /** Higher = calibration decays faster under context pressure. */
  driftSensitivity: number;
  flops: number;
  quantization: Quantization;
  /** 0..1 quality of the served outputs; low-precision variants lose some. */
  qualityMargin?: number;
}

export const MODEL_ZOO: Record<BuiltinModelId, ModelSpec> = {
  'local/nano-8b-q4': {
    id: 'local/nano-8b-q4',
    name: 'NANO-8B-Q4',
    vramGB: 6,
    tokPerSec: 260,
    baseP99Ms: 45,
    driftSensitivity: 0.9,
    flops: 8,
    quantization: 'q4',
  },
  'local/core-32b-q4': {
    id: 'local/core-32b-q4',
    name: 'CORE-32B-Q4',
    vramGB: 22,
    tokPerSec: 110,
    baseP99Ms: 70,
    driftSensitivity: 0.55,
    flops: 32,
    quantization: 'q4',
  },
  'local/forge-70b-fp8': {
    id: 'local/forge-70b-fp8',
    name: 'FORGE-70B-FP8',
    vramGB: 78,
    tokPerSec: 58,
    baseP99Ms: 95,
    driftSensitivity: 0.35,
    flops: 70,
    quantization: 'fp8',
  },
  'local/apex-405b-fp8': {
    id: 'local/apex-405b-fp8',
    name: 'APEX-405B-FP8',
    vramGB: 420,
    tokPerSec: 18,
    baseP99Ms: 140,
    driftSensitivity: 0.08,
    flops: 405,
    quantization: 'fp8',
  },
};

/** Memory multiplier when re-quantizing a model relative to its native format. */
export const QUANT_VRAM_FACTOR: Record<Quantization, number> = {
  q4: 0.55,
  q8: 0.8,
  fp8: 1,
  fp16: 1.6,
};

/** Throughput multiplier when re-quantizing relative to native. */
export const QUANT_SPEED_FACTOR: Record<Quantization, number> = {
  q4: 1,
  q8: 0.78,
  fp8: 0.85,
  fp16: 0.55,
};

/**
 * Resolve a model id against the world: synthesized custom variants first,
 * then the built-in zoo. Every engine consumer goes through this.
 */
export function resolveModelSpec(state: WorldState, modelId: ModelId): ModelSpec {
  const custom = state.customModels?.[modelId];
  if (custom) {
    return {
      id: modelId,
      name: custom.name,
      vramGB: custom.vramGB,
      tokPerSec: custom.tokPerSec,
      baseP99Ms: custom.baseP99Ms,
      driftSensitivity: custom.driftSensitivity,
      flops: custom.flops,
      quantization: custom.quantization,
      qualityMargin: custom.qualityMargin,
    };
  }
  const builtin = MODEL_ZOO[modelId as BuiltinModelId];
  if (!builtin) throw new Error(`Unknown model: ${modelId}`);
  return builtin;
}

export function modelVram(
  state: WorldState,
  modelId: ModelId,
  quant: Quantization = resolveModelSpec(state, modelId).quantization,
): number {
  const spec = resolveModelSpec(state, modelId);
  const native = QUANT_VRAM_FACTOR[spec.quantization];
  return Math.max(1, Math.round(spec.vramGB * (QUANT_VRAM_FACTOR[quant] / native) * 10) / 10);
}

export function podUsedVram(pod: { allocations: ModelAllocation[] }): number {
  return pod.allocations.reduce((sum, a) => sum + a.vramGB, 0);
}

export function freeVram(pod: { vramGB: number; allocations: ModelAllocation[] }): number {
  return Math.max(0, pod.vramGB - podUsedVram(pod));
}

export function totalAllocatedVram(state: WorldState): number {
  let total = 0;
  for (const region of Object.values(state.regions)) {
    for (const pod of region.pods) total += podUsedVram(pod);
  }
  return total;
}

export interface Placement {
  regionId: string;
  podId: string;
}

/**
 * First-fit-decreasing style placement: prefer the region with the cheapest
 * current power price that can still hold the model, then the fullest pod
 * that fits (bin-packing to avoid VRAM fragmentation).
 */
export function autoPlaceModel(state: WorldState, modelId: ModelId, slaId: string | null = null): Placement | null {
  const needed = modelVram(state, modelId);
  const candidates: Array<{ region: RegionState; podId: string; free: number; score: number }> = [];
  for (const region of Object.values(state.regions)) {
    if (region.darkFiber && !region.revealed) continue;
    for (const pod of region.pods) {
      if (!pod.online) continue;
      const free = freeVram(pod);
      if (free < needed) continue;
      candidates.push({
        region,
        podId: pod.id,
        free,
        // Cheapest power wins; tighter fit breaks ties.
        score: region.powerPricePerMWh - free * 0.001,
      });
    }
  }
  if (candidates.length === 0) return null;
  candidates.sort((a, b) => a.score - b.score || a.podId.localeCompare(b.podId));
  const best = candidates[0];
  if (!best) return null;
  return { regionId: best.region.id, podId: best.podId };
}

export function placeModel(
  state: WorldState,
  modelId: ModelId,
  regionId: string,
  podId: string,
  slaId: string | null = null,
): ModelAllocation | null {
  const region = state.regions[regionId];
  if (!region) return null;
  const pod = region.pods.find((p) => p.id === podId);
  if (!pod || !pod.online) return null;
  const spec = resolveModelSpec(state, modelId);
  const vram = modelVram(state, modelId);
  if (freeVram(pod) < vram) return null;
  const allocation: ModelAllocation = {
    id: `alloc-${state.tick}-${podId}-${pod.allocations.length}`,
    modelId,
    vramGB: vram,
    tokPerSec: spec.tokPerSec * region.throttleFactor,
    slaId,
    agentId: null,
    startedTick: state.tick,
  };
  pod.allocations.push(allocation);
  if (slaId) {
    const contract = state.slas.find((c) => c.id === slaId);
    if (contract) {
      contract.assignedAllocationId = allocation.id;
      contract.status = 'active';
      contract.startedTick = state.tick;
    }
  }
  return allocation;
}

/** Which model tiers the exchange offers in each era (rented inference scales with you). */
const ERA_EXCHANGE_MODELS: Record<EraId, ModelId[]> = {
  'era-1': ['local/nano-8b-q4', 'local/core-32b-q4'],
  'era-2': ['local/core-32b-q4'],
  'era-3': ['local/forge-70b-fp8', 'local/apex-405b-fp8'],
  'era-4': ['local/forge-70b-fp8', 'local/apex-405b-fp8'],
  'era-5': ['local/apex-405b-fp8'],
};

/** Quantization presets: lower precision trades quality and calibration for speed and space. */
export const QUANT_PRESETS: Record<
  ModelPrecision,
  { vram: number; speed: number; drift: number; quality: number; quantization: Quantization }
> = {
  FP16: { vram: 1.6, speed: 0.55, drift: 1.0, quality: 1.0, quantization: 'fp16' },
  FP8: { vram: 1.0, speed: 0.85, drift: 1.1, quality: 0.98, quantization: 'fp8' },
  Q4: { vram: 0.55, speed: 1.0, drift: 1.35, quality: 0.94, quantization: 'q4' },
  INT4: { vram: 0.45, speed: 1.15, drift: 1.6, quality: 0.9, quantization: 'q4' },
};

export interface QuantizationPreview {
  precision: ModelPrecision;
  label: string;
  vramGB: number;
  tokPerSec: number;
  driftSensitivity: number;
  qualityMargin: number;
}

const round1 = (value: number): number => Math.round(value * 10) / 10;
const round3 = (value: number): number => Math.round(value * 1000) / 1000;

/** Pure trade-off preview for the Model Lab bars. */
export function previewQuantization(
  state: WorldState,
  baseModelId: ModelId,
  precision: ModelPrecision,
): QuantizationPreview {
  const base = resolveModelSpec(state, baseModelId);
  const preset = QUANT_PRESETS[precision];
  return {
    precision,
    label: `${base.name} → ${precision}`,
    vramGB: Math.max(1, round1(base.vramGB * preset.vram)),
    tokPerSec: Math.max(1, Math.round(base.tokPerSec * preset.speed)),
    driftSensitivity: round3(base.driftSensitivity * preset.drift),
    qualityMargin: preset.quality,
  };
}

/** Deterministically synthesize a custom model variant (registered by the world). */
export function createCustomModel(
  state: WorldState,
  baseModelId: ModelId,
  precision: ModelPrecision,
): CustomModelRecord {
  const base = resolveModelSpec(state, baseModelId);
  const preview = previewQuantization(state, baseModelId, precision);
  const slug = String(baseModelId)
    .replace(/^local\//, '')
    .replace(/[^a-z0-9]+/gi, '-')
    .replace(/-+$/, '');
  const count = Object.keys(state.customModels).filter((id) =>
    id.startsWith(`custom/${slug}-${precision}-`),
  ).length;
  return {
    id: `custom/${slug}-${precision}-${count + 1}`,
    name: `${base.name} · ${precision} · #${count + 1}`,
    vramGB: preview.vramGB,
    tokPerSec: preview.tokPerSec,
    baseP99Ms: Math.round(base.baseP99Ms * (1 + (1 - preview.qualityMargin) * 2)),
    driftSensitivity: preview.driftSensitivity,
    quantization: QUANT_PRESETS[precision].quantization,
    flops: base.flops,
    qualityMargin: preview.qualityMargin,
    baseModelId,
    precision,
    createdTick: state.tick,
  };
}

/** Live Inference Exchange: post timed contracts funded by unseen buyers. */
export function stepSlaExchange(state: WorldState): void {
  const rng = rngFor(state.seed, state.tick, 'sla-exchange');
  if (state.tick % 30 !== 0) return;
  const posted = state.slas.filter((c) => c.status === 'posted').length;
  if (posted >= 8) return;

  const models = ERA_EXCHANGE_MODELS[state.era];
  const count = 1 + rng.int(2);
  for (let i = 0; i < count; i += 1) {
    const modelId = rng.pick(models);
    const spec = resolveModelSpec(state, modelId);
    const regionIds = Object.keys(state.regions).filter((id) => {
      const r = state.regions[id];
      return r ? !r.darkFiber || r.revealed : false;
    });
    const regionId = rng.pick(regionIds);
    const durationTicks = 120 + rng.int(5) * 60;
    const difficulty = rng.float(0.75, 1.05);
    const minTokPerSec = Math.round(spec.tokPerSec * difficulty * 0.6);
    const maxP99Ms = Math.round(spec.baseP99Ms + fiberLatencyMs(regionId, 'us-east-va') / 2 + rng.float(10, 45));
    // Scaled so a starter fleet can actually out-earn power and hardware costs.
    const SLA_REWARD_SCALE = 6;
    const rewardPerHour = Math.round(
      (spec.flops * 14 + spec.tokPerSec * 3) * difficulty * (durationTicks / 240) * SLA_REWARD_SCALE,
    );
    const contract: SlaContract = {
      id: `sla-${state.tick}-${i}`,
      modelId,
      regionId,
      minTokPerSec,
      maxP99Ms,
      durationTicks,
      postedTick: state.tick,
      startedTick: null,
      rewardPerHour,
      breachPenalty: Math.round(rewardPerHour * 1.8),
      status: 'posted',
      assignedAllocationId: null,
      compliantTicks: 0,
      breachTicks: 0,
      paidOut: 0,
    };
    state.slas.push(contract);
  }
}

/** Measured p99 for an allocation serving a contract, in ms. */
export function slaP99(state: WorldState, contract: SlaContract, allocation: ModelAllocation): number {
  const spec = resolveModelSpec(state, allocation.modelId);
  const region = state.regions[contract.regionId];
  const podRegionId = region ? region.id : contract.regionId;
  // Cross-region serving pays the fiber penalty.
  const servingRegion = Object.values(state.regions).find((r) =>
    r.pods.some((p) => p.allocations.some((a) => a.id === allocation.id)),
  );
  const rtt = servingRegion ? fiberLatencyMs(servingRegion.id, podRegionId) : 0;
  const podUtil = servingRegion
    ? Math.min(1, servingRegion.utilization)
    : 0;
  const thermalPenalty = servingRegion && servingRegion.tempC > 80 ? (servingRegion.tempC - 80) * 1.5 : 0;
  return spec.baseP99Ms + rtt / 2 + podUtil * 35 + thermalPenalty;
}

/** Per-tick SLA accounting: revenue, breach clocks, completion. */
export function stepSlaCompliance(state: WorldState, swarmQuality = 1): void {
  let activeCount = 0;
  let compliant = 0;
  for (const contract of state.slas) {
    if (contract.status !== 'active') continue;
    activeCount += 1;
    if (contract.startedTick === null) continue;
    const allocation = findAllocation(state, contract.assignedAllocationId);
    if (!allocation) {
      contract.breachTicks += 1;
      if (contract.breachTicks > 10) {
        contract.status = 'breached';
        state.player.capital -= contract.breachPenalty;
        releaseAllocation(state, contract.assignedAllocationId);
        pushEvent(state, 'SLA_RECEIPTS', 'warn', `SLA ${contract.id} breached: allocation vanished`, [contract.id]);
      }
      continue;
    }
    const p99 = slaP99(state, contract, allocation);
    const region = Object.values(state.regions).find((r) =>
      r.pods.some((p) => p.allocations.some((a) => a.id === allocation.id)),
    );
    const effectiveToks =
      allocation.tokPerSec *
      (region ? region.throttleFactor : 1) *
      (resolveModelSpec(state, allocation.modelId).qualityMargin ?? 1);
    // Drifting swarms deliver unverifiable work: quality gate alongside p99.
    const qualityGate = swarmQuality >= 0.6;
    const ok = effectiveToks >= contract.minTokPerSec && p99 <= contract.maxP99Ms && qualityGate;
    if (ok) {
      compliant += 1;
      contract.compliantTicks += 1;
      const revenue = contract.rewardPerHour / 60;
      contract.paidOut += revenue;
      state.player.capital += revenue;
    } else {
      contract.breachTicks += 1;
      if (contract.breachTicks > 10) {
        contract.status = 'breached';
        state.player.capital -= contract.breachPenalty;
        releaseAllocation(state, contract.assignedAllocationId);
        pushEvent(state, 'SLA_RECEIPTS', 'warn', `SLA ${contract.id} breached: p99 ${p99.toFixed(1)}ms tok/s ${effectiveToks.toFixed(0)}`, [contract.id]);
        continue;
      }
    }
    if (contract.startedTick !== null && state.tick - contract.startedTick >= contract.durationTicks) {
      contract.status = 'completed';
      releaseAllocation(state, contract.assignedAllocationId);
      pushEvent(state, 'SLA_RECEIPTS', 'info', `SLA ${contract.id} completed: $${contract.paidOut.toFixed(0)} paid`, [contract.id]);
    }
  }
  if (activeCount > 0) {
    state.metrics.slaUptime = compliant / activeCount;
  }
  state.metrics.activeContracts = activeCount;
}

function findAllocation(state: WorldState, id: string | null): ModelAllocation | null {
  if (!id) return null;
  for (const region of Object.values(state.regions)) {
    for (const pod of region.pods) {
      const hit = pod.allocations.find((a) => a.id === id);
      if (hit) return hit;
    }
  }
  return null;
}

/** Free a finished contract's VRAM so the exchange can be re-staffed. */
function releaseAllocation(state: WorldState, allocationId: string | null): void {
  if (!allocationId) return;
  for (const region of Object.values(state.regions)) {
    for (const pod of region.pods) {
      const index = pod.allocations.findIndex((a) => a.id === allocationId);
      if (index >= 0) {
        pod.allocations.splice(index, 1);
        return;
      }
    }
  }
}

/** Small local event helper to avoid a world.ts <-> sla.ts import cycle. */
function pushEvent(
  state: WorldState,
  stream: 'SLA_RECEIPTS',
  severity: 'info' | 'warn',
  message: string,
  refs: string[],
): void {
  state.eventSeq += 1;
  state.events.push({ seq: state.eventSeq, tick: state.tick, stream, severity, message, refs });
  if (state.events.length > 600) state.events.splice(0, state.events.length - 600);
}
