/**
 * FleetManager - regional hardware, power and thermal command view.
 */

import { useState } from 'react';
import { HARDWARE_CATALOG, REGION_SPECS, spotPrice } from '../engine/grid';
import { MODEL_ZOO, autoPlaceModel, freeVram, previewQuantization, resolveModelSpec } from '../engine/sla';
import { useSubstrate } from './store';
import { fmtMoney } from './format';
import type { HardwareTier, ModelId, ModelPrecision } from '../engine/types';

export function FleetManager() {
  const world = useSubstrate((s) => s.world);
  const revision = useSubstrate((s) => s.revision);
  const provisionPod = useSubstrate((s) => s.provisionPod);
  const execAction = useSubstrate((s) => s.execAction);
  const [tier, setTier] = useState<HardwareTier>('rtx-5090-dual');
  const [model, setModel] = useState<ModelId>('local/nano-8b-q4');
  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [view, setView] = useState<'fleet' | 'lab'>('fleet');

  const regions = Object.values(world.regions).filter((region) => !region.darkFiber || region.revealed);

  const run = async (action: () => Promise<boolean | string>, ok: string, fail: string): Promise<void> => {
    if (busy) return;
    setBusy(true);
    try {
      const result = await action();
      setStatus(typeof result === 'string' ? result : result ? ok : fail);
    } finally {
      setBusy(false);
    }
  };

  const placeModel = async (regionId: string): Promise<void> => {
    const spot = autoPlaceModel(world, model);
    if (!spot) {
      setStatus(`no VRAM for ${model}`);
      return;
    }
    await run(
      () => execAction({ type: 'place-model', modelId: model, regionId: spot.regionId, podId: spot.podId }),
      `${model} deployed in ${spot.regionId}`,
      'deploy failed',
    );
  };

  return (
    <div data-revision={revision} className="space-y-2">
      <div className="flex flex-wrap items-center gap-1">
        <span className="hud-label">FLEET</span>
        <select
          aria-label="Provision tier"
          value={tier}
          onChange={(event) => setTier(event.target.value as HardwareTier)}
          className="rounded-sm border border-hairline bg-obsidian px-1.5 py-1 text-[10px] text-slate-300"
        >
          {Object.values(HARDWARE_CATALOG).map((spec) => (
            <option key={spec.tier} value={spec.tier}>
              {spec.name} · ${spec.priceUsd.toLocaleString('en-US')}
            </option>
          ))}
        </select>
        <select
          aria-label="Model to place"
          value={model}
          onChange={(event) => setModel(event.target.value as ModelId)}
          className="rounded-sm border border-hairline bg-obsidian px-1.5 py-1 text-[10px] text-slate-300"
        >
          {Object.values(MODEL_ZOO).map((spec) => (
            <option key={spec.id} value={spec.id}>
              {spec.name} · {spec.vramGB}GB
            </option>
          ))}
        </select>
      </div>
      {status ? <p className="text-[10px] text-phosphor">{status}</p> : null}

      <div className="flex gap-1">
        <button
          type="button"
          aria-pressed={view === 'fleet'}
          className={`btn px-2 py-0.5 text-[9px] ${view === 'fleet' ? 'border-phosphor/60 text-phosphor' : ''}`}
          onClick={() => setView('fleet')}
        >
          FLEET
        </button>
        <button
          type="button"
          aria-pressed={view === 'lab'}
          className={`btn px-2 py-0.5 text-[9px] ${view === 'lab' ? 'border-phosphor/60 text-phosphor' : ''}`}
          onClick={() => setView('lab')}
        >
          MODEL LAB
        </button>
      </div>

      <div className={view === 'fleet' ? 'space-y-2' : 'hidden'}>
      {regions.map((region) => {
        const spec = REGION_SPECS.find((candidate) => candidate.id === region.id);
        const base = spec?.basePowerPerMWh ?? 30;
        const amplitude = spec?.powerAmplitude ?? 0.2;
        const curve = Array.from({ length: 24 }, (_, hour) =>
          spotPrice(world.seed, region.id, base, amplitude, hour, world.tick),
        );
        const max = Math.max(...curve);
        const min = Math.min(...curve);
        const span = max - min || 1;
        const points = curve
          .map((value, index) => `${((index / 23) * 100).toFixed(1)},${(28 - ((value - min) / span) * 24).toFixed(1)}`)
          .join(' ');
        const totalVram = region.pods.reduce((sum, pod) => sum + pod.vramGB, 0);
        const usedVram = region.pods.reduce(
          (sum, pod) => sum + pod.allocations.reduce((inner, allocation) => inner + allocation.vramGB, 0),
          0,
        );

        return (
          <div key={region.id} className="rounded-sm border border-hairline p-1.5">
            <div className="flex items-center justify-between gap-2 text-[10px]">
              <span className="text-slate-300">{region.id}</span>
              <span className="text-phosphor">${region.powerPricePerMWh.toFixed(1)}/MWh</span>
            </div>
            <svg viewBox="0 0 100 30" className="h-6 w-full" aria-hidden="true">
              <polyline points={points} fill="none" stroke="#22d3ee" strokeWidth={1} opacity={0.8} />
            </svg>

            <div className="flex items-center gap-2">
              <span className="hud-label w-8">TEMP</span>
              <div className="relative h-1.5 flex-1 overflow-hidden rounded-full bg-hairline">
                <div
                  className={`h-full ${region.tempC > 82 ? 'bg-crimson' : region.tempC > 70 ? 'bg-amber' : 'bg-emerald'}`}
                  style={{ width: `${Math.min(100, region.tempC)}%` }}
                />
                <div className="absolute top-0 h-full border-l border-amber/80" style={{ left: '82%' }} />
              </div>
              <span className="w-14 text-right text-[9px] tabular-nums text-slate-400">
                {region.tempC.toFixed(1)}°C
              </span>
            </div>

            <div className="mt-1 space-y-0.5">
              {region.pods.map((pod) => {
                const used = pod.allocations.reduce((sum, allocation) => sum + allocation.vramGB, 0);
                return (
                  <div key={pod.id} className="flex items-center gap-2 text-[9px] text-slate-500">
                    <span className="w-28 truncate">{pod.id}</span>
                    <div className="h-1 flex-1 overflow-hidden rounded-full bg-hairline">
                      <div className="h-full rounded-full bg-phosphor/70" style={{ width: `${((used / pod.vramGB) * 100).toFixed(1)}%` }} />
                    </div>
                    <span className="w-20 text-right tabular-nums">
                      {used.toFixed(0)}/{pod.vramGB}GB
                    </span>
                  </div>
                );
              })}
            </div>

            <div className="mt-1 flex flex-wrap items-center gap-1">
              <button
                type="button"
                className="btn px-1.5 py-0 text-[8.5px]"
                onClick={() => void run(() => provisionPod(region.id, tier), `provisioned ${tier} in ${region.id}`, 'provision failed')}
              >
                PROVISION POD
              </button>
              <button
                type="button"
                className="btn px-1.5 py-0 text-[8.5px]"
                onClick={() => void run(() => execAction({ type: 'upgrade-cooling', regionId: region.id, kw: 10, costUsd: 5_000 }), `cooling +10kW in ${region.id}`, 'cooling failed · need $5,000')}
              >
                COOL +10kW
              </button>
              <button
                type="button"
                className="btn px-1.5 py-0 text-[8.5px]"
                onClick={() => void placeModel(region.id)}
              >
                PLACE MODEL
              </button>
              <span className="ml-auto text-[8.5px] text-slate-600">
                {region.pods.length} pods · {((usedVram / Math.max(1, totalVram)) * 100).toFixed(0)}% VRAM · {fmtMoney(region.powerDrawKW * region.powerPricePerMWh / 1000)}/h
              </span>
            </div>
          </div>
        );
      })}
      </div>
      {view === 'lab' ? <ModelLab /> : null}
    </div>
  );
}

