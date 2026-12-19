// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { ContextTimeline, EquityChart, SimLabArena, frameAt } from '../../src/ui/SimLabArena';
import { fmtMoney } from '../../src/ui/format';
import { useSubstrate } from '../../src/ui/store';
import type { SimlabUiState } from '../../src/ui/store';
import type { ScriptedRaceResult, ScriptedRunResult } from '../../src/runtime/simlabRunner';
import type { AblationResult } from '../../src/engine/ablation';
import type { SimReport, SimSample } from '../../src/engine/types';

const pristineSimlab: SimlabUiState = useSubstrate.getState().simlab;

function setSimlab(patch: Partial<SimlabUiState>): void {
  useSubstrate.setState({ simlab: { ...pristineSimlab, ...patch } });
}

afterEach(() => {
  cleanup();
  useSubstrate.setState({ simlab: pristineSimlab });
});

function samples(equities: number[]): SimSample[] {
  return equities.map((equity, index) => ({
    tick: index * 5,
    equity,
    heat: 40 + index,
    calibration: 0.8,
    powerKW: 120,
  }));
}

function report(label: string, equities: number[]): SimReport {
  const finalEquity = equities[equities.length - 1] ?? 0;
  const firstEquity = equities[0] ?? 0;
  return {
    label,
    seed: 7,
    ticks: equities.length * 5,
    samples: samples(equities),
    finalEquity,
    pnlDelta: finalEquity - firstEquity,
    peakHeat: 70,
    meanCalibration: 0.8,
    slaUptime: 0.99,
    kwhCost: 100,
    drawdown: 0.1,
    passedDoctrine: true,
    notes: [],
    wallMs: 12,
  };
}

function runResult(label: 'baseline' | 'candidate', equities: number[]): ScriptedRunResult {
  const finalEquity = equities[equities.length - 1] ?? 0;
  const firstEquity = equities[0] ?? 0;
  return {
    label,
    frames: equities.map((equity, index) => ({
      tick: index * 5,
      equity,
      heat: 40 + index,
      calibration: 0.9,
      powerKW: 120,
      netPerHour: equity / 100,
      peakTempC: 60 + index * 0.1,
      slaUptime: 0.99,
      activeBreaches: 0,
    })),
    finalEquity,
    pnlDelta: finalEquity - firstEquity,
    peakHeat: 70,
    meanCalibration: 0.9,
    slaUptime: 0.99,
    kwhCost: 100,
    drawdown: 0.1,
    scriptErrors: [],
    wallMs: 20,
  };
}

const fakeRace: ScriptedRaceResult = {
  baseline: runResult('baseline', [2_000_000, 2_200_000]),
  candidate: {
    ...runResult('candidate', [2_050_000, 2_500_000]),
    peakHeat: 87.5,
    slaUptime: 0.992,
    kwhCost: 4200,
    scriptErrors: ['boom one', 'boom two'],
  },
  winner: 'candidate',
  equityGain: 250_000,
};

