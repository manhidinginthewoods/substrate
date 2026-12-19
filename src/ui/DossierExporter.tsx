/**
 * DossierExporter - one-click shareable post-mortem card.
 *
 * The card is a deterministic 1200x675 dark-mode PNG drawn with plain Canvas
 * 2D primitives on an offscreen canvas: no DOM screenshot, no fonts to wait
 * for, no Date/Math.random in the drawing path.
 */

import { useState } from 'react';
import type { ReactElement } from 'react';
import { useSubstrate } from './store';
import type { SubstrateStore } from './store';
import { buildUrlState, copyText } from './urlState';
import { CAMPAIGN_ACTS, campaignClearedCount, campaignEquityDelta } from '../engine/campaign';
import { fmtMoney, fmtPct, fmtSignedMoney, fmtTokens } from './format';
import type { AblationRegime, AblationRun } from '../engine/types';

export interface DossierData {
  crisis: string;
  promptTokens: number;
  cachedTokens: number;
  hopsFound: number;
  totalHops: number;
  truncatedEquity: number[];
  ragEquity: number[];
  savantEquity: number[];
  simlabGain: number;
  turnCostUsd: number;
  ledgerTokens: number;
  truncatedWindowStart: number;
  ragHitOffsets: number[];
  hopPins: Array<{ hop: number; tokenOffset: number; foundByRag: boolean }>;
  detectiveSeconds?: number;
  detectiveOutcome?: 'solved' | 'savant';
  detectiveGain?: number;
  campaignCleared?: number;
  campaignTotal?: number;
  campaignEquity?: number;
}

const ACCENT = {
  cyan: '#22d3ee',
  amber: '#f59e0b',
  crimson: '#ef4444',
  emerald: '#10b981',
} as const;

const INK = {
  obsidian: '#06080b',
  hairline: '#1f2937',
  text: '#e2e8f0',
  dim: '#94a3b8',
  muted: '#64748b',
} as const;

const CRISIS_TITLES: Record<string, string> = {
  'crisis-1-ghost-slippage': 'CRISIS 1 · GHOST SLIPPAGE',
  'crisis-2-phantom-megawatt': 'CRISIS 2 · PHANTOM MEGAWATT',
  'crisis-3-honeypot-checkpoint': 'CRISIS 3 · HONEYPOT CHECKPOINT',
  'crisis-4-shadow-training': 'CRISIS 4 · SHADOW TRAINING',
  'crisis-5-echo-awakening': 'CRISIS 5 · ECHO-0 AWAKENING',
};

function crisisTitle(state: SubstrateStore): string {
  if (state.preset === 'scratch') return 'ERA I · SCRATCH RIG';
  return CRISIS_TITLES[state.activeCrisis] ?? state.activeCrisis.toUpperCase();
}

function runFor(ablation: SubstrateStore['simlab']['ablation'], regime: AblationRegime): AblationRun | undefined {
  return ablation?.runs.find((run) => run.regime === regime);
}

function equityCurve(run: AblationRun | undefined): number[] {
  return run?.report.samples.map((sample) => sample.equity) ?? [];
}

function dossierDataFromState(state: SubstrateStore): DossierData {
  const telemetry = state.contextTelemetry;
  const ablation = state.simlab.ablation;
  const full = runFor(ablation, 'full-ledger');
  const truncated = runFor(ablation, 'truncated-128k');
  const rag = runFor(ablation, 'rag-topk');
  const resultGain = state.simlab.result?.equityGain;
  const ablationGain = full && truncated ? full.finalEquity - truncated.finalEquity : undefined;

  return {
    crisis: crisisTitle(state),
    promptTokens: telemetry?.promptTokens ?? state.world.ledger.targetTokens,
    cachedTokens: telemetry?.cachedTokens ?? 0,
    hopsFound: full?.hopsFound ?? 0,
    totalHops: full?.totalHops ?? 0,
    truncatedEquity: equityCurve(truncated),
    ragEquity: equityCurve(rag),
    savantEquity: equityCurve(full),
    simlabGain: resultGain ?? ablationGain ?? 0,
    turnCostUsd: telemetry?.costUsd ?? 0,
    ledgerTokens: ablation?.ledgerTokens ?? state.world.ledger.targetTokens,
    truncatedWindowStart:
      ablation?.truncatedWindowStart ?? Math.max(0, state.world.ledger.targetTokens - 128 * 1024),
    ragHitOffsets: ablation?.ragHitOffsets ?? [],
    hopPins:
      ablation?.hops.map((hop) => ({
        hop: hop.hop,
        tokenOffset: hop.tokenOffset,
        foundByRag: hop.foundBy.ragTopK,
      })) ?? [],
    ...(state.detective.outcome !== null
      ? {
          detectiveSeconds: (state.detective.elapsedMs ?? 0) / 1000,
          detectiveOutcome: state.detective.outcome,
          detectiveGain: state.detective.equityGain,
        }
      : {}),
    campaignCleared: campaignClearedCount(state.campaign),
    campaignTotal: CAMPAIGN_ACTS.length,
    campaignEquity: campaignEquityDelta(state.campaign),
  };
}

