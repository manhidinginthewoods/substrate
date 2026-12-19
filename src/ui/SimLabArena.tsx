/**
 * SimLab Arena - the 200x headless A/B race and the Context Ablation Arena.
 *
 * Pure projection over `store.simlab`: the parent owns the workers, so the run
 * triggers arrive as props and this component only renders racing equity
 * curves, race stat tiles and the regime comparison matrix.
 */

import { useEffect, useState } from 'react';
import { useSubstrate } from './store';
import { fmtCompact, fmtMoney, fmtPct, fmtSignedMoney } from './format';
import { buildScalpelCurve, runShowdownMatrix, showdownToCsv, showdownToMarkdown } from '../engine/ablation';
import type { AblationResult, ScalpelCurve, ShowdownResult } from '../engine/ablation';
import type { AblationRegime } from '../engine/types';
import type { ScriptedRaceResult, SimlabFrame, SimlabProgress } from '../runtime/simlabRunner';

export interface SimLabArenaProps {
  onRunRace: () => void | Promise<void>;
  onRunAblation: (query?: string) => void | Promise<void>;
}

export interface EquityChartSeries {
  label: string;
  color: string;
  points: number[][];
}

export interface EquityChartProps {
  series: EquityChartSeries[];
  width?: number;
  height?: number;
  className?: string;
  /** Simulated tick to mark with a vertical cursor (time-travel scrubber). */
  cursorXValue?: number;
}

type SimLabTab = 'race' | 'ablation' | 'showdown';

/** Equity-vs-context-size curve with the selected window highlighted. */
function ScalpelChart({ curve, selected }: { curve: ScalpelCurve; selected: number }) {
  const width = 640;
  const height = 150;
  const pad = 24;
  const equities = curve.points.map((point) => point.equity);
  const min = Math.min(...equities);
  const max = Math.max(...equities);
  const span = max - min || 1;
  const x = (index: number): number =>
    pad + (index / Math.max(1, curve.points.length - 1)) * (width - pad * 2);
  const y = (value: number): number => pad + (1 - (value - min) / span) * (height - pad * 2 - 12);
  const polyline = curve.points.map((point, index) => `${x(index).toFixed(1)},${y(point.equity).toFixed(1)}`).join(' ');

  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="w-full" role="img" aria-label="context scalpel curve">
      <polyline points={polyline} fill="none" stroke="#22d3ee" strokeWidth={1.5} />
      {curve.points.map((point, index) => (
        <g key={point.windowTokens}>
          <circle
            cx={x(index)}
            cy={y(point.equity)}
            r={index === selected ? 4 : 2.5}
            fill={index === selected ? '#f59e0b' : '#22d3ee'}
          />
          <text x={x(index)} y={y(point.equity) - 7} fontSize={7.5} fill="#64748b" textAnchor="middle">
            {point.hopsVisible}
          </text>
          <text x={x(index)} y={height - 4} fontSize={7.5} fill="#475569" textAnchor="middle">
            {fmtCompact(point.windowTokens)}
          </text>
        </g>
      ))}
    </svg>
  );
}

interface RegimeMeta {
  label: string;
  color: string;
}

interface StatTile {
  label: string;
  value: string;
}

const BASELINE_COLOR = '#f59e0b';
const CANDIDATE_COLOR = '#22d3ee';

const REGIME_META: Record<AblationRegime, RegimeMeta> = {
  'truncated-128k': { label: '128K truncated', color: '#ef4444' },
  'rag-topk': { label: 'RAG top-K', color: '#f59e0b' },
  'full-ledger': { label: 'Savant 2M full', color: '#22d3ee' },
};

const ABLATION_COLUMNS = ['Regime', 'Hops Found', 'Compile', 'Net $/hr Δ', 'Peak Heat', 'Final Equity'] as const;

const TIMELINE_WIDTH = 1000;
const TIMELINE_HEIGHT = 96;
const TIMELINE_PAD = 20;