function Bar({ label, value, max, color }: { label: string; value: number; max: number; color: string }) {
  return (
    <div className="space-y-0.5">
      <div className="flex justify-between text-[9px] text-slate-500">
        <span>{label}</span>
        <span className="tabular-nums text-slate-300">{value.toFixed(2)}</span>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-hairline">
        <div
          className={`h-full rounded-full ${color}`}
          style={{ width: `${Math.max(2, Math.min(100, (value / Math.max(1e-9, max)) * 100)).toFixed(1)}%` }}
        />
      </div>
    </div>
  );
}

function ModelLab() {
  const world = useSubstrate((s) => s.world);
  const revision = useSubstrate((s) => s.revision);
  const execAction = useSubstrate((s) => s.execAction);
  const [baseId, setBaseId] = useState<ModelId>('local/forge-70b-fp8');
  const [precision, setPrecision] = useState<ModelPrecision>('INT4');
  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const base = resolveModelSpec(world, baseId);
  const preview = previewQuantization(world, baseId, precision);
  const options = [
    ...Object.values(MODEL_ZOO).map((model) => ({ id: model.id as ModelId, name: model.name })),
    ...Object.values(world.customModels).map((model) => ({ id: model.id, name: model.name })),
  ];

  const synthesize = async (): Promise<void> => {
    if (busy) return;
    const candidates = Object.values(world.regions)
      .filter((region) => !region.darkFiber || region.revealed)
      .flatMap((region) =>
        region.pods.map((pod) => ({
          regionId: region.id,
          podId: pod.id,
          free: freeVram(pod),
          price: region.powerPricePerMWh,
        })),
      )
      .filter((candidate) => candidate.free >= preview.vramGB)
      .sort((a, b) => a.price - b.price || b.free - a.free);
    const spot = candidates[0];
    if (!spot) {
      setStatus(`no pod with ${preview.vramGB}GB free`);
      return;
    }
    setBusy(true);
    try {
      const ok = await execAction({
        type: 'quantize-model',
        baseModelId: baseId,
        precision,
        regionId: spot.regionId,
        podId: spot.podId,
      });
      setStatus(ok ? `${preview.label} synthesized in ${spot.regionId}` : 'synthesis failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div data-revision={revision} className="space-y-2 rounded-sm border border-hairline p-2">
      <div className="flex flex-wrap items-center gap-1">
        <span className="hud-label">MODEL LAB</span>
        <select
          aria-label="Base model"
          value={baseId}
          onChange={(event) => setBaseId(event.target.value as ModelId)}
          className="max-w-[220px] rounded-sm border border-hairline bg-obsidian px-1 py-0.5 font-mono text-[10px] text-slate-300"
        >
          {options.map((option) => (
            <option key={option.id} value={option.id}>
              {option.name}
            </option>
          ))}
        </select>
        {(['FP16', 'FP8', 'Q4', 'INT4'] as ModelPrecision[]).map((entry) => (
          <button
            key={entry}
            type="button"
            aria-pressed={precision === entry}
            className={`btn px-1.5 py-0 text-[8.5px] ${precision === entry ? 'border-phosphor/60 text-phosphor' : ''}`}
            onClick={() => setPrecision(entry)}
          >
            {entry}
          </button>
        ))}
      </div>

      <div className="grid gap-1 sm:grid-cols-3">
        <Bar label="VRAM (GB)" value={preview.vramGB} max={base.vramGB * 1.6} color="bg-phosphor/70" />
        <Bar label="TOK/S" value={preview.tokPerSec} max={base.tokPerSec * 1.2} color="bg-emerald/70" />
        <Bar label="DRIFT RISK" value={preview.driftSensitivity} max={1.6} color="bg-crimson/70" />
      </div>

      <div className="flex flex-wrap items-center gap-2 text-[9px] text-slate-500">
        <span>quality margin {(preview.qualityMargin * 100).toFixed(0)}%</span>
        <span>
          base {base.vramGB}GB @ {base.tokPerSec} tok/s · drift {base.driftSensitivity.toFixed(2)}
        </span>
        <button
          type="button"
          className="btn btn-primary ml-auto px-2 py-0.5 text-[9px]"
          disabled={busy}
          onClick={() => void synthesize()}
        >
          {busy ? 'SYNTHESIZING…' : 'SYNTHESIZE & PLACE'}
        </button>
      </div>
      {status ? <p className="text-[9px] text-phosphor">{status}</p> : null}

      {Object.values(world.customModels).length > 0 ? (
        <div className="space-y-0.5 border-t border-hairline pt-1">
          <span className="hud-label">SYNTHESIZED VARIANTS</span>
          {Object.values(world.customModels).map((model) => (
            <div key={model.id} className="flex items-center justify-between gap-2 text-[9px] text-slate-500">
              <span className="truncate">{model.name}</span>
              <span className="shrink-0 tabular-nums">
                {model.vramGB}GB · {model.tokPerSec} tok/s · drift {model.driftSensitivity.toFixed(2)}
              </span>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}
