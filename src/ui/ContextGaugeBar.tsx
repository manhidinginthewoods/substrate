/**
 * Signature top telemetry bar: capital, burn rate, fleet, power, heat, era and
 * the glowing 4M context gauge. The gauge is the doorway into the World Ledger.
 */

import { useState } from 'react';
import { eraDef } from '../engine/eras';
import { CRISIS_DEFAULT_TOKENS } from '../engine/haystack';
import type { CrisisId } from '../engine/haystack';
import { fmtMoney, fmtPct, fmtPower, fmtSignedMoney, fmtTokens } from './format';
import { useSubstrate } from './store';
import { PromptInspectorModal } from './PromptInspectorModal';
import { AudioMeter } from './AudioMeter';

const CONTEXT_WINDOW = 4_194_304;

const SPEEDS: ReadonlyArray<{ value: 0 | 1 | 5 | 20; label: string }> = [
  { value: 0, label: 'PAUSE' },
  { value: 1, label: '1x' },
  { value: 5, label: '5x' },
  { value: 20, label: '20x' },
];

const CRISIS_IDS = Object.keys(CRISIS_DEFAULT_TOKENS) as CrisisId[];

const CRISIS_LABELS: Record<string, string> = {
  'crisis-1-ghost-slippage': 'GHOST SLIPPAGE',
  'crisis-2-phantom-megawatt': 'PHANTOM MW',
  'crisis-3-honeypot-checkpoint': 'HONEYPOT',
  'crisis-4-shadow-training': 'SHADOW TRAIN',
  'crisis-5-echo-awakening': 'ECHO-0',
};

function Telemetry({ label, value, tone = 'text-slate-200', target }: { label: string; value: string; tone?: string; target?: string }) {
  return (
    <div className="flex shrink-0 flex-col leading-none" data-tour-target={target}>
      <span className="hud-label">{label}</span>
      <span className={`hud-value ${tone}`}>{value}</span>
    </div>
  );
}

