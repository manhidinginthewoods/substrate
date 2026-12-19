/**
 * HUD widget stack: audit heat vectors, SLA/swarm telemetry and every
 * scriptable panel registered through the sandbox's `ctx.hud` service.
 */

import { reportedCalibration } from '../engine/agents';
import type { HeatVector } from '../engine/types';
import { clamp, fmtPct } from './format';
import { useSubstrate } from './store';
import { MissionTracker } from './MissionTracker';
import { OpsBar } from './OpsBar';
import { InterceptsInbox } from './InterceptsInbox';
import { BountiesPanel } from './BountiesPanel';
import { TelemetryCharts } from './TelemetryCharts';
import { CampaignBar } from './CampaignBar';
import { ScratchQuickstart } from './ScratchQuickstart';

const HEAT_VECTORS: ReadonlyArray<{ key: HeatVector; label: string }> = [
  { key: 'gridTelemetry', label: 'GRID TELEMETRY' },
  { key: 'regulatoryKyc', label: 'REGULATORY KYC' },
  { key: 'corporateThreat', label: 'CORPORATE THREAT' },
];

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

export function Sparkline({
  values,
  width = 120,
  height = 24,
  color = '#22d3ee',
}: {
  values: number[];
  width?: number;
  height?: number;
  color?: string;
}) {
  if (values.length < 2) return null;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min;
  const stepX = width / (values.length - 1);
  const points = values
    .map((value, index) => {
      const x = index * stepX;
      const y = span === 0 ? height / 2 : height - ((value - min) / span) * height;
      return `${round2(x)},${round2(y)}`;
    })
    .join(' ');
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="img" aria-label="sparkline">
      <polyline points={points} fill="none" stroke={color} strokeWidth={1.5} />
    </svg>
  );
}

function heatTone(value: number): { text: string; bar: string } {
  if (value > 85) return { text: 'text-crimson', bar: 'bg-crimson' };
  if (value > 65) return { text: 'text-amber', bar: 'bg-amber' };
  if (value > 40) return { text: 'text-phosphor', bar: 'bg-phosphor' };
  return { text: 'text-emerald', bar: 'bg-emerald' };
}

function Meter({
  label,
  value,
  max,
  tone,
  bar,
}: {
  label: string;
  value: number;
  max: number;
  tone: string;
  bar: string;
}) {
  const ratio = max > 0 ? clamp(value / max, 0, 1) : 0;
  return (
    <div>
      <div className="flex items-center justify-between">
        <span className="hud-label">{label}</span>
        <span className={`hud-value text-[11px] ${tone}`}>{value.toFixed(1)}</span>
      </div>
      <div className="mt-0.5 h-[3px] w-full overflow-hidden rounded-full bg-hairline">
        <div className={`h-full rounded-full ${bar}`} style={{ width: `${(ratio * 100).toFixed(1)}%` }} />
      </div>
    </div>
  );
}

function HudPanelBody({ panel }: { panel: SubstrateHudPanel }) {
  switch (panel.type) {
    case 'gauge': {
      const data = panel.data as { value: number; max: number; unit?: string };
      const ratio = data.max > 0 ? clamp(data.value / data.max, 0, 1) : 0;
      return (
        <div>
          <div className="flex items-baseline justify-between">
            <span className="hud-label">VALUE</span>
            <span className="hud-value">
              {data.value} / {data.max}
              {data.unit ? ` ${data.unit}` : ''}
            </span>
          </div>
          <div className="mt-1 h-1 w-full overflow-hidden rounded-full bg-hairline">
            <div
              className="h-full rounded-full bg-phosphor shadow-[0_0_8px_rgba(34,211,238,0.6)]"
              style={{ width: `${(ratio * 100).toFixed(1)}%` }}
            />
          </div>
        </div>
      );
    }
    case 'table': {
      const rows = panel.data as Array<[string, string | number]>;
      return (
        <table className="w-full font-mono text-[10.5px]">
          <tbody>
            {rows.map(([key, value], index) => (
              <tr key={`${key}-${index}`} className="border-b border-hairline/50 last:border-0">
                <td className="py-0.5 pr-2 text-slate-500">{key}</td>
                <td className="py-0.5 text-right text-slate-200">{value}</td>
              </tr>
            ))}
          </tbody>
        </table>
      );
    }
    case 'sparkline': {
      const values = panel.data as number[];
      return <Sparkline values={values} width={220} height={36} />;
    }
    case 'alert': {
      const message = panel.data as string;
      return <p className="terminal-text text-amber">{message}</p>;
    }
  }
}

function HudPanelCard({ id, panel }: { id: string; panel: SubstrateHudPanel }) {
  return (
    <section className="panel" data-panel-id={id}>
      <header className="panel-header">
        <span>{panel.title}</span>
        <span className="tag text-slate-500">{panel.type}</span>
      </header>
      <div className="p-2">
        <HudPanelBody panel={panel} />
      </div>
    </section>
  );
}

export function HudWidgets() {
  const world = useSubstrate((s) => s.world);
  const hudPanels = useSubstrate((s) => s.hudPanels);
  // World and hud panel objects mutate in place; revision drives re-renders.
  const revision = useSubstrate((s) => s.revision);

  const reportedMean =
    world.agents.length === 0
      ? 1
      : world.agents.reduce((sum, agent) => sum + reportedCalibration(agent, world.tick), 0) / world.agents.length;

  return (
    <div data-revision={revision} className="flex flex-col gap-2 overflow-y-auto p-2">
      <ScratchQuickstart />
      <section className="panel">
        <div className="p-2">
          <MissionTracker />
          <div className="mt-2 border-t border-hairline pt-2">
            <CampaignBar />
          </div>
        </div>
      </section>

      <section className="panel">
        <div className="p-2">
          <OpsBar />
        </div>
      </section>

      <section className="panel">
        <div className="p-2">
          <InterceptsInbox />
        </div>
      </section>

      <section className="panel">
        <div className="p-2">
          <BountiesPanel />
        </div>
      </section>

      <section className="panel">
        <div className="p-2">
          <TelemetryCharts />
        </div>
      </section>

      <section className="panel">
        <header className="panel-header">
          <span>AUDIT HEAT</span>
          <span className="text-slate-500">PEAK {world.metrics.peakHeat.toFixed(0)}</span>
        </header>
        <div className="flex flex-col gap-1.5 p-2">
          {HEAT_VECTORS.map(({ key, label }) => {
            const value = world.audit[key];
            const tone = heatTone(value);
            return <Meter key={key} label={label} value={value} max={100} tone={tone.text} bar={tone.bar} />;
          })}
        </div>
      </section>

      <section className="panel">
        <header className="panel-header">
          <span>OPS</span>
          <span className="text-slate-500">{world.agents.length} AGENTS</span>
        </header>
        <div className="grid grid-cols-2 gap-2 p-2">
          <div>
            <span className="hud-label">SLA UPTIME</span>
            <div className="hud-value text-emerald">{fmtPct(world.metrics.slaUptime, 1)}</div>
          </div>
          <div>
            <span className="hud-label">SWARM CAL (REPORTED)</span>
            <div className="hud-value text-phosphor">{fmtPct(reportedMean, 1)}</div>
          </div>
        </div>
      </section>

      {Object.entries(hudPanels).map(([id, panel]) => (
        <HudPanelCard key={id} id={id} panel={panel} />
      ))}
    </div>
  );
}