const STREAM_SHORT: Record<string, string> = {
  VENDOR_CHANGELOG: 'VENDOR',
  AGENT_CALIBRATION: 'CAL',
  L2_TAPE: 'L2',
  GRID_TELEMETRY: 'GRID',
  DARK_FIBER: 'FIBER',
  OSINT: 'OSINT',
  SLA_RECEIPTS: 'SLA',
  PDF_DOSSIER: 'PDF',
  CHECKSUMS: 'SUM',
  SCRIPT_REPO: 'REPO',
  WORLD_LORE: 'LORE',
  ARCHITECT: 'ARCH',
};

export interface ContextTimelineProps {
  ablation: AblationResult;
  /** Defaults to the store's openLedger. */
  onOpenHop?: (tokenOffset: number, logId: string) => void;
}

/**
 * Visual context timeline: full Savant coverage, the 128K truncation tail,
 * RAG keyword hit ticks, and one clickable pin per buried hop.
 */
export function ContextTimeline({ ablation, onOpenHop }: ContextTimelineProps) {
  const openLedger = useSubstrate((s) => s.openLedger);
  const open = onOpenHop ?? openLedger;
  const innerW = TIMELINE_WIDTH - TIMELINE_PAD * 2;
  const toX = (offset: number): number =>
    TIMELINE_PAD + (ablation.ledgerTokens > 0 ? (offset / ablation.ledgerTokens) * innerW : 0);
  const barY = 22;
  const barH = 10;
  const windowX = toX(ablation.truncatedWindowStart);
  const hopsOutside = ablation.hops.filter((hop) => hop.tokenOffset < ablation.truncatedWindowStart).length;
  const ragMissed = ablation.hops.filter((hop) => !hop.foundBy.ragTopK).length;

  return (
    <div className="panel">
      <div className="panel-header">
        <span>CONTEXT TIMELINE</span>
        <span className="hud-label">0 → {ablation.ledgerTokens.toLocaleString('en-US')} TOKENS</span>
      </div>
      <div className="p-2">
        <svg
          viewBox={`0 0 ${TIMELINE_WIDTH} ${TIMELINE_HEIGHT}`}
          className="w-full"
          role="img"
          aria-label="context timeline"
        >
          {/* Savant 2M: full-ledger coverage */}
          <rect x={TIMELINE_PAD} y={barY} width={innerW} height={barH} rx={2} fill="#22d3ee" opacity={0.85} />
          {/* 128K truncation tail */}
          <rect
            x={windowX}
            y={barY - 4}
            width={Math.max(0, TIMELINE_WIDTH - TIMELINE_PAD - windowX)}
            height={barH + 8}
            fill="#ef4444"
            opacity={0.3}
          />
          <text x={windowX + 4} y={barY - 8} fontSize={8} fill="#fca5a5">
            128K WINDOW
          </text>
          {/* RAG keyword hits */}
          {ablation.ragHitOffsets.map((offset, index) => (
            <line
              key={`rag-${index}`}
              x1={toX(offset)}
              x2={toX(offset)}
              y1={barY + barH}
              y2={barY + barH + 6}
              stroke="#f59e0b"
              strokeWidth={1}
              opacity={0.85}
            />
          ))}
          {/* Clickable hop pins */}
          {ablation.hops.map((hop) => {
            const x = toX(hop.tokenOffset);
            const missed = !hop.foundBy.ragTopK;
            const label = `H${hop.hop} ${STREAM_SHORT[hop.stream] ?? hop.stream} @${fmtCompact(hop.tokenOffset)}`;
            return (
              <g
                key={hop.logId}
                role="button"
                tabIndex={0}
                aria-label={`open hop ${hop.hop} at token ${hop.tokenOffset}`}
                className="cursor-pointer"
                onClick={() => open(hop.tokenOffset, hop.logId)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ' ') open(hop.tokenOffset, hop.logId);
                }}
              >
                <line
                  x1={x}
                  x2={x}
                  y1={barY + barH + 6}
                  y2={barY + barH + 17}
                  stroke="#94a3b8"
                  strokeDasharray="2 2"
                />
                <circle
                  cx={x}
                  cy={barY + barH + 23}
                  r={4}
                  fill={missed ? '#22d3ee' : '#f59e0b'}
                  stroke="#06080b"
                  strokeWidth={1}
                />
                <text x={x} y={barY + barH + 38} fontSize={8.5} fill="#cbd5e1" textAnchor="middle">
                  {label}
                </text>
              </g>
            );
          })}
          {/* Token axis */}
          {[0, 0.25, 0.5, 0.75, 1].map((fraction) => (
            <text
              key={fraction}
              x={TIMELINE_PAD + innerW * fraction}
              y={TIMELINE_HEIGHT - 2}
              fontSize={7.5}
              fill="#475569"
              textAnchor={fraction === 0 ? 'start' : fraction === 1 ? 'end' : 'middle'}
            >
              {fmtCompact(ablation.ledgerTokens * fraction)}
            </text>
          ))}
        </svg>
        <p className="mt-1 text-[10px] leading-relaxed text-slate-500">
          {`${hopsOutside}/${ablation.hopsTotal} hops fall outside the 128K window · RAG missed ${ragMissed} hop${ragMissed === 1 ? '' : 's'} with zero shared causal keywords · ${ablation.ragHitOffsets.length} keyword hits`}
        </p>
      </div>
    </div>
  );
}

