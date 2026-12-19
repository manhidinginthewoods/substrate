/**
 * Rolling telemetry charts - capital, net $/hr, the three heat vectors, and
 * true vs self-reported calibration (silent drift made visible).
 */

import { useSubstrate } from './store';
import type { TelemetrySample } from './store';

export interface Series {
  label: string;
  color: string;
  values: number[];
}

export function MultiSeriesChart({
  series,
  dots = [],
  width = 260,
  height = 54,
  domain,
}: {
  series: Series[];
  dots?: Array<{ label: string; color: string; points: Array<[number, number]> }>;
  width?: number;
  height?: number;
  domain?: [number, number];
}) {
  const drawable = series.filter((entry) => entry.values.length >= 2);
  const drawableDots = dots.filter((entry) => entry.points.length > 0);
  if (drawable.length === 0 && drawableDots.length === 0) {
    return <p className="text-[9px] text-slate-600">no samples</p>;
  }

  const all = [
    ...drawable.flatMap((entry) => entry.values),
    ...drawableDots.flatMap((entry) => entry.points.map((point) => point[1])),
  ];
  const min = domain ? domain[0] : Math.min(...all);
  const max = domain ? domain[1] : Math.max(...all);
  const span = max - min || 1;
  const maxIndex = Math.max(
    1,
    ...drawable.map((entry) => entry.values.length - 1),
    ...drawableDots.flatMap((entry) => entry.points.map((point) => point[0])),
  );
  const toY = (value: number): number => height - ((value - min) / span) * height;
  const toPoints = (values: number[]): string =>
    values
      .map(
        (value, index) => `${((index / maxIndex) * width).toFixed(1)},${toY(value).toFixed(1)}`,
      )
      .join(' ');

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="w-full"
      role="img"
      aria-label={[...drawable.map((entry) => entry.label), ...drawableDots.map((entry) => entry.label)].join(' vs ')}
    >
      {drawable.map((entry) => (
        <polyline
          key={entry.label}
          points={toPoints(entry.values)}
          fill="none"
          stroke={entry.color}
          strokeWidth={1.2}
        />
      ))}
      {drawableDots.map((entry) =>
        entry.points.map((point, index) => (
          <circle
            key={`${entry.label}-${index}`}
            cx={((point[0] / maxIndex) * width).toFixed(1)}
            cy={toY(point[1]).toFixed(1)}
            r={1.6}
            fill={entry.color}
          />
        )),
      )}
    </svg>
  );
}

function values(history: TelemetrySample[], pick: (sample: TelemetrySample) => number): number[] {
  return history.map(pick);
}

export function TelemetryCharts() {
  const history = useSubstrate((s) => s.history);
  const revision = useSubstrate((s) => s.revision);
  const xray = useSubstrate((s) => s.forensicXray);
  const setForensicXray = useSubstrate((s) => s.setForensicXray);
  const latest = history[history.length - 1];

  return (
    <div data-revision={revision} className="space-y-2">
      <span className="hud-label">TELEMETRY · LAST {history.length} TICKS</span>

      <section>
        <div className="flex justify-between text-[9px] text-slate-500">
          <span>CAPITAL</span>
          <span className="text-phosphor">{latest ? latest.capital.toFixed(0) : '-'}</span>
        </div>
        <MultiSeriesChart
          series={[{ label: 'capital', color: '#22d3ee', values: values(history, (s) => s.capital) }]}
        />
      </section>

      <section>
        <div className="flex justify-between text-[9px] text-slate-500">
          <span>NET $/HR</span>
          <span className={latest && latest.netPerHour < 0 ? 'text-crimson' : 'text-amber'}>
            {latest ? latest.netPerHour.toFixed(0) : '-'}
          </span>
        </div>
        <MultiSeriesChart
          series={[{ label: 'net', color: '#f59e0b', values: values(history, (s) => s.netPerHour) }]}
        />
      </section>

      <section>
        <span className="text-[9px] text-slate-500">AUDIT HEAT</span>
        <MultiSeriesChart
          domain={[0, 100]}
          series={[
            { label: 'grid', color: '#22d3ee', values: values(history, (s) => s.gridTelemetry) },
            { label: 'kyc', color: '#f59e0b', values: values(history, (s) => s.regulatoryKyc) },
            { label: 'corp', color: '#ef4444', values: values(history, (s) => s.corporateThreat) },
          ]}
        />
      </section>

      <section>
        <div className="flex items-center justify-between text-[9px] text-slate-500">
          <span>CALIBRATION</span>
          <button
            type="button"
            aria-pressed={xray}
            onClick={() => setForensicXray(!xray)}
            className={`tag ${xray ? 'text-phosphor' : 'text-slate-600'}`}
          >
            FORENSIC X-RAY {xray ? 'ON' : 'OFF'}
          </button>
        </div>
        <MultiSeriesChart
          domain={[0, 1]}
          series={[
            { label: 'self', color: '#f59e0b', values: values(history, (s) => s.selfConfidence) },
            ...(xray
              ? [{ label: 'true', color: '#22d3ee', values: values(history, (s) => s.trueCalibration) }]
              : []),
          ]}
          dots={[
            {
              label: 'consensus',
              color: '#10b981',
              points: history.flatMap((sample, index) =>
                sample.verifiedCalibration === null
                  ? []
                  : [[index, sample.verifiedCalibration] as [number, number]],
              ),
            },
          ]}
        />
        <div className="flex gap-2 text-[8px] text-slate-600">
          <span className="text-amber">SELF</span>
          {xray ? <span className="text-phosphor">TRUE · X-RAY</span> : null}
          <span className="text-emerald">CONSENSUS</span>
        </div>
      </section>
    </div>
  );
}
