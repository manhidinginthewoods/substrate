/**
 * Physical compute grid: six regional hubs, diurnal spot power tariffs,
 * hardware tiers, thermal/cooling physics and the fiber RTT matrix.
 *
 * All functions are pure with respect to (WorldState, seed, tick): no wall
 * clock, no unseeded randomness, no DOM.
 */

import { rngFor } from './prng';
import type {
  EraId,
  HardwarePod,
  HardwareTier,
  RegionState,
  WorldState,
} from './types';

export interface RegionSpec {
  id: string;
  name: string;
  tzOffsetHours: number;
  lat: number;
  lon: number;
  basePowerPerMWh: number;
  powerAmplitude: number;
  ambientC: number;
  coolingKW: number;
  thermalMass: number;
  pods: Array<{ tier: HardwareTier; count: number }>;
}

export interface HardwareSpec {
  tier: HardwareTier;
  name: string;
  vramGB: number;
  tflops: number;
  wattsMax: number;
  priceUsd: number;
  eraAvailable: EraId;
}

export const HARDWARE_CATALOG: Record<HardwareTier, HardwareSpec> = {
  'rtx-5090-dual': {
    tier: 'rtx-5090-dual',
    name: 'RTX-5090-DUAL',
    vramGB: 64,
    tflops: 420,
    wattsMax: 1_150,
    priceUsd: 20_000,
    eraAvailable: 'era-1',
  },
  'h200-8x-blade': {
    tier: 'h200-8x-blade',
    name: 'H200-8X-BLADE',
    vramGB: 1_128,
    tflops: 4_000,
    wattsMax: 5_600,
    priceUsd: 240_000,
    eraAvailable: 'era-2',
  },
  'b300-nvl72-pod': {
    tier: 'b300-nvl72-pod',
    name: 'B300-NVL72-POD',
    vramGB: 13_824,
    tflops: 72_000,
    wattsMax: 120_000,
    priceUsd: 2_400_000,
    eraAvailable: 'era-3',
  },
  'micro-reactor-cluster': {
    tier: 'micro-reactor-cluster',
    name: 'MICRO-REACTOR-CLUSTER',
    vramGB: 40_000,
    tflops: 100_000,
    wattsMax: 250_000,
    priceUsd: 24_000_000,
    eraAvailable: 'era-4',
  },
};

export const REGION_SPECS: readonly RegionSpec[] = [
  {
    id: 'us-east-va',
    name: 'Virginia · Ashburn',
    tzOffsetHours: -5,
    lat: 39.04,
    lon: -77.49,
    basePowerPerMWh: 48,
    powerAmplitude: 0.45,
    ambientC: 24,
    coolingKW: 20,
    thermalMass: 150,
    pods: [{ tier: 'h200-8x-blade', count: 1 }, { tier: 'rtx-5090-dual', count: 2 }],
  },
  {
    id: 'eu-central-fra',
    name: 'Frankfurt · DE',
    tzOffsetHours: 1,
    lat: 50.11,
    lon: 8.68,
    basePowerPerMWh: 62,
    powerAmplitude: 0.35,
    ambientC: 18,
    coolingKW: 18,
    thermalMass: 140,
    pods: [{ tier: 'h200-8x-blade', count: 1 }],
  },
  {
    id: 'ap-east-tyo',
    name: 'Tokyo · JP',
    tzOffsetHours: 9,
    lat: 35.68,
    lon: 139.69,
    basePowerPerMWh: 71,
    powerAmplitude: 0.4,
    ambientC: 26,
    coolingKW: 16,
    thermalMass: 130,
    pods: [{ tier: 'h200-8x-blade', count: 1 }],
  },
  {
    id: 'eu-north-rkv',
    name: 'Reykjavík · IS',
    tzOffsetHours: 0,
    lat: 64.15,
    lon: -21.94,
    basePowerPerMWh: 19,
    powerAmplitude: 0.08,
    ambientC: 6,
    coolingKW: 26,
    thermalMass: 180,
    pods: [{ tier: 'rtx-5090-dual', count: 1 }],
  },
  {
    id: 'ap-south-sin',
    name: 'Singapore · SG',
    tzOffsetHours: 8,
    lat: 1.35,
    lon: 103.82,
    basePowerPerMWh: 66,
    powerAmplitude: 0.3,
    ambientC: 31,
    coolingKW: 15,
    thermalMass: 120,
    pods: [{ tier: 'h200-8x-blade', count: 1 }],
  },
  {
    id: 'sa-east-gru',
    name: 'São Paulo · BR',
    tzOffsetHours: -3,
    lat: -23.55,
    lon: -46.63,
    basePowerPerMWh: 34,
    powerAmplitude: 0.25,
    ambientC: 27,
    coolingKW: 14,
    thermalMass: 110,
    pods: [{ tier: 'rtx-5090-dual', count: 2 }],
  },
];