export function ContextGaugeBar() {
  const world = useSubstrate((s) => s.world);
  const telemetry = useSubstrate((s) => s.contextTelemetry);
  const openLedger = useSubstrate((s) => s.openLedger);
  const activeCrisis = useSubstrate((s) => s.activeCrisis);
  const switchCrisis = useSubstrate((s) => s.switchCrisis);
  const simSpeed = useSubstrate((s) => s.simSpeed);
  const setSimSpeed = useSubstrate((s) => s.setSimSpeed);
  const startTour = useSubstrate((s) => s.startTour);
  const prefixCache = useSubstrate((s) => s.prefixCache);
  const muted = useSubstrate((s) => s.settings.muted);
  const setSettings = useSubstrate((s) => s.setSettings);
  const inspectorOpen = useSubstrate((s) => s.promptInspectorOpen);
  const setInspectorOpen = useSubstrate((s) => s.setPromptInspectorOpen);
  // Nested world state is mutable; revision subscription is what re-renders us.
  const revision = useSubstrate((s) => s.revision);

  const tokens = telemetry === null ? world.ledger.targetTokens : telemetry.promptTokens + telemetry.completionTokens;
  const cacheHit =
    telemetry === null ? null : telemetry.promptTokens > 0 ? telemetry.cachedTokens / telemetry.promptTokens : 0;
  const cost = telemetry === null ? '·' : `$${telemetry.costUsd.toFixed(4)}`;
  const fill = Math.min(1, Math.max(0, tokens / CONTEXT_WINDOW));

  const net = world.player.netPerHour;
  const netTone = net > 0 ? 'text-phosphor' : net < 0 ? 'text-crimson' : 'text-slate-300';
  const heat = world.metrics.peakHeat;
  const heatTone = heat > 85 ? 'text-crimson glow-crimson' : heat > 65 ? 'text-amber glow-amber' : 'text-slate-300';
  const era = eraDef(world.era);

  return (
    <div
      data-revision={revision}
      className="flex w-full items-center gap-4 overflow-x-auto whitespace-nowrap border-b border-hairline bg-obsidian/90 px-3 py-1.5"
    >
      <Telemetry label="CAPITAL" value={fmtMoney(world.player.capital)} />
      <Telemetry label="NET $/HR" value={fmtSignedMoney(net)} tone={netTone} target="net" />
      <Telemetry label="FLEET PFLOPs" value={world.metrics.pflops.toFixed(1)} />
      <Telemetry label="POWER" value={fmtPower(world.metrics.powerMW)} />
      <Telemetry label="PEAK HEAT" value={`${heat.toFixed(0)}/100`} tone={heatTone} />
      <span className="pill shrink-0" title={era.name}>{`ERA ${era.index}`}</span>

      <label className="flex shrink-0 items-center gap-1">
        <span className="hud-label">CRISIS</span>
        <select
          aria-label="Active crisis"
          value={activeCrisis}
          onChange={(event) => {
            void switchCrisis(event.target.value as CrisisId);
          }}
          className="rounded-sm border border-hairline bg-slate-raised px-1.5 py-1 font-mono text-[10px] uppercase tracking-wide text-slate-300 outline-none focus:border-phosphor/60"
        >
          {CRISIS_IDS.map((id) => (
            <option key={id} value={id}>
              {CRISIS_LABELS[id] ?? id}
            </option>
          ))}
        </select>
      </label>

      <div className="flex shrink-0 items-center gap-0.5">
        {SPEEDS.map(({ value, label }) => (
          <button
            key={value}
            type="button"
            aria-pressed={simSpeed === value}
            onClick={() => setSimSpeed(value)}
            className={`btn px-1.5 py-0.5 text-[9px] ${
              simSpeed === value ? 'border-phosphor/60 text-phosphor' : 'text-slate-500'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <button type="button" className="btn shrink-0 px-2 py-0.5 text-[9px]" onClick={startTour}>
        DEMO
      </button>

      <button
        type="button"
        className="btn shrink-0 px-2 py-0.5 text-[9px]"
        onClick={() => setInspectorOpen(true)}
      >
        INSPECT PROMPT
      </button>

      <div className="flex shrink-0 items-center gap-1">
        <AudioMeter />
        <button
          type="button"
          aria-pressed={muted}
          className="btn px-1.5 py-0.5 text-[9px]"
          onClick={() => setSettings({ muted: !muted })}
        >
          {muted ? 'UNMUTE' : 'MUTE'}
        </button>
      </div>

      <button
        type="button"
        aria-label="Open context ledger"
        onClick={() => openLedger(0)}
        className="flex min-w-[380px] flex-1 flex-col gap-1 rounded-sm border border-phosphor/30 bg-phosphor/5 px-3 py-1 text-left transition-colors hover:border-phosphor/60 hover:bg-phosphor/10"
      >
        <span className="flex items-baseline gap-2 font-mono text-[11px] tracking-wide text-phosphor glow-cyan">
          <span className="hud-label text-phosphor/60">CTX</span>
          <span>
            {fmtTokens(tokens)} / {fmtTokens(CONTEXT_WINDOW)} TOKENS · CACHE HIT{' '}
            {cacheHit === null ? '·' : fmtPct(cacheHit)} · {cost}/TURN · ZERO RAG
            {prefixCache.streak > 0
              ? ` · STREAK ${prefixCache.streak} · ${fmtPct(
                  prefixCache.promptTokens > 0 ? prefixCache.cachedTokens / prefixCache.promptTokens : 0,
                  1,
                )} CACHED`
              : ''}
          </span>
        </span>
        <span className="block h-[3px] w-full overflow-hidden rounded-full bg-hairline">
          <span
            className="block h-full rounded-full bg-phosphor shadow-[0_0_8px_rgba(34,211,238,0.8)]"
            style={{ width: `${(fill * 100).toFixed(2)}%` }}
          />
        </span>
      </button>

      <PromptInspectorModal open={inspectorOpen} onClose={() => setInspectorOpen(false)} />
    </div>
  );
}