const fakeAblation: AblationResult = {
  seed: 7,
  crisisId: 'crisis-1-ghost-slippage',
  query: 'why is net decaying',
  ledgerTokens: 1_840_000,
  hopsTotal: 9,
  hops: [
    { hop: 1, logId: 'hop-1', stream: 'VENDOR_CHANGELOG', tokenOffset: 184_000, foundBy: { truncated128k: false, ragTopK: false, fullLedger: true } },
    { hop: 2, logId: 'hop-2', stream: 'AGENT_CALIBRATION', tokenOffset: 640_000, foundBy: { truncated128k: false, ragTopK: true, fullLedger: true } },
    { hop: 3, logId: 'hop-3', stream: 'L2_TAPE', tokenOffset: 1_140_000, foundBy: { truncated128k: false, ragTopK: false, fullLedger: true } },
    { hop: 4, logId: 'hop-4', stream: 'PDF_DOSSIER', tokenOffset: 1_430_000, foundBy: { truncated128k: false, ragTopK: false, fullLedger: true } },
    { hop: 5, logId: 'hop-5', stream: 'GRID_TELEMETRY', tokenOffset: 800_000, foundBy: { truncated128k: false, ragTopK: false, fullLedger: true } },
    { hop: 6, logId: 'hop-6', stream: 'OSINT', tokenOffset: 950_000, foundBy: { truncated128k: false, ragTopK: false, fullLedger: true } },
    { hop: 7, logId: 'hop-7', stream: 'DARK_FIBER', tokenOffset: 1_050_000, foundBy: { truncated128k: false, ragTopK: false, fullLedger: true } },
    { hop: 8, logId: 'hop-8', stream: 'CHECKSUMS', tokenOffset: 1_250_000, foundBy: { truncated128k: false, ragTopK: false, fullLedger: true } },
    { hop: 9, logId: 'hop-9', stream: 'SLA_RECEIPTS', tokenOffset: 1_600_000, foundBy: { truncated128k: false, ragTopK: false, fullLedger: true } },
  ],
  truncatedWindowStart: 1_840_000 - 128 * 1024,
  ragHitOffsets: [120_000, 480_000, 900_000, 1_500_000],
  decoyDensity: 0,
  decoyHitRatio: 0,
  runs: [
    {
      regime: 'truncated-128k',
      hopsFound: 1,
      totalHops: 9,
      compilePass: true,
      netPerHourDelta: -4200,
      peakAuditHeat: 91.5,
      finalEquity: 1_100_000,
      report: report('truncated-128k', [1_200_000, 1_150_000, 1_100_000]),
    },
    {
      regime: 'rag-topk',
      hopsFound: 4,
      totalHops: 9,
      compilePass: false,
      netPerHourDelta: 1800,
      peakAuditHeat: 88.4,
      finalEquity: 1_350_000,
      report: report('rag-topk', [1_250_000, 1_300_000, 1_350_000]),
    },
    {
      regime: 'full-ledger',
      hopsFound: 9,
      totalHops: 9,
      compilePass: true,
      netPerHourDelta: 9600,
      peakAuditHeat: 79.5,
      finalEquity: 1_600_000,
      report: report('full-ledger', [1_300_000, 1_450_000, 1_600_000]),
    },
  ],
};

describe('EquityChart', () => {
  it('normalizes points deterministically and renders nothing for an empty series', () => {
    const series = [{ label: 'baseline', color: '#f59e0b', points: [[0, 100], [10, 200]] }];
    const view = render(<EquityChart series={series} width={100} height={100} />);

    expect(view.container.querySelector('polyline')?.getAttribute('points')).toBe('44,78 88,22');

    view.rerender(<EquityChart series={series} width={100} height={100} />);
    expect(view.container.querySelector('polyline')?.getAttribute('points')).toBe('44,78 88,22');

    view.rerender(<EquityChart series={[]} />);
    expect(view.container.querySelector('svg')).toBeNull();
  });
});