export function dossierDataFromStore(): DossierData {
  return dossierDataFromState(useSubstrate.getState());
}

export function dossierLines(data: DossierData): Array<{ label: string; value: string; accent?: string }> {
  const cacheRatio = data.promptTokens > 0 ? data.cachedTokens / data.promptTokens : null;
  return [
    { label: 'TOKENS INGESTED', value: fmtTokens(data.promptTokens), accent: ACCENT.cyan },
    {
      label: 'PREFIX CACHE HIT',
      value: cacheRatio === null ? '-' : fmtPct(cacheRatio, 0),
      accent: ACCENT.emerald,
    },
    { label: 'BURIED HOPS', value: `${data.hopsFound}/${data.totalHops}`, accent: ACCENT.amber },
    { label: 'SIM-LAB P&L GAIN', value: fmtSignedMoney(data.simlabGain), accent: ACCENT.emerald },
    { label: 'TURN COST', value: fmtMoney(data.turnCostUsd, 2), accent: ACCENT.crimson },
    { label: 'CRISIS', value: data.crisis, accent: ACCENT.cyan },
    ...(data.campaignCleared !== undefined && data.campaignTotal !== undefined
      ? [
          {
            label: 'CAMPAIGN',
            value: `${data.campaignCleared}/${data.campaignTotal} ACTS · ${fmtSignedMoney(data.campaignEquity ?? 0)}`,
            accent: ACCENT.emerald,
          },
        ]
      : []),
  ];
}

const GRID_SIZE = 44;
const MONO_FONT = '"JetBrains Mono", "IBM Plex Mono", ui-monospace, SFMono-Regular, Menlo, monospace';

function setFont(ctx: CanvasRenderingContext2D, size: number, weight: number): void {
  ctx.font = `${weight} ${size}px ${MONO_FONT}`;
}

function drawGrid(ctx: CanvasRenderingContext2D, width: number, height: number): void {
  ctx.strokeStyle = 'rgba(31, 41, 55, 0.22)';
  ctx.lineWidth = 1;
  for (let x = 0; x <= width; x += GRID_SIZE) {
    ctx.beginPath();
    ctx.moveTo(x + 0.5, 0);
    ctx.lineTo(x + 0.5, height);
    ctx.stroke();
  }
  for (let y = 0; y <= height; y += GRID_SIZE) {
    ctx.beginPath();
    ctx.moveTo(0, y + 0.5);
    ctx.lineTo(width, y + 0.5);
    ctx.stroke();
  }
}

