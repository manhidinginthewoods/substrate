// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import {
  DossierExporter,
  dossierDataFromStore,
  dossierLines,
  renderDossier,
} from '../../src/ui/DossierExporter';
import type { DossierData } from '../../src/ui/DossierExporter';
import { useSubstrate } from '../../src/ui/store';
import type { SimlabUiState } from '../../src/ui/store';
import type { AblationResult } from '../../src/engine/ablation';
import type { ScriptedRaceResult, ScriptedRunResult } from '../../src/runtime/simlabRunner';
import type { SimReport, SimSample } from '../../src/engine/types';

const pristineSimlab: SimlabUiState = useSubstrate.getState().simlab;
const pristineTelemetry = useSubstrate.getState().contextTelemetry;
const pristinePreset = useSubstrate.getState().preset;

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  useSubstrate.setState({
    simlab: pristineSimlab,
    contextTelemetry: pristineTelemetry,
    preset: pristinePreset,
  });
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
  candidate: runResult('candidate', [2_050_000, 2_500_000]),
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
    { hop: 4, logId: 'hop-4', stream: 'PDF_DOSSIER', tokenOffset: 1_430_000, foundBy: { truncated128k: false, ragTopK: false, fullLedger: true } },
  ],
  truncatedWindowStart: 1_840_000 - 128 * 1024,
  ragHitOffsets: [120_000, 480_000, 900_000],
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

const dossier: DossierData = {
  crisis: 'CRISIS 1 · GHOST SLIPPAGE',
  promptTokens: 1_842_610,
  cachedTokens: 921_305,
  hopsFound: 9,
  totalHops: 9,
  truncatedEquity: [1_200_000, 1_150_000, 1_100_000],
  ragEquity: [1_250_000, 1_300_000, 1_350_000],
  savantEquity: [1_300_000, 1_450_000, 1_600_000],
  simlabGain: 1234,
  turnCostUsd: 0.42,
  ledgerTokens: 1_840_000,
  truncatedWindowStart: 1_840_000 - 128 * 1024,
  ragHitOffsets: [120_000, 480_000, 900_000],
  hopPins: [
    { hop: 1, tokenOffset: 184_000, foundByRag: false },
    { hop: 4, tokenOffset: 1_430_000, foundByRag: false },
  ],
};

interface TextCall {
  text: string;
  x: number;
  y: number;
  color: string;
}

interface StrokeCall {
  points: Array<[number, number]>;
  color: string;
}

interface RectCall {
  x: number;
  y: number;
  width: number;
  height: number;
  color: string;
}

/** Minimal Canvas 2D recorder - only the primitives renderDossier uses. */
class RecordingContext {
  fillStyle: string | CanvasGradient | CanvasPattern = '#000000';
  strokeStyle: string | CanvasGradient | CanvasPattern = '#000000';
  lineWidth = 1;
  font = '';
  textAlign: CanvasTextAlign = 'start';
  textBaseline: CanvasTextBaseline = 'alphabetic';
  readonly texts: TextCall[] = [];
  readonly strokes: StrokeCall[] = [];
  readonly rects: RectCall[] = [];
  private path: Array<[number, number]> = [];

  fillRect(_x: number, _y: number, _width: number, _height: number): void {
    // Background fill - nothing to record.
  }

  strokeRect(x: number, y: number, width: number, height: number): void {
    this.rects.push({ x, y, width, height, color: String(this.strokeStyle) });
  }

  beginPath(): void {
    this.path = [];
  }

  moveTo(x: number, y: number): void {
    this.path.push([x, y]);
  }

  lineTo(x: number, y: number): void {
    this.path.push([x, y]);
  }

  stroke(): void {
    this.strokes.push({ points: [...this.path], color: String(this.strokeStyle) });
  }

  fillText(text: string, x: number, y: number): void {
    this.texts.push({ text, x, y, color: String(this.fillStyle) });
  }
}

describe('dossierLines', () => {
  it('formats tokens, cache ratio, hops, gain and turn cost', () => {
    const lines = dossierLines(dossier);
    expect(lines).toHaveLength(6);
    const byLabel = new Map(lines.map((line) => [line.label, line.value]));

    expect(byLabel.get('TOKENS INGESTED')).toBe('1,842,610');
    expect(byLabel.get('PREFIX CACHE HIT')).toBe('50%');
    expect(byLabel.get('BURIED HOPS')).toBe('9/9');
    expect(byLabel.get('SIM-LAB P&L GAIN')).toBe('+$1,234');
    expect(byLabel.get('TURN COST')).toBe('$0.42');
    expect(byLabel.get('CRISIS')).toBe('CRISIS 1 · GHOST SLIPPAGE');
  });

  it('shows a dash for the cache ratio when nothing was ingested', () => {
    const byLabel = new Map(
      dossierLines({ ...dossier, promptTokens: 0, cachedTokens: 0 }).map((line) => [line.label, line.value]),
    );
    expect(byLabel.get('PREFIX CACHE HIT')).toBe('-');
  });
});

