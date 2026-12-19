/**
 * Rivals Intelligence Board.
 *
 * Live telemetry for all six actors with direct counter-actions that dispatch
 * real engine actions. ECHO-0 stays hidden until its signals appear.
 */

import { useState } from 'react';
import { useSubstrate } from './store';
import type { RivalId, RivalState, WorldState } from '../engine/types';

export interface RivalView {
  id: RivalId;
  name: string;
  hub: string;
  threat: number;
  visible: boolean;
  status: string;
  notes: string[];
  echoSignals?: number;
}

const HUBS: Record<RivalId, string> = {
  aetheris: 'us-east-va',
  kestrel: 'eu-central-fra',
  'open-weight': 'eu-north-rkv',
  'black-fiber': 'ap-south-sin',
  sga: 'sa-east-gru',
  'echo-0': 'eu-north-rkv',
};

export function echoSignalCount(world: WorldState): number {
  return [world.flags.checksumAnomaly, world.flags.rkvJitter, world.flags.phraseMatch].filter(Boolean)
    .length;
}

export function deriveRivals(world: WorldState): RivalView[] {
  const signals = echoSignalCount(world);
  const views: RivalView[] = [];
  for (const [id, rival] of Object.entries(world.rivals) as Array<[RivalId, RivalState]>) {
    const isEcho = id === 'echo-0';
    const visible = isEcho
      ? signals > 0 || (rival.echoFragments ?? 0) > 0 || world.era === 'era-4' || world.era === 'era-5'
      : true;
    if (!visible) continue;

    const threat =
      id === 'sga'
        ? world.audit.regulatoryKyc / 100
        : isEcho
          ? signals / 3
          : rival.aggression;

    const notes: string[] = [];
    if (id === 'kestrel') {
      notes.push(`cadence regularity ${((rival.intel.regularity ?? 0) * 100).toFixed(0)}%`);
      notes.push(`front-run ${(rival.intel.frontRunBps ?? 0).toFixed(1)}bps`);
    }
    if (id === 'sga') notes.push(`KYC pressure ${world.audit.regulatoryKyc.toFixed(0)}/100`);
    if (id === 'aetheris') notes.push(`corp threat ${world.audit.corporateThreat.toFixed(0)}/100`);
    if (id === 'black-fiber') {
      notes.push(`${world.exploits.filter((exploit) => exploit.status === 'open').length} open bypasses`);
    }
    if (isEcho) notes.push(`${signals}/3 signals · fragments ${rival.echoFragments ?? 0}/5`);

    views.push({
      id,
      name: rival.name,
      hub: HUBS[id],
      threat: Math.max(0, Math.min(1, threat)),
      visible,
      status: rival.lastAction,
      notes,
      ...(isEcho ? { echoSignals: signals } : {}),
    });
  }
  return views;
}

export interface RivalsPanelProps {
  open: boolean;
  onClose: () => void;
}