/**
 * Realistic inter-region fiber round-trip times, milliseconds.
 * Symmetric; diagonal is 0.
 */
const RTT_PAIRS: ReadonlyArray<readonly [string, string, number]> = [
  ['us-east-va', 'eu-central-fra', 76],
  ['us-east-va', 'ap-east-tyo', 148],
  ['us-east-va', 'eu-north-rkv', 92],
  ['us-east-va', 'ap-south-sin', 205],
  ['us-east-va', 'sa-east-gru', 118],
  ['eu-central-fra', 'ap-east-tyo', 210],
  ['eu-central-fra', 'eu-north-rkv', 42],
  ['eu-central-fra', 'ap-south-sin', 165],
  ['eu-central-fra', 'sa-east-gru', 190],
  ['ap-east-tyo', 'eu-north-rkv', 195],
  ['ap-east-tyo', 'ap-south-sin', 70],
  ['ap-east-tyo', 'sa-east-gru', 260],
  ['eu-north-rkv', 'ap-south-sin', 180],
  ['eu-north-rkv', 'sa-east-gru', 205],
  ['ap-south-sin', 'sa-east-gru', 320],
];

export const LATENCY_MATRIX: Record<string, Record<string, number>> = (() => {
  const matrix: Record<string, Record<string, number>> = {};
  const ids = REGION_SPECS.map((r) => r.id);
  for (const a of ids) {
    matrix[a] = {};
    for (const b of ids) matrix[a][b] = a === b ? 0 : -1;
  }
  for (const [a, b, rtt] of RTT_PAIRS) {
    const rowA = matrix[a];
    const rowB = matrix[b];
    if (rowA && rowB) {
      rowA[b] = rtt;
      rowB[a] = rtt;
    }
  }
  return matrix;
})();

/** Fiber RTT between any two nodes, including hidden dark-fiber clusters. */
export function fiberLatencyMs(a: string, b: string): number {
  if (a === b) return 0;
  const direct = LATENCY_MATRIX[a]?.[b];
  if (typeof direct === 'number' && direct >= 0) return direct;
  // Unknown (dark) endpoint: estimate from nearest known region geodesics.
  const specA = REGION_SPECS.find((r) => r.id === a);
  const specB = REGION_SPECS.find((r) => r.id === b);
  if (specA && specB) {
    const dLat = (specA.lat - specB.lat) * 111;
    const dLon = (specA.lon - specB.lon) * 111 * Math.cos(((specA.lat + specB.lat) / 2) * (Math.PI / 180));
    const km = Math.sqrt(dLat * dLat + dLon * dLon);
    // ~ 2/3 speed of light in fiber, plus switching overhead.
    return Math.round((km / 200_000) * 1000 + 8);
  }
  return 60;
}

export function makePod(tier: HardwareTier, regionId: string, index: number): HardwarePod {
  const spec = HARDWARE_CATALOG[tier];
  return {
    id: `${regionId}-pod-${index}`,
    regionId,
    tier,
    vramGB: spec.vramGB,
    tflops: spec.tflops,
    wattsMax: spec.wattsMax,
    online: true,
    allocations: [],
  };
}

export function createRegion(spec: RegionSpec): RegionState {
  const pods: HardwarePod[] = [];
  let index = 0;
  for (const group of spec.pods) {
    for (let i = 0; i < group.count; i += 1) {
      pods.push(makePod(group.tier, spec.id, index));
      index += 1;
    }
  }
  return {
    id: spec.id,
    name: spec.name,
    tzOffsetHours: spec.tzOffsetHours,
    lat: spec.lat,
    lon: spec.lon,
    pods,
    tempC: spec.ambientC + 6,
    ambientC: spec.ambientC,
    coolingKW: spec.coolingKW,
    thermalMass: spec.thermalMass,
    powerPricePerMWh: spec.basePowerPerMWh,
    powerDrawKW: 0,
    utilization: 0,
    throttled: false,
    throttleFactor: 1,
    darkFiber: false,
    revealed: true,
  };
}

export function createInitialRegions(): Record<string, RegionState> {
  const regions: Record<string, RegionState> = {};
  for (const spec of REGION_SPECS) regions[spec.id] = createRegion(spec);
  return regions;
}

/** Deterministic hidden dark-fiber cluster region, revealed by tap correlation. */
export function createDarkCluster(seed: number, index: number): RegionState {
  const rng = rngFor(seed, index, 'dark-cluster');
  const anchors = REGION_SPECS.map((r) => r.id);
  const anchor = rng.pick(anchors);
  const spec = REGION_SPECS.find((r) => r.id === anchor) ?? REGION_SPECS[0];
  const id = `dark-${anchor.split('-')[0]}-${String(index).padStart(2, '0')}`;
  const pods: HardwarePod[] = [
    makePod('b300-nvl72-pod', id, 0),
    makePod('h200-8x-blade', id, 1),
  ];
  return {
    id,
    name: `Unlisted Compute Cluster · ${id.toUpperCase()}`,
    tzOffsetHours: spec ? spec.tzOffsetHours : 0,
    lat: (spec ? spec.lat : 0) + rng.float(-4, 4),
    lon: (spec ? spec.lon : 0) + rng.float(-4, 4),
    pods,
    tempC: 28,
    ambientC: 15,
    coolingKW: 120,
    thermalMass: 320,
    powerPricePerMWh: 26,
    powerDrawKW: 0,
    utilization: 0,
    throttled: false,
    throttleFactor: 1,
    darkFiber: true,
    revealed: false,
  };
}