const PAD_LEFT = 44;
const PAD_RIGHT = 12;
const PAD_TOP = 22;
const PAD_BOTTOM = 22;

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function tabClass(active: boolean): string {
  return `border-b px-2 py-1 text-[10px] tracking-[0.14em] uppercase transition-colors ${
    active
      ? 'border-phosphor text-phosphor'
      : 'border-transparent text-slate-500 hover:text-slate-300'
  }`;
}

function raceSeriesFor(result: ScriptedRaceResult): EquityChartSeries[] {
  return [
    {
      label: 'baseline',
      color: BASELINE_COLOR,
      points: result.baseline.frames.map((frame) => [frame.tick, frame.equity]),
    },
    {
      label: 'candidate',
      color: CANDIDATE_COLOR,
      points: result.candidate.frames.map((frame) => [frame.tick, frame.equity]),
    },
  ];
}

function ablationSeriesFor(ablation: AblationResult): EquityChartSeries[] {
  return ablation.runs.map((run) => ({
    label: REGIME_META[run.regime].label,
    color: REGIME_META[run.regime].color,
    points: run.report.samples.map((sample) => [sample.tick, sample.equity]),
  }));
}

function progressSummary(progress: SimlabProgress[]): string {  if (progress.length === 0) return 'racing at 200x…';
  const latest = new Map<string, SimlabProgress>();
  for (const entry of progress) latest.set(entry.run, entry);
  return [...latest.values()]
    .map((entry) => `${entry.run} · t${entry.tick} · ${fmtMoney(entry.equity)}`)
    .join('   →   ');
}

/** Nearest recorded frame to a scrub tick (frames are sampled every 5 ticks). */
export function frameAt(frames: SimlabFrame[], tick: number): SimlabFrame | undefined {
  let best: SimlabFrame | undefined;
  for (const frame of frames) {
    if (!best || Math.abs(frame.tick - tick) < Math.abs(best.tick - tick)) best = frame;
  }
  return best;
}

function raceTiles(result: ScriptedRaceResult): StatTile[] {
  const candidate = result.candidate;
  return [
    { label: 'Final Equity', value: fmtMoney(candidate.finalEquity) },
    { label: 'P&L Δ (A/B)', value: fmtSignedMoney(result.equityGain) },
    { label: 'Peak Heat', value: candidate.peakHeat.toFixed(1) },
    { label: 'SLA Uptime', value: fmtPct(candidate.slaUptime, 1) },
    { label: 'kWh Cost', value: fmtMoney(candidate.kwhCost) },
    { label: 'Script Errors', value: String(candidate.scriptErrors.length) },
  ];
}

/**
 * Pure SVG line chart. Points are [tickIndex, equity] pairs; every series
 * shares one normalized domain so racing curves are directly comparable.
 */