describe('dossierDataFromStore', () => {
  it('projects telemetry and the full-ledger ablation curves', () => {
    useSubstrate.setState({
      contextTelemetry: {
        promptTokens: 1_600_000,
        cachedTokens: 800_000,
        completionTokens: 42,
        costUsd: 1.25,
        ttftMs: 300,
      },
      simlab: { ...pristineSimlab, ablation: fakeAblation, result: null },
    });

    const data = dossierDataFromStore();
    expect(data.crisis).toBe('CRISIS 1 · GHOST SLIPPAGE');
    expect(data.promptTokens).toBe(1_600_000);
    expect(data.cachedTokens).toBe(800_000);
    expect(data.turnCostUsd).toBe(1.25);
    expect(data.hopsFound).toBe(9);
    expect(data.totalHops).toBe(9);
    expect(data.truncatedEquity).toEqual([1_200_000, 1_150_000, 1_100_000]);
    expect(data.ragEquity).toEqual([1_250_000, 1_300_000, 1_350_000]);
    expect(data.savantEquity).toEqual([1_300_000, 1_450_000, 1_600_000]);
    // No race result: gain falls back to full-ledger minus truncated final equity.
    expect(data.simlabGain).toBe(500_000);
  });

  it('titles the dossier from the active crisis', () => {
    useSubstrate.setState({ activeCrisis: 'crisis-2-phantom-megawatt', preset: 'crisis' });
    try {
      expect(dossierDataFromStore().crisis).toBe('CRISIS 2 · PHANTOM MEGAWATT');
    } finally {
      useSubstrate.setState({ activeCrisis: 'crisis-1-ghost-slippage' });
    }
  });

  it('prefers the scripted race equity gain when a result exists', () => {
    useSubstrate.setState({ simlab: { ...pristineSimlab, ablation: fakeAblation, result: fakeRace } });
    expect(dossierDataFromStore().simlabGain).toBe(250_000);
  });

  it('falls back to the world ledger when no telemetry or ablation exist', () => {
    useSubstrate.setState({ contextTelemetry: null, simlab: pristineSimlab });
    const data = dossierDataFromStore();
    expect(data.promptTokens).toBe(useSubstrate.getState().world.ledger.targetTokens);
    expect(data.cachedTokens).toBe(0);
    expect(data.turnCostUsd).toBe(0);
    expect(data.hopsFound).toBe(0);
    expect(data.totalHops).toBe(0);
    expect(data.truncatedEquity).toEqual([]);
    expect(data.ragEquity).toEqual([]);
    expect(data.savantEquity).toEqual([]);
    expect(data.simlabGain).toBe(0);
  });
});

describe('renderDossier', () => {
  it('draws the crisis title, the footer and three equity polylines', () => {
    const recording = new RecordingContext();
    renderDossier(recording as unknown as CanvasRenderingContext2D, dossier, 1200, 675);

    expect(recording.texts.some((call) => call.text === dossier.crisis)).toBe(true);
    expect(recording.texts.some((call) => call.text.startsWith('#BuiltWithSavant'))).toBe(true);

    const polylines = recording.strokes.filter((stroke) => stroke.points.length > 2);
    expect(polylines).toHaveLength(3);
    expect(polylines.map((stroke) => stroke.color)).toEqual(['#ef4444', '#f59e0b', '#22d3ee']);

    // Hairline frame plus the sparkline box.
    expect(recording.rects.length).toBeGreaterThanOrEqual(2);
  });

  it('draws the context timeline with hop pins', () => {
    const recording = new RecordingContext();
    renderDossier(recording as unknown as CanvasRenderingContext2D, dossier, 1200, 675);
    const texts = recording.texts.map((call) => call.text);
    expect(texts).toContain('CONTEXT COVERAGE · 128K vs RAG vs SAVANT 2M');
    expect(texts).toContain('H1');
    expect(texts).toContain('H4');
  });

  it('stamps campaign progress onto the card', () => {
    const lines = dossierLines({ ...dossier, campaignCleared: 2, campaignTotal: 5, campaignEquity: 1234 });
    const campaign = lines.find((line) => line.label === 'CAMPAIGN');
    expect(campaign?.value).toBe('2/5 ACTS · +$1,234');
    const recording = new RecordingContext();
    renderDossier(
      recording as unknown as CanvasRenderingContext2D,
      { ...dossier, campaignCleared: 2, campaignTotal: 5, campaignEquity: 1234 },
      1200,
      675,
    );
    expect(recording.texts.some((call) => call.text.startsWith('2/5 ACTS'))).toBe(true);
  });
});

describe('DossierExporter', () => {
  it('renders the preview and both action buttons', () => {
    render(<DossierExporter />);

    expect(screen.getByText('MISSION DOSSIER')).toBeTruthy();
    expect(screen.getByText('TOKENS INGESTED')).toBeTruthy();
    expect(screen.getByText('BURIED HOPS')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'DOWNLOAD PNG' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'SHARE ON X' })).toBeTruthy();
  });

  it('survives a headless canvas and reports the unavailable note', () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => null);
    render(<DossierExporter />);

    const button = screen.getByRole('button', { name: 'DOWNLOAD PNG' });
    fireEvent.click(button);

    expect(screen.getByText('PNG export unavailable in this environment')).toBeTruthy();
    expect(button.hasAttribute('disabled')).toBe(true);
  });
});