/** Local wall-clock hour in a region at a given world tick. */
export function localHour(state: WorldState, regionId: string, tick = state.tick): number {
  const region = state.regions[regionId];
  const offset = region ? region.tzOffsetHours : 0;
  const hours = state.startHour + tick / 60 + offset;
  return ((hours % 24) + 24) % 24;
}

/**
 * Diurnal spot tariff, $/MWh.
 *
 *   price = max(8, base * (1 + amp * sin(2π(hour - 14)/24)) * (1 + 0.06 * noise))
 *
 * Noise is drawn once per 15-minute settlement window per region so the
 * tariff is stable within a window and deterministic across replays.
 */
export function spotPrice(seed: number, regionId: string, base: number, amplitude: number, hour: number, tick: number): number {
  const window = Math.floor(tick / 15);
  const rng = rngFor(seed, window, `power:${regionId}`);
  const noise = rng.float(-1, 1);
  const diurnal = 1 + amplitude * Math.sin((2 * Math.PI * (hour - 14)) / 24);
  return Math.max(8, base * diurnal * (1 + 0.06 * noise));
}

/** Recompute tariffs, power draw, thermals and throttling for every region. */
export function stepGrid(state: WorldState): void {
  for (const regionId of Object.keys(state.regions)) {
    const region = state.regions[regionId];
    if (!region) continue;
    const spec = REGION_SPECS.find((r) => r.id === regionId);
    const base = spec ? spec.basePowerPerMWh : 30;
    const amp = spec ? spec.powerAmplitude : 0.2;
    region.powerPricePerMWh = spotPrice(
      state.seed,
      regionId,
      base,
      amp,
      localHour(state, regionId),
      state.tick,
    );

    let allocatedVram = 0;
    let totalVram = 0;
    let heatKW = 0;
    for (const pod of region.pods) {
      if (!pod.online) continue;
      totalVram += pod.vramGB;
      let podVram = 0;
      for (const allocation of pod.allocations) podVram += allocation.vramGB;
      allocatedVram += podVram;
      const util = pod.vramGB > 0 ? Math.min(1, podVram / pod.vramGB) : 0;
      // Idle silicon still burns ~30% of TDP; load grows super-linearly.
      const drawKW = (pod.wattsMax / 1000) * (0.3 + 0.7 * Math.pow(util, 1.6));
      heatKW += drawKW;
    }

    const utilization = totalVram > 0 ? Math.min(1, allocatedVram / totalVram) : 0;
    region.utilization = utilization;
    region.powerDrawKW = heatKW;

    // Cooling capacity degrades as ambient air rises.
    const coolingFactor = Math.max(0.2, 1 - 0.012 * (region.ambientC - 18));
    const coolKW = region.coolingKW * coolingFactor;
    const deltaT = (heatKW - coolKW) / region.thermalMass;
    region.tempC = Math.min(95, Math.max(region.ambientC, region.tempC + deltaT));

    region.throttled = region.tempC > 82;
    region.throttleFactor = region.throttled
      ? Math.max(0.35, 1 - 0.02 * (region.tempC - 82))
      : 1;
  }
}

/** Total effective PFLOPs across the fleet after thermal throttling. */
export function fleetPflops(state: WorldState): number {
  let tflops = 0;
  for (const region of Object.values(state.regions)) {
    for (const pod of region.pods) {
      if (!pod.online) continue;
      const util = pod.vramGB > 0 ? Math.min(1, pod.allocations.reduce((s, a) => s + a.vramGB, 0) / pod.vramGB) : 0;
      tflops += pod.tflops * util * region.throttleFactor;
    }
  }
  return tflops / 1000;
}

/** Total fleet power in MW. */
export function fleetPowerMW(state: WorldState): number {
  let kw = 0;
  for (const region of Object.values(state.regions)) kw += region.powerDrawKW;
  return kw / 1000;
}

/** Blended $/MWh the fleet is currently paying. */
export function blendedPowerPrice(state: WorldState): number {
  let cost = 0;
  let kw = 0;
  for (const region of Object.values(state.regions)) {
    cost += region.powerDrawKW * region.powerPricePerMWh;
    kw += region.powerDrawKW;
  }
  return kw > 0 ? cost / kw : 0;
}