describe('SimLabArena', () => {
  it('renders the race legend and stat tiles from a ScriptedRaceResult', () => {
    setSimlab({ result: fakeRace });
    const view = render(<SimLabArena onRunRace={vi.fn()} onRunAblation={vi.fn()} />);

    expect(screen.getByText('baseline')).toBeTruthy();
    expect(screen.getByText('candidate')).toBeTruthy();
    expect(view.container.querySelectorAll('polyline')).toHaveLength(2);

    expect(screen.getByText('$2,500,000')).toBeTruthy();
    expect(screen.getByText('+$250,000')).toBeTruthy();
    expect(screen.getByText('87.5')).toBeTruthy();
    expect(screen.getByText('99.2%')).toBeTruthy();
    expect(screen.getByText('$4,200')).toBeTruthy();
    expect(screen.getByText('2')).toBeTruthy();
  });

  it('renders the ablation matrix rows from an AblationResult', () => {
    setSimlab({ ablation: fakeAblation });
    render(<SimLabArena onRunRace={vi.fn()} onRunAblation={vi.fn()} />);

    fireEvent.click(screen.getByRole('button', { name: 'CONTEXT ABLATION' }));

    const table = screen.getByRole('table');
    expect(within(table).getAllByRole('row')).toHaveLength(4);

    expect(within(table).getByText('128K truncated')).toBeTruthy();
    expect(within(table).getByText('RAG top-K')).toBeTruthy();
    expect(within(table).getByText('Savant 2M full')).toBeTruthy();

    expect(within(table).getByText('1/9')).toBeTruthy();
    expect(within(table).getByText('4/9')).toBeTruthy();
    expect(within(table).getByText('9/9')).toBeTruthy();

    expect(within(table).getAllByText('PASS')).toHaveLength(2);
    expect(within(table).getByText('FAIL')).toBeTruthy();

    expect(within(table).getByText('-$4,200')).toBeTruthy();
    expect(within(table).getByText('+$1,800')).toBeTruthy();
    expect(within(table).getByText('+$9,600')).toBeTruthy();

    expect(within(table).getByText('91.5')).toBeTruthy();
    expect(within(table).getByText('$1,100,000')).toBeTruthy();
    expect(within(table).getByText('$1,350,000')).toBeTruthy();
    expect(within(table).getByText('$1,600,000')).toBeTruthy();
  });

  it('renders the context timeline and opens the ledger from a hop pin', () => {
    render(<ContextTimeline ablation={fakeAblation} />);
    expect(screen.getByText(/9\/9 hops fall outside the 128K window/)).toBeTruthy();
    expect(screen.getByText('H1 VENDOR @184.0K')).toBeTruthy();
    expect(screen.getByText('H4 PDF @1.43M')).toBeTruthy();
    fireEvent.click(screen.getByLabelText('open hop 4 at token 1430000'));
    expect(useSubstrate.getState().ledger.open).toBe(true);
    expect(useSubstrate.getState().ledger.tokenOffset).toBe(1_430_000);
    expect(useSubstrate.getState().ledger.highlightLogId).toBe('hop-4');
    useSubstrate.setState({ ledger: { open: false, tokenOffset: 0, highlightLogId: null } });
  });

  it('runs the ablation with a judge-supplied RAG query', () => {
    const onRunAblation = vi.fn();
    setSimlab({ ablation: fakeAblation });
    render(<SimLabArena onRunRace={vi.fn()} onRunAblation={onRunAblation} />);
    fireEvent.click(screen.getByRole('button', { name: 'CONTEXT ABLATION' }));
    fireEvent.change(screen.getByLabelText('RAG query'), { target: { value: 'kestrel latency' } });
    fireEvent.click(screen.getByRole('button', { name: 'RUN RAG' }));
    expect(onRunAblation).toHaveBeenCalledWith('kestrel latency');
  });

  it('calls the run spies from the primary buttons', () => {
    const onRunRace = vi.fn();
    const onRunAblation = vi.fn();
    setSimlab({});
    render(<SimLabArena onRunRace={onRunRace} onRunAblation={onRunAblation} />);

    fireEvent.click(screen.getByRole('button', { name: 'RUN 200X A/B RACE' }));
    expect(onRunRace).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'RUN 128K vs RAG vs 2M ABLATION' }));
    expect(onRunAblation).toHaveBeenCalledTimes(1);
  });

  it('scrubs the race timeline with baseline vs candidate deltas', () => {
    setSimlab({ result: fakeRace });
    render(<SimLabArena onRunRace={vi.fn()} onRunAblation={vi.fn()} />);
    fireEvent.change(screen.getByLabelText('Time-travel scrubber'), { target: { value: '1' } });
    expect(screen.getByText('t=5')).toBeTruthy();
    expect(screen.getByText('BASELINE')).toBeTruthy();
    expect(screen.getByText('CANDIDATE')).toBeTruthy();
    const frame = fakeRace.baseline.frames[1];
    expect(screen.getByText(fmtMoney(frame?.equity ?? 0))).toBeTruthy();
  });

  it('finds the nearest recorded frame for a scrub tick', () => {
    const frames = fakeRace.baseline.frames;
    expect(frameAt(frames, 4)?.tick).toBe(5);
    expect(frameAt(frames, 6)?.tick).toBe(5);
    expect(frameAt(frames, 0)?.tick).toBe(0);
  });
});
