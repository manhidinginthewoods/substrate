/**
 * BootOverlay - the thirty-second Time-to-Awe launcher.
 *
 * Two doors into the same deterministic engine:
 *  - crisis: the live 1.84M-token ledger, no retrieval, no API key.
 *  - scratch: Era I (2027), one home rig, two agents, a clean lineage.
 *
 * The counter eases up to the real crisis ledger size
 * (world.ledger.targetTokens === 1_842_610) over ~2.4s of theatre.
 */

import { useEffect, useState } from 'react';
import { fmtTokens } from './format';
import { useSubstrate } from './store';
import { CampaignBar } from './CampaignBar';
import type { BootPreset } from './store';

const TOKEN_START = 1_200_000;
const TOKEN_TARGET = 1_842_610;
const COUNT_MS = 2400;
const FRAME_MS = 40;

function easeOutCubic(progress: number): number {
  return 1 - (1 - progress) ** 3;
}

export function BootOverlay() {
  const booted = useSubstrate((state) => state.booted);
  const boot = useSubstrate((state) => state.boot);
  const savedEmpire = useSubstrate((state) => state.savedEmpire);
  const refreshSavedEmpire = useSubstrate((state) => state.refreshSavedEmpire);
  const resumeSaved = useSubstrate((state) => state.resumeSaved);
  const startTour = useSubstrate((state) => state.startTour);
  const [tokens, setTokens] = useState(TOKEN_START);
  const [pending, setPending] = useState<BootPreset | null>(null);
  const [demoPending, setDemoPending] = useState(false);
  const [resuming, setResuming] = useState(false);

  useEffect(() => {
    void refreshSavedEmpire();
  }, [refreshSavedEmpire]);

  useEffect(() => {
    if (booted) return;
    const startedAt = Date.now();
    const interval = setInterval(() => {
      const progress = Math.min(1, (Date.now() - startedAt) / COUNT_MS);
      setTokens(Math.round(TOKEN_START + (TOKEN_TARGET - TOKEN_START) * easeOutCubic(progress)));
      if (progress >= 1) clearInterval(interval);
    }, FRAME_MS);
    return () => clearInterval(interval);
  }, [booted]);

  const launch = async (preset: BootPreset): Promise<void> => {
    if (pending !== null) return;
    setPending(preset);
    try {
      await boot(preset);
    } finally {
      setPending(null);
    }
  };

  const resume = async (): Promise<void> => {
    if (pending !== null || resuming) return;
    setResuming(true);
    try {
      await resumeSaved();
    } finally {
      setResuming(false);
    }
  };

  const launchDemo = async (): Promise<void> => {
    if (pending !== null || demoPending) return;
    setDemoPending(true);
    try {
      await boot('crisis');
      startTour();
    } finally {
      setDemoPending(false);
    }
  };

  if (booted) return null;

  return (
    <div className="scanlines fixed inset-0 z-50 overflow-y-auto bg-obsidian text-slate-200">
      <div className="mx-auto flex min-h-full w-full max-w-3xl flex-col justify-center gap-10 px-6 py-14">
        <header className="space-y-4 text-center">
          <div className="hud-label text-phosphor/80">SUBSTRATE // SAVANT BOOT SEQUENCE</div>
          <h1 className="glow-cyan font-display text-5xl font-bold tracking-[0.32em] text-phosphor sm:text-7xl">
            SUBSTRATE
          </h1>
          <p className="mx-auto max-w-xl text-sm leading-relaxed text-slate-400">
            A machine empire in a single context window. No retrieval, no chunking - the whole
            ledger stays in the prompt.
          </p>
        </header>

        <section className="panel mx-auto w-full max-w-xl px-8 py-8 text-center">
          <div className="hud-label">TOKENS PRE-LOADED · ZERO RAG</div>
          <div className="hud-value glow-cyan mt-3 text-4xl tabular-nums text-phosphor sm:text-5xl">
            {fmtTokens(tokens)}
          </div>
          <div className="mt-1 text-[10px] tracking-[0.18em] text-slate-500">
            ONE LEDGER · PREFIX-CACHED · DETERMINISTIC REPLAY
          </div>

          <div className="mt-7 space-y-3">
            <button
              type="button"
              className="btn btn-primary w-full border-phosphor px-4 py-3.5 text-[12px] font-semibold tracking-[0.1em] shadow-[0_0_28px_rgba(34,211,238,0.25)]"
              disabled={pending !== null || demoPending}
              onClick={() => void launchDemo()}
            >
              {demoPending ? 'LAUNCHING 60s DEMO…' : 'RUN 60s DEMO · THE JUDGE TOUR'}
            </button>
            <p className="animate-pulse text-center text-[10px] tracking-[0.3em] text-phosphor">
              UNLEASH SAVANT ARCHITECT
            </p>
            {savedEmpire ? (
              <button
                type="button"
                className="btn w-full border-emerald/50 px-4 py-2.5 text-[11px] tracking-[0.08em] text-emerald"
                disabled={pending !== null || demoPending || resuming}
                onClick={() => void resume()}
              >
                {resuming
                  ? 'RESTORING EMPIRE…'
                  : `RESUME EMPIRE · TICK ${savedEmpire.tick.toLocaleString('en-US')} · ${savedEmpire.era.toUpperCase()} · $${savedEmpire.capital.toLocaleString('en-US')}`}
              </button>
            ) : null}
            <button
              type="button"
              className="btn w-full px-4 py-2.5 text-[11px] leading-snug tracking-[0.08em]"
              disabled={pending !== null || demoPending}
              onClick={() => void launch('crisis')}
            >
              {pending === 'crisis'
                ? 'BOOTING LIVE CRISIS…'
                : 'ENTER LIVE CRISIS - 1.84M TOKENS PRE-LOADED (ZERO API KEY NEEDED)'}
            </button>
            <button
              type="button"
              className="btn w-full px-4 py-2.5 text-[11px] tracking-[0.08em]"
              disabled={pending !== null || demoPending}
              onClick={() => void launch('scratch')}
            >
              {pending === 'scratch' ? 'INITIALIZING ERA I…' : 'START FROM SCRATCH - ERA I (2027)'}
            </button>
          </div>
        </section>

        <footer className="flex flex-wrap items-center justify-center gap-2">
          <CampaignBar compact />
          <span className="pill">ZERO RAG</span>
          <span className="pill">PREFIX-CACHED 4M</span>
          <span className="pill">DETERMINISTIC ENGINE</span>
        </footer>
      </div>
    </div>
  );
}
