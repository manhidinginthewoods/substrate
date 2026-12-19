/**
 * Detective Mode - human vs Savant.
 *
 * "SOLVE IT YOURSELF" locks the Chief Architect and starts a stopwatch. The
 * run ends when the player wins in Sim-Lab or calls Savant, producing a
 * debrief card that can be exported as the 1200x675 PNG dossier.
 */

import { useEffect, useState } from 'react';
import { useSubstrate } from './store';
import { downloadDossierPng } from './DossierExporter';
import { fmtSignedMoney } from './format';

/** Reference Savant turn: ~33s of prefill/reading and $0.022 at 1.84M tokens. */
export const SAVANT_REFERENCE = { seconds: 33, costUsd: 0.022 };

export function DetectiveControls() {
  const detective = useSubstrate((s) => s.detective);
  const startDetective = useSubstrate((s) => s.startDetective);
  const finishDetective = useSubstrate((s) => s.finishDetective);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!detective.active) return;
    const id = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(id);
  }, [detective.active]);

  if (!detective.active) {
    return (
      <button
        type="button"
        className="btn px-2 py-0.5 text-[9px]"
        onClick={() => startDetective()}
        title="Lock the Architect and solve it yourself"
      >
        SOLVE IT YOURSELF
      </button>
    );
  }

  const elapsed = detective.startedAt === null ? 0 : Math.max(0, (now - detective.startedAt) / 1000);
  return (
    <div className="flex items-center gap-1">
      <span className="text-[9px] tracking-wide text-amber">DETECTIVE {elapsed.toFixed(1)}s</span>
      <button
        type="button"
        className="btn px-2 py-0.5 text-[9px]"
        onClick={() =>
          finishDetective('savant', useSubstrate.getState().simlab.result?.equityGain ?? 0)
        }
      >
        CALL SAVANT
      </button>
    </div>
  );
}

export function DetectiveScoreboard() {
  const detective = useSubstrate((s) => s.detective);
  const dismiss = useSubstrate((s) => s.dismissDetective);
  const savantGain = useSubstrate(
    (s) => s.simlab.ablation?.runs.find((run) => run.regime === 'full-ledger')?.report.pnlDelta ?? 0,
  );
  const [exported, setExported] = useState<string | null>(null);

  if (detective.active || detective.outcome === null) return null;
  const seconds = (detective.elapsedMs ?? 0) / 1000;
  const faster = seconds < SAVANT_REFERENCE.seconds;
  const rows: Array<[string, string, string]> = [
    ['TIME', `${seconds.toFixed(1)}s`, `${SAVANT_REFERENCE.seconds}s`],
    ['EQUITY GAIN', fmtSignedMoney(detective.equityGain), fmtSignedMoney(savantGain)],
    ['TURN COST', '$0.000', `$${SAVANT_REFERENCE.costUsd.toFixed(3)}`],
    ['RESULT', detective.outcome === 'solved' ? 'SOLVED' : 'SAVANT CALLED', 'SOLVED'],
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-6">
      <div role="dialog" aria-modal="true" aria-label="Detective debrief" className="panel w-full max-w-xl">
        <div className="panel-header">
          <span>DETECTIVE DEBRIEF</span>
          <span className={`text-[9px] ${faster ? 'text-emerald' : 'text-amber'}`}>
            {faster ? 'FASTER THAN SAVANT' : 'SAVANT WON THE CLOCK'}
          </span>
        </div>
        <div className="space-y-3 p-4">
          <table className="w-full text-left text-[11px]">
            <thead>
              <tr className="border-b border-hairline">
                <th className="hud-label py-1 font-normal">METRIC</th>
                <th className="hud-label py-1 font-normal text-amber">YOU</th>
                <th className="hud-label py-1 font-normal text-phosphor">SAVANT</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(([label, you, savant]) => (
                <tr key={label} className="border-b border-hairline/60 last:border-0">
                  <td className="py-1 text-slate-500">{label}</td>
                  <td className="py-1 text-amber">{you}</td>
                  <td className="py-1 text-phosphor">{savant}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                const ok = downloadDossierPng();
                setExported(ok ? 'dossier exported' : 'PNG export unavailable in this environment');
              }}
            >
              EXPORT DOSSIER PNG
            </button>
            <button type="button" className="btn" onClick={dismiss}>
              CLOSE
            </button>
            {exported ? <span className="text-[10px] text-slate-400">{exported}</span> : null}
          </div>
        </div>
      </div>
    </div>
  );
}