export function EquityChart({ series, width = 640, height = 240, className, cursorXValue }: EquityChartProps) {
  const drawable = series.filter((entry) => entry.points.length > 0);
  if (drawable.length === 0) return null;

  let xMin = Number.POSITIVE_INFINITY;
  let xMax = Number.NEGATIVE_INFINITY;
  let yMin = Number.POSITIVE_INFINITY;
  let yMax = Number.NEGATIVE_INFINITY;
  for (const entry of drawable) {
    for (const point of entry.points) {
      const x = point[0];
      const y = point[1];
      if (x < xMin) xMin = x;
      if (x > xMax) xMax = x;
      if (y < yMin) yMin = y;
      if (y > yMax) yMax = y;
    }
  }

  const innerW = Math.max(1, width - PAD_LEFT - PAD_RIGHT);
  const innerH = Math.max(1, height - PAD_TOP - PAD_BOTTOM);
  const xSpan = xMax - xMin || 1;
  const ySpan = yMax - yMin || 1;
  const axisY = height - PAD_BOTTOM;
  const slot = innerW / drawable.length;
  const toX = (value: number): number => PAD_LEFT + ((value - xMin) / xSpan) * innerW;
  const toY = (value: number): number => PAD_TOP + (1 - (value - yMin) / ySpan) * innerH;

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      width={width}
      height={height}
      className={className}
      role="img"
      aria-label="equity chart"
    >
      {[0, 0.5, 1].map((fraction) => (
        <line
          key={fraction}
          x1={PAD_LEFT}
          y1={PAD_TOP + fraction * innerH}
          x2={width - PAD_RIGHT}
          y2={PAD_TOP + fraction * innerH}
          stroke="#1f2937"
          strokeDasharray="2 4"
        />
      ))}
      <line x1={PAD_LEFT} y1={PAD_TOP} x2={PAD_LEFT} y2={axisY} stroke="#334155" />
      <line x1={PAD_LEFT} y1={axisY} x2={width - PAD_RIGHT} y2={axisY} stroke="#334155" />
      {cursorXValue !== undefined && cursorXValue >= xMin && cursorXValue <= xMax ? (
        <line
          x1={toX(cursorXValue)}
          y1={PAD_TOP}
          x2={toX(cursorXValue)}
          y2={axisY}
          stroke="#22d3ee"
          strokeDasharray="3 3"
          opacity={0.8}
        />
      ) : null}
      <text x={PAD_LEFT - 6} y={PAD_TOP + 4} textAnchor="end" fontSize={8} fill="#64748b">
        {fmtCompact(yMax)}
      </text>
      <text x={PAD_LEFT - 6} y={axisY} textAnchor="end" fontSize={8} fill="#64748b">
        {fmtCompact(yMin)}
      </text>
      <text x={PAD_LEFT} y={height - 6} fontSize={8} fill="#64748b">
        {xMin}
      </text>
      <text x={width - PAD_RIGHT} y={height - 6} textAnchor="end" fontSize={8} fill="#64748b">
        {xMax}
      </text>
      {drawable.map((entry) => (
        <polyline
          key={entry.label}
          fill="none"
          stroke={entry.color}
          strokeWidth={1.5}
          strokeLinejoin="round"
          points={entry.points
            .map((point) => `${round2(toX(point[0]))},${round2(toY(point[1]))}`)
            .join(' ')}
        />
      ))}
      {drawable.map((entry, index) => {
        const x = PAD_LEFT + index * slot;
        return (
          <g key={`legend-${entry.label}`}>
            <line x1={x} y1={10} x2={x + 12} y2={10} stroke={entry.color} strokeWidth={2} />
            <text x={x + 16} y={13} fontSize={9} fill="#94a3b8">
              {entry.label}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

export function SimLabArena({ onRunRace, onRunAblation }: SimLabArenaProps) {
  const simlab = useSubstrate((state) => state.simlab);
  const world = useSubstrate((state) => state.world);
  const activeCrisis = useSubstrate((state) => state.activeCrisis);
  const [tab, setTab] = useState<SimLabTab>('race');
  const [ragQuery, setRagQuery] = useState('');
  const decoyDensity = useSubstrate((state) => state.decoyDensity);
  const setDecoyDensity = useSubstrate((state) => state.setDecoyDensity);
  const [scalpel, setScalpel] = useState<ScalpelCurve | null>(null);
  const [scalpelIndex, setScalpelIndex] = useState(0);
  const [computing, setComputing] = useState(false);
  const [showdown, setShowdown] = useState<ShowdownResult | null>(null);
  const [showdownBusy, setShowdownBusy] = useState(false);
  const [showdownStatus, setShowdownStatus] = useState<string | null>(null);
  const [scrubTick, setScrubTick] = useState(0);
  const { running, progress, result, ablation, ablationRunning, error } = simlab;

  useEffect(() => {
    setScrubTick(0);
  }, [result]);
  const busy = running || ablationRunning;

  const raceSeries = result ? raceSeriesFor(result) : [];
  const raceHasCurve = raceSeries.some((entry) => entry.points.length > 0);
  const ablationSeries = ablation ? ablationSeriesFor(ablation) : [];
  const ablationHasCurve = ablationSeries.some((entry) => entry.points.length > 0);
  const tiles = result ? raceTiles(result) : [];
  const scalpelPoint = scalpel ? scalpel.points[scalpelIndex] : undefined;

  const computeScalpel = async (): Promise<void> => {    if (computing) return;
    setComputing(true);
    // Yield so the sweeping state paints before the deterministic run blocks.
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    try {
      const curve = buildScalpelCurve({
        seed: world.seed,
        crisisId: activeCrisis,
        targetTokens: Math.max(50_000, world.ledger.targetTokens || 1_842_610),
        ticks: 240,
      });
      setScalpel(curve);
      setScalpelIndex(curve.points.length - 1);
    } finally {
      setComputing(false);
    }
  };

  // The guided tour can request a scalpel sweep from outside the component.
  const scalpelRequest = useSubstrate((state) => state.scalpelRequest);
  useEffect(() => {
    if (scalpelRequest > 0) void computeScalpel();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scalpelRequest]);

  const computeShowdown = async (): Promise<void> => {    if (showdownBusy) return;
    setShowdownBusy(true);
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    try {
      setShowdown(
        runShowdownMatrix({
          seed: world.seed,
          crisisId: activeCrisis,
          targetTokens: Math.max(50_000, world.ledger.targetTokens || 1_842_610),
          ticks: 240,
        }),
      );
    } finally {
      setShowdownBusy(false);
    }
  };

  const copyShowdown = async (): Promise<void> => {
    if (!showdown) return;
    try {
      await navigator.clipboard.writeText(showdownToMarkdown(showdown));
      setShowdownStatus('COPIED');
    } catch {
      setShowdownStatus('COPY FAILED');
    }
    window.setTimeout(() => setShowdownStatus(null), 1_600);
  };

  const exportShowdownCsv = (): void => {
    if (!showdown) return;
    const blob = new Blob([showdownToCsv(showdown)], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'substrate-showdown.csv';
    anchor.click();
    URL.revokeObjectURL(url);
  };

  return (
    <section className="panel flex min-h-0 flex-col" data-tour-target="simlab">
      <header className="panel-header flex-wrap">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setTab('race')}
            aria-pressed={tab === 'race'}
            className={tabClass(tab === 'race')}
          >
            A/B RACE
          </button>
          <button
            type="button"
            onClick={() => setTab('ablation')}
            aria-pressed={tab === 'ablation'}
            className={tabClass(tab === 'ablation')}
          >
            CONTEXT ABLATION
          </button>
          <button
            type="button"
            onClick={() => setTab('showdown')}
            aria-pressed={tab === 'showdown'}
            className={tabClass(tab === 'showdown')}
          >
            SHOWDOWN
          </button>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              setTab('ablation');
              void onRunAblation();
            }}
            disabled={busy}
          >
            RUN 128K vs RAG vs 2M ABLATION
          </button>
          <button
            type="button"
            className="btn"
            onClick={() => {
              void onRunRace();
            }}
            disabled={busy}
          >
            RUN 200X A/B RACE
          </button>
        </div>
      </header>

      <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-auto p-2">
        {error ? (
          <div
            role="alert"
            className="border border-crimson/60 bg-crimson/10 px-3 py-2 text-[11px] text-crimson"
          >
            {error}
          </div>
        ) : null}

        {tab === 'race' ? (
          <>
            <div className="panel">
              <div className="panel-header">
                <span>A/B equity race · 200x</span>
                <span className="hud-label">{result ? `winner: ${result.winner}` : 'idle'}</span>
              </div>
              <div className="flex flex-col gap-2 p-2">
                {running ? (
                  <div className="text-[10px] tracking-[0.08em] text-phosphor">
                    {progressSummary(progress)}
                  </div>
                ) : null}
                {raceHasCurve ? (
                  <EquityChart
                    series={raceSeries}
                    height={220}
                    className="w-full"
                    cursorXValue={result?.baseline.frames[scrubTick]?.tick}
                  />
                ) : (
                  <div className="hud-label py-6 text-center">
                    {running ? 'collecting frames…' : 'no race yet - run one'}
                  </div>
                )}

                {result ? (
                  <div className="space-y-1 border-t border-hairline pt-1">
                    <input
                      aria-label="Time-travel scrubber"
                      type="range"
                      min={0}
                      max={Math.max(0, result.baseline.frames.length - 1)}
                      value={scrubTick}
                      onChange={(event) => setScrubTick(Number(event.target.value))}
                      className="w-full accent-phosphor"
                    />
                    {(() => {
                      const base = result.baseline.frames[scrubTick];
                      const cand = result.candidate.frames[scrubTick];
                      if (!base || !cand) return null;
                      const rows: Array<{
                        label: string;
                        baseline: string;
                        candidate: string;
                        delta: number;
                        goodWhenNegative: boolean;
                      }> = [
                        { label: 'Equity', baseline: fmtMoney(base.equity), candidate: fmtMoney(cand.equity), delta: cand.equity - base.equity, goodWhenNegative: false },
                        { label: 'Temp', baseline: `${base.peakTempC.toFixed(1)}°C`, candidate: `${cand.peakTempC.toFixed(1)}°C`, delta: cand.peakTempC - base.peakTempC, goodWhenNegative: true },
                        { label: 'Heat', baseline: base.heat.toFixed(1), candidate: cand.heat.toFixed(1), delta: cand.heat - base.heat, goodWhenNegative: true },
                        { label: 'SLA uptime', baseline: fmtPct(base.slaUptime, 1), candidate: fmtPct(cand.slaUptime, 1), delta: cand.slaUptime - base.slaUptime, goodWhenNegative: false },
                      ];
                      return (
                        <div className="grid grid-cols-[70px_1fr_1fr_70px] items-center gap-x-2 text-[9.5px]">
                          <span className="hud-label">t={base.tick}</span>
                          <span className="hud-label text-right">BASELINE</span>
                          <span className="hud-label text-right">CANDIDATE</span>
                          <span className="hud-label text-right">Δ</span>
                          {rows.map((row) => {
                            const good = row.goodWhenNegative ? row.delta <= 0 : row.delta >= 0;
                            return (
                              <div key={row.label} className="contents">
                                <span className="text-slate-500">{row.label}</span>
                                <span className="text-right text-slate-400">{row.baseline}</span>
                                <span className="text-right text-slate-300">{row.candidate}</span>
                                <span className={`text-right tabular-nums ${good ? 'text-emerald' : 'text-crimson'}`}>
                                  {row.delta >= 0 ? '+' : ''}
                                  {row.label === 'SLA uptime'
                                    ? fmtPct(row.delta, 1)
                                    : row.delta.toFixed(row.label === 'Equity' ? 0 : 1)}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      );
                    })()}
                  </div>
                ) : null}
              </div>
            </div>
            {tiles.length > 0 ? (
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {tiles.map((tile) => (
                  <div
                    key={tile.label}
                    className="border border-hairline bg-slate-raised/60 px-2 py-1.5"
                  >
                    <div className="hud-label">{tile.label}</div>
                    <div className="hud-value">{tile.value}</div>
                  </div>
                ))}
              </div>
            ) : null}
          </>
        ) : tab === 'ablation' ? (
          <>
            <div className="panel">
              <div className="panel-header">
                <span>Context ablation · 128K vs RAG vs 2M</span>
                <span className="hud-label">
                  {ablation
                    ? `${ablation.hopsTotal} hops · ${fmtCompact(ablation.ledgerTokens)} tokens`
                    : 'idle'}
                </span>
              </div>
              <div className="flex flex-col gap-2 p-2">
                <div className="flex items-center gap-1">
                  <input
                    aria-label="RAG query"
                    value={ragQuery}
                    onChange={(event) => setRagQuery(event.target.value)}
                    placeholder="type your own RAG keywords…"
                    className="min-w-0 flex-1 rounded-sm border border-hairline bg-obsidian px-2 py-1 font-mono text-[10px] text-slate-300 outline-none focus:border-phosphor/50"
                  />
                  <button
                    type="button"
                    className="btn px-2 py-0.5 text-[9px]"
                    disabled={ablationRunning}
                    onClick={() => void onRunAblation(ragQuery.trim().length > 0 ? ragQuery.trim() : undefined)}
                  >
                    RUN RAG
                  </button>
                </div>
                {ablation ? (
                  <p className="text-[9px] leading-relaxed text-slate-500">query: {ablation.query}</p>
                ) : null}
                <div className="flex flex-wrap items-center gap-1 text-[9px]">
                  <span className="hud-label">ADVERSARIAL DECOYS</span>
                  {([0, 0.5, 0.9] as const).map((density) => (
                    <button
                      key={density}
                      type="button"
                      aria-pressed={decoyDensity === density}
                      disabled={ablationRunning}
                      onClick={() => {
                        setDecoyDensity(density);
                        void onRunAblation();
                      }}
                      className={`btn px-1.5 py-0 text-[8.5px] ${decoyDensity === density ? 'border-amber/60 text-amber' : ''}`}
                    >
                      {density === 0 ? 'OFF' : density === 0.5 ? '50%' : '90%'}
                    </button>
                  ))}
                  {ablation && ablation.decoyDensity > 0 ? (
                    <span className="text-crimson">
                      DECOY HIT {(ablation.decoyHitRatio * 100).toFixed(0)}%
                    </span>
                  ) : null}
                </div>
                {ablationRunning ? (
                  <div className="text-[10px] tracking-[0.08em] text-phosphor">
                    ablating 128K vs RAG vs 2M…
                  </div>
                ) : null}
                {ablationHasCurve ? (
                  <EquityChart series={ablationSeries} height={220} className="w-full" />
                ) : (
                  <div className="hud-label py-6 text-center">
                    {ablationRunning ? 'collecting frames…' : 'no ablation yet - run one'}
                  </div>
                )}
              </div>
            </div>
            {ablation ? <ContextTimeline ablation={ablation} /> : null}
            <div className="panel">
              <div className="panel-header">
                <span>CONTEXT SCALPEL · 32K → 4M</span>
                <button
                  type="button"
                  className="btn px-2 py-0.5 text-[9px]"
                  disabled={computing}
                  onClick={() => void computeScalpel()}
                >
                  {computing ? 'SWEEPING…' : 'COMPUTE SCALPEL'}
                </button>
              </div>
              {scalpel && scalpelPoint ? (
                <div className="p-2">
                  <input
                    aria-label="Context window"
                    type="range"
                    min={0}
                    max={scalpel.points.length - 1}
                    step={1}
                    value={scalpelIndex}
                    onChange={(event) => setScalpelIndex(Number(event.target.value))}
                    className="w-full accent-phosphor"
                  />
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-400">
                    <span>WINDOW {fmtCompact(scalpelPoint.windowTokens)}</span>
                    <span className="text-phosphor">
                      {scalpelPoint.hopsVisible}/{scalpelPoint.totalHops} HOPS VISIBLE
                    </span>
                    <span className={scalpelPoint.pnlDelta >= 0 ? 'text-emerald' : 'text-crimson'}>
                      {fmtSignedMoney(scalpelPoint.pnlDelta)}
                    </span>
                  </div>
                  <ScalpelChart curve={scalpel} selected={scalpelIndex} />
                </div>
              ) : (
                <p className="hud-label p-2">compute to sweep 32K → 4M and expose the cliff</p>
              )}
            </div>
            {ablation ? (
              <div className="panel">
                <div className="panel-header">
                  <span>Regime comparison</span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left text-[11px]">
                    <thead>
                      <tr className="border-b border-hairline">
                        {ABLATION_COLUMNS.map((column) => (
                          <th key={column} className="hud-label px-2 py-1 font-normal">
                            {column}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {ablation.runs.map((run) => {
                        const meta = REGIME_META[run.regime];
                        return (
                          <tr key={run.regime} className="border-b border-hairline/60 last:border-0">
                            <td className="px-2 py-1" style={{ color: meta.color }}>
                              {meta.label}
                            </td>
                            <td className="px-2 py-1">
                              {run.hopsFound}/{run.totalHops}
                            </td>
                            <td
                              className={`px-2 py-1 ${
                                run.compilePass ? 'text-emerald' : 'text-crimson'
                              }`}
                            >
                              {run.compilePass ? 'PASS' : 'FAIL'}
                            </td>
                            <td className="px-2 py-1">{fmtSignedMoney(run.netPerHourDelta)}</td>
                            <td className="px-2 py-1">{run.peakAuditHeat.toFixed(1)}</td>
                            <td className="px-2 py-1">{fmtMoney(run.finalEquity)}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : null}
          </>
        ) : (
          <div className="panel">
            <div className="panel-header">
              <span>6-regime showdown matrix</span>
              <button
                type="button"
                className="btn px-2 py-0.5 text-[9px]"
                disabled={showdownBusy}
                onClick={() => void computeShowdown()}
              >
                {showdownBusy ? 'RACING…' : 'RUN SHOWDOWN'}
              </button>
            </div>
            {showdown ? (
              <div className="space-y-2 p-2">
                <div className="flex flex-wrap items-center gap-1">
                  <button type="button" className="btn px-2 py-0.5 text-[9px]" onClick={() => void copyShowdown()}>
                    COPY MARKDOWN
                  </button>
                  <button type="button" className="btn px-2 py-0.5 text-[9px]" onClick={exportShowdownCsv}>
                    EXPORT CSV
                  </button>
                  {showdownStatus ? <span className="text-[9px] text-phosphor">{showdownStatus}</span> : null}
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left text-[10.5px]">
                    <thead>
                      <tr className="border-b border-hairline">
                        {['Regime', 'Hops', 'Compile', 'Peak Heat', 'Final Equity', 'Δ vs 128K'].map((column) => (
                          <th key={column} className="hud-label px-2 py-1 font-normal">
                            {column}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {showdown.rows.map((row) => (
                        <tr key={row.regime} className="border-b border-hairline/60 last:border-0">
                          <td className="px-2 py-1 text-slate-300">{row.label}</td>
                          <td className="px-2 py-1">
                            {row.hopsFound}/{row.totalHops}
                          </td>
                          <td className={`px-2 py-1 ${row.compilePass ? 'text-emerald' : 'text-crimson'}`}>
                            {row.compilePass ? 'PASS' : 'FAIL'}
                          </td>
                          <td className="px-2 py-1">{row.peakHeat.toFixed(1)}</td>
                          <td className="px-2 py-1">{fmtMoney(row.finalEquity)}</td>
                          <td className={`px-2 py-1 ${row.equityDeltaVs128k >= 0 ? 'text-emerald' : 'text-crimson'}`}>
                            {fmtSignedMoney(row.equityDeltaVs128k)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : (
              <p className="hud-label p-2">run the matrix to compare all six regimes</p>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