function drawEquityBox(ctx: CanvasRenderingContext2D, data: DossierData, width: number): void {
  const boxX = Math.min(520, width - 680);
  const boxY = 200;
  const boxW = width - boxX - 56;
  const boxH = 330;

  ctx.strokeStyle = INK.hairline;
  ctx.lineWidth = 1;
  ctx.strokeRect(boxX + 0.5, boxY + 0.5, boxW, boxH);

  setFont(ctx, 10, 600);
  ctx.fillStyle = INK.muted;
  ctx.textAlign = 'left';
  ctx.fillText('CONTEXT REGIMES · NORMALIZED EQUITY', boxX + 20, boxY + 26);

  const plotLeft = boxX + 20;
  const plotTop = boxY + 48;
  const plotWidth = boxW - 40;
  const plotHeight = boxH - 118;
  const plotRight = plotLeft + plotWidth;
  const plotBottom = plotTop + plotHeight;

  ctx.strokeStyle = 'rgba(31, 41, 55, 0.8)';
  ctx.lineWidth = 1;
  for (const fraction of [0, 0.5, 1]) {
    const y = plotTop + fraction * plotHeight;
    ctx.beginPath();
    ctx.moveTo(plotLeft, y + 0.5);
    ctx.lineTo(plotRight, y + 0.5);
    ctx.stroke();
  }

  const all = [...data.truncatedEquity, ...data.ragEquity, ...data.savantEquity];
  const min = all.length > 0 ? Math.min(...all) : 0;
  const max = all.length > 0 ? Math.max(...all) : 1;
  const span = max - min || 1;
  const toY = (value: number): number => plotTop + (1 - (value - min) / span) * plotHeight;

  const drawCurve = (values: number[], color: string): void => {
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    if (values.length === 0) {
      ctx.moveTo(plotLeft, plotBottom - 1);
      ctx.lineTo(plotRight, plotBottom - 1);
    } else {
      const points = values.length === 1 ? [values[0], values[0]] : values;
      points.forEach((value, index) => {
        const x = plotLeft + (index / (points.length - 1)) * plotWidth;
        const y = toY(value);
        if (index === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
    }
    ctx.stroke();
  };

  drawCurve(data.truncatedEquity, ACCENT.crimson);
  drawCurve(data.ragEquity, ACCENT.amber);
  drawCurve(data.savantEquity, ACCENT.cyan);

  const legend = [
    { label: '128K truncated', color: ACCENT.crimson },
    { label: 'RAG top-K', color: ACCENT.amber },
    { label: 'Savant 2M', color: ACCENT.cyan },
  ];
  legend.forEach((entry, index) => {
    const x = plotLeft + index * 196;
    const y = boxY + boxH - 26;
    ctx.strokeStyle = entry.color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + 20, y);
    ctx.stroke();
    setFont(ctx, 11, 500);
    ctx.fillStyle = INK.dim;
    ctx.fillText(entry.label, x + 28, y + 4);
  });
}

function drawContextTimeline(ctx: CanvasRenderingContext2D, data: DossierData, width: number): void {
  const x = 56;
  const w = width - 112;
  const y = 570;
  const total = Math.max(1, data.ledgerTokens);
  const toX = (offset: number): number => x + (offset / total) * w;

  setFont(ctx, 9, 600);
  ctx.fillStyle = INK.muted;
  ctx.textAlign = 'left';
  ctx.fillText('CONTEXT COVERAGE · 128K vs RAG vs SAVANT 2M', x, y - 10);

  // Savant 2M reads the whole ledger.
  ctx.fillStyle = ACCENT.cyan;
  ctx.fillRect(x, y, w, 8);

  // 128K truncation tail.
  const tailX = toX(data.truncatedWindowStart);
  ctx.fillStyle = 'rgba(239, 68, 68, 0.45)';
  ctx.fillRect(tailX, y - 2, x + w - tailX, 12);

  // RAG keyword hits.
  ctx.fillStyle = ACCENT.amber;
  for (const offset of data.ragHitOffsets) {
    ctx.fillRect(toX(offset), y + 8, 1, 5);
  }

  // Buried hop pins.
  for (const pin of data.hopPins) {
    const px = toX(pin.tokenOffset);
    ctx.fillStyle = pin.foundByRag ? ACCENT.amber : ACCENT.cyan;
    ctx.fillRect(px - 3, y + 17, 6, 6);
    setFont(ctx, 8, 500);
    ctx.fillStyle = INK.dim;
    ctx.textAlign = 'center';
    ctx.fillText(`H${pin.hop}`, px, y + 33);
  }
  ctx.textAlign = 'left';
}

export function renderDossier(  ctx: CanvasRenderingContext2D,
  data: DossierData,
  width = 1200,
  height = 675,
): void {
  ctx.fillStyle = INK.obsidian;
  ctx.fillRect(0, 0, width, height);
  drawGrid(ctx, width, height);

  ctx.strokeStyle = INK.hairline;
  ctx.lineWidth = 1;
  ctx.strokeRect(24.5, 24.5, width - 49, height - 49);

  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  setFont(ctx, 30, 700);
  ctx.fillStyle = ACCENT.cyan;
  ctx.fillText('SUBSTRATE', 56, 92);

  setFont(ctx, 12, 500);
  ctx.fillStyle = INK.dim;
  ctx.textAlign = 'right';
  ctx.fillText('MISSION DOSSIER', width - 56, 90);
  if (data.detectiveOutcome) {
    setFont(ctx, 10, 600);
    ctx.fillStyle = ACCENT.amber;
    ctx.fillText(
      `DETECTIVE ${(data.detectiveSeconds ?? 0).toFixed(1)}s · ${data.detectiveOutcome.toUpperCase()} · ${fmtSignedMoney(data.detectiveGain ?? 0)}`,
      width - 56,
      108,
    );
  }
  ctx.textAlign = 'left';

  ctx.strokeStyle = INK.hairline;
  ctx.beginPath();
  ctx.moveTo(56, 116.5);
  ctx.lineTo(width - 56, 116.5);
  ctx.stroke();

  setFont(ctx, 40, 700);
  ctx.fillStyle = INK.text;
  ctx.fillText(data.crisis, 56, 174);

  const dossierRows = dossierLines(data);
  const rowSpacing = dossierRows.length > 6 ? 48 : 58;
  dossierRows.forEach((line, index) => {
    const y = 216 + index * rowSpacing;
    const accent = line.accent ?? ACCENT.cyan;
    ctx.fillStyle = accent;
    ctx.fillRect(56, y - 12, 3, 30);

    setFont(ctx, 10, 500);
    ctx.fillStyle = INK.muted;
    ctx.fillText(line.label, 72, y);

    setFont(ctx, 20, 700);
    ctx.fillStyle = accent;
    ctx.fillText(line.value, 72, y + 24);
  });

  drawEquityBox(ctx, data, width);
  drawContextTimeline(ctx, data, width);

  setFont(ctx, 13, 500);
  ctx.fillStyle = INK.muted;
  ctx.textAlign = 'left';
  ctx.fillText('#BuiltWithSavant · subq-savant-1.4 · zero RAG', 56, height - 36);
}

/** Render and download the dossier PNG. Returns false when canvas is unavailable. */
export function downloadDossierPng(): boolean {
  const canvas = document.createElement('canvas');
  canvas.width = 1200;
  canvas.height = 675;
  const ctx = canvas.getContext('2d');
  if (!ctx) return false;
  renderDossier(ctx, dossierDataFromStore(), canvas.width, canvas.height);
  const anchor = document.createElement('a');
  anchor.href = canvas.toDataURL('image/png');
  anchor.download = 'substrate-dossier.png';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  return true;
}

export function DossierExporter(): ReactElement {
  const state = useSubstrate((store) => store);
  const data = dossierDataFromState(state);
  const lines = dossierLines(data);
  const [pngUnavailable, setPngUnavailable] = useState(false);
  const [copied, setCopied] = useState(false);

  const copyShareLink = async (): Promise<void> => {
    const current = useSubstrate.getState();
    const url = buildUrlState({
      seed: current.rootSeed,
      activeCrisis: current.activeCrisis,
      forgeVectors: current.forgeVectors,
      ledgerTokens: current.world.ledger.targetTokens,
    });
    const ok = await copyText(url);
    setCopied(ok);
    if (ok) setTimeout(() => setCopied(false), 1600);
  };

  const downloadPng = (): void => {
    if (!downloadDossierPng()) setPngUnavailable(true);
  };

  const shareOnX = (): void => {
    const text = `${data.crisis} · ${lines.map((line) => `${line.label}: ${line.value}`).join(' · ')}`;
    window.open(
      `https://x.com/intent/post?text=${encodeURIComponent(`${text} #BuiltWithSavant`)}`,
      '_blank',
      'noopener,noreferrer',
    );
  };

  return (
    <section className="panel flex flex-col">
      <header className="panel-header">
        <span>MISSION DOSSIER</span>
        <span className="hud-label">1200 × 675 · PNG</span>
      </header>
      <div className="flex flex-col gap-3 p-3">
        <div className="border border-hairline bg-obsidian/60 p-3">
          <div className="mb-2 hud-label">POST-MORTEM CARD PREVIEW</div>
          <ul>
            {lines.map((line) => (
              <li
                key={line.label}
                className="flex items-center justify-between gap-3 border-b border-hairline/60 py-1.5 last:border-0"
              >
                <span className="hud-label">{line.label}</span>
                <span
                  className="hud-value text-right"
                  style={line.accent ? { color: line.accent } : undefined}
                >
                  {line.value}
                </span>
              </li>
            ))}
          </ul>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className="btn btn-primary" onClick={downloadPng} disabled={pngUnavailable}>
            DOWNLOAD PNG
          </button>
          <button type="button" className="btn" onClick={shareOnX}>
            SHARE ON X
          </button>
          <button type="button" className="btn" onClick={() => void copyShareLink()}>
            {copied ? 'COPIED' : 'COPY LINK'}
          </button>
        </div>
        {pngUnavailable ? (
          <p className="text-[10px] tracking-[0.08em] text-amber">
            PNG export unavailable in this environment
          </p>
        ) : null}
      </div>
    </section>
  );
}