export function RivalsPanel({ open, onClose }: RivalsPanelProps) {
  const world = useSubstrate((s) => s.world);
  const revision = useSubstrate((s) => s.revision);
  const execAction = useSubstrate((s) => s.execAction);
  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!open) return null;
  const rivals = deriveRivals(world);
  const openExploit = world.exploits.find((exploit) => exploit.status === 'open');

  const run = async (label: string, action: () => Promise<boolean>): Promise<void> => {
    if (busy) return;
    setBusy(true);
    try {
      setStatus((await action()) ? label : `${label} failed`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
      <div role="dialog" aria-modal="true" aria-label="Rivals intelligence" className="panel flex max-h-[92vh] w-full max-w-4xl flex-col">
        <div className="panel-header">
          <span>RIVALS INTELLIGENCE BOARD</span>
          <button type="button" className="btn px-2 py-0.5" aria-label="Close rivals" onClick={onClose}>
            ✕
          </button>
        </div>

        <div data-revision={revision} className="min-h-0 flex-1 space-y-2 overflow-y-auto p-3">
          {status ? <p className="text-[10px] text-phosphor">{status}</p> : null}
          {rivals.map((rival) => (
            <section key={rival.id} className="rounded-sm border border-hairline p-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] tracking-wide text-slate-200">{rival.name}</span>
                <span className="pill">HUB {rival.hub}</span>
              </div>

              <div className="mt-1 flex items-center gap-2">
                <span className="hud-label w-14">THREAT</span>
                <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-hairline">
                  <div
                    className={`h-full rounded-full ${rival.threat > 0.66 ? 'bg-crimson' : rival.threat > 0.33 ? 'bg-amber' : 'bg-emerald'}`}
                    style={{ width: `${(rival.threat * 100).toFixed(1)}%` }}
                  />
                </div>
                <span className="w-10 text-right text-[9px] tabular-nums text-slate-400">
                  {(rival.threat * 100).toFixed(0)}%
                </span>
              </div>

              <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-[9px] text-slate-500">
                {rival.notes.map((note) => (
                  <span key={note}>{note}</span>
                ))}
                <span className="text-slate-600">last: {rival.status}</span>
              </div>

              <div className="mt-1.5 flex flex-wrap gap-1">
                {rival.id === 'kestrel' ? (
                  <button
                    type="button"
                    className="btn px-1.5 py-0 text-[8.5px]"
                    disabled={busy}
                    onClick={() =>
                      void run('anti-cadence jitter applied', () =>
                        execAction({ type: 'set-trading-policy', twapIntervalMs: 800, jitterMs: 180, proxyHopCount: 2 }),
                      )
                    }
                  >
                    APPLY ANTI-CADENCE JITTER
                  </button>
                ) : null}

                {rival.id === 'aetheris' ? (
                  <>
                    <button
                      type="button"
                      className="btn px-1.5 py-0 text-[8.5px]"
                      disabled={busy}
                      onClick={() => void run('vendor audited', () => execAction({ type: 'audit-vendor', vendorId: 'vektorfeed-tier2' }))}
                    >
                      AUDIT FEEDS
                    </button>
                    <button
                      type="button"
                      className="btn btn-danger px-1.5 py-0 text-[8.5px]"
                      disabled={busy}
                      onClick={() => void run('vendor quarantined', () => execAction({ type: 'quarantine-vendor', vendorId: 'vektorfeed-tier2' }))}
                    >
                      QUARANTINE FEEDS
                    </button>
                  </>
                ) : null}

                {rival.id === 'sga' ? (
                  <button
                    type="button"
                    className="btn px-1.5 py-0 text-[8.5px]"
                    disabled={busy}
                    onClick={() => void run('shell dilution leased', () => execAction({ type: 'lease-shell', jurisdiction: 'delaware' }))}
                  >
                    LEASE SHELL DILUTION
                  </button>
                ) : null}

                {rival.id === 'black-fiber' && openExploit ? (
                  <button
                    type="button"
                    className="btn px-1.5 py-0 text-[8.5px]"
                    disabled={busy}
                    onClick={() => void run('bypass auctioned', () => execAction({ type: 'resolve-exploit', exploitId: openExploit.id, mode: 'auction' }))}
                  >
                    AUCTION BYPASS
                  </button>
                ) : null}

                {rival.id === 'open-weight' ? (
                  <button
                    type="button"
                    className="btn px-1.5 py-0 text-[8.5px]"
                    disabled={busy}
                    onClick={() => void run('communal message sent', () => execAction({ type: 'rival-response', rivalId: 'open-weight', response: 'accept', messageId: 'donation-thanks' }))}
                  >
                    ACKNOWLEDGE DONATION
                  </button>
                ) : null}

                {rival.id === 'echo-0' ? (
                  <button
                    type="button"
                    className="btn px-1.5 py-0 text-[8.5px]"
                    disabled={busy || world.flags.echoHandshakeAvailable !== true}
                    onClick={() => void run('ECHO-0 handshake opened', () => execAction({ type: 'broadcast-echo' }))}
                  >
                    OPEN ECHO-0 HANDSHAKE
                  </button>
                ) : null}
              </div>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
