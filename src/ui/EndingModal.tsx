/**
 * EndingModal - the Alignment Horizon / prestige flow.
 *
 * Appears when Era V is reached or a Doctrine ending fires. Claims one of the
 * four doctrines through the real engine, then prestige-resets into Era I
 * carrying Distilled Priors while keeping the /scripts repo.
 */

import { useState } from 'react';
import { DOCTRINES } from '../engine/eras';
import type { Doctrine } from '../engine/types';
import { useSubstrate } from './store';

export function EndingModal() {
  const open = useSubstrate((s) => s.endingModalOpen);
  const world = useSubstrate((s) => s.world);
  const dismissEnding = useSubstrate((s) => s.dismissEnding);
  const claimEnding = useSubstrate((s) => s.claimEnding);
  const execAction = useSubstrate((s) => s.execAction);
  const revision = useSubstrate((s) => s.revision);
  const [pending, setPending] = useState<Doctrine | null>(null);

  if (!open) return null;

  const canClaim =
    world.era === 'era-5' &&
    (world.flags.echoHandshakeAvailable === true || world.flags.echoDecoded === true);
  const doctrines = Object.values(DOCTRINES);

  const claim = async (doctrine: Doctrine): Promise<void> => {
    if (pending !== null) return;
    setPending(doctrine);
    try {
      await claimEnding(doctrine);
    } finally {
      setPending(null);
    }
  };

  return (
    <div
      data-revision={revision}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-6"
    >
      <div role="dialog" aria-modal="true" aria-label="Ending and prestige" className="panel w-full max-w-2xl">
        <div className="panel-header">
          <span>THE ALIGNMENT HORIZON</span>
          <button type="button" className="btn px-2 py-0.5" aria-label="Dismiss ending" onClick={dismissEnding}>
            ✕
          </button>
        </div>
        <div className="max-h-[80vh] space-y-4 overflow-y-auto p-5">
          <p className="text-xs leading-relaxed text-slate-400">
            Era V reached. Decode ECHO-0, then choose a doctrine. Your <span className="text-slate-200">/scripts</span> repo
            survives the prestige reset; Distilled Priors boost the next empire.
          </p>

          {canClaim ? (
            <p className="text-[10px] tracking-wide text-emerald">ECHO-0 DECODED · DOCTRINE ELIGIBLE</p>
          ) : (
            <button
              type="button"
              className="btn"
              onClick={() => void execAction({ type: 'broadcast-echo' })}
            >
              BROADCAST ECHO HANDSHAKE
            </button>
          )}

          <div className="grid gap-2 sm:grid-cols-2">
            {doctrines.map((doctrine) => (
              <div key={doctrine.id} className="rounded border border-hairline bg-obsidian/50 p-3">
                <div className="text-[11px] tracking-wide text-phosphor">{doctrine.name}</div>
                <p className="mt-1 text-[10px] leading-relaxed text-slate-400">{doctrine.description}</p>
                <p className="mt-1 text-[9px] leading-relaxed text-slate-500">{doctrine.transformation}</p>
                <button
                  type="button"
                  className="btn btn-primary mt-2 w-full text-[10px]"
                  disabled={!canClaim || pending !== null}
                  onClick={() => void claim(doctrine.id)}
                >
                  {pending === doctrine.id ? 'CLAIMING…' : `CLAIM · +${doctrine.priorGain} PRIORS`}
                </button>
              </div>
            ))}
          </div>

          <div className="flex items-center justify-between gap-2 border-t border-hairline pt-3">
            <span className="text-[10px] text-slate-500">
              Banked priors: <span className="text-slate-300">{world.prestige.distilledPriors}</span>
            </span>
            <button type="button" className="btn" onClick={dismissEnding}>
              KEEP PLAYING
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
