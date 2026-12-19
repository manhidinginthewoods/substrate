/**
 * OpsBar - direct manual controls for a fresh empire.
 *
 * Every button dispatches a real PlayerAction through the sandbox client
 * (`execAction`), so the same code path runs in Worker and in tests.
 */

import { useState } from 'react';
import { HARDWARE_CATALOG } from '../engine/grid';
import type { HardwareTier } from '../engine/types';
import { useSubstrate } from './store';

export function OpsBar() {
  const world = useSubstrate((s) => s.world);
  const revision = useSubstrate((s) => s.revision);
  const provisionPod = useSubstrate((s) => s.provisionPod);
  const deployStarterModel = useSubstrate((s) => s.deployStarterModel);
  const acceptBestSla = useSubstrate((s) => s.acceptBestSla);
  const flushWorstAgent = useSubstrate((s) => s.flushWorstAgent);
  const leaseShellQuick = useSubstrate((s) => s.leaseShellQuick);
  const execAction = useSubstrate((s) => s.execAction);

  const [regionId, setRegionId] = useState('us-east-va');
  const [tier, setTier] = useState<HardwareTier>('rtx-5090-dual');
  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const regions = Object.values(world.regions).filter((r) => !r.darkFiber || r.revealed);

  const run = async (action: () => Promise<string>): Promise<void> => {
    if (busy) return;
    setBusy(true);
    try {
      setStatus(await action());
    } finally {
      setBusy(false);
    }
  };

  return (
    <div data-revision={revision} className="space-y-2">
      <span className="hud-label">OPS</span>
      <div className="flex flex-wrap items-center gap-1">
        <select
          aria-label="Provision region"
          value={regionId}
          onChange={(event) => setRegionId(event.target.value)}
          className="rounded-sm border border-hairline bg-slate-raised px-1 py-1 text-[10px] text-slate-300"
        >
          {regions.map((region) => (
            <option key={region.id} value={region.id}>
              {region.id}
            </option>
          ))}
        </select>
        <select
          aria-label="Hardware tier"
          value={tier}
          onChange={(event) => setTier(event.target.value as HardwareTier)}
          className="rounded-sm border border-hairline bg-slate-raised px-1 py-1 text-[10px] text-slate-300"
        >
          {Object.values(HARDWARE_CATALOG).map((spec) => (
            <option key={spec.tier} value={spec.tier}>
              {spec.name} · ${spec.priceUsd.toLocaleString('en-US')}
            </option>
          ))}
        </select>
        <button
          type="button"
          className="btn px-2 py-0.5 text-[10px]"
          disabled={busy}
          onClick={() => void run(() => provisionPod(regionId, tier))}
        >
          PROVISION
        </button>
      </div>
      <div className="flex flex-wrap gap-1">
        <button type="button" className="btn px-2 py-0.5 text-[10px]" disabled={busy} onClick={() => void run(deployStarterModel)}>
          DEPLOY MODEL
        </button>
        <button type="button" className="btn px-2 py-0.5 text-[10px]" disabled={busy} onClick={() => void run(acceptBestSla)}>
          ACCEPT SLA
        </button>
        <button type="button" className="btn px-2 py-0.5 text-[10px]" disabled={busy} onClick={() => void run(flushWorstAgent)}>
          FLUSH AGENT
        </button>
        <button
          type="button"
          className="btn px-2 py-0.5 text-[10px]"
          disabled={busy}
          onClick={() =>
            void run(async () =>
              (await execAction({ type: 'hire-agent', role: 'VERIFIER' }))
                ? 'verifier hired'
                : 'hire failed · insufficient capital',
            )
          }
        >
          HIRE AGENT
        </button>
        <button type="button" className="btn px-2 py-0.5 text-[10px]" disabled={busy} onClick={() => void run(leaseShellQuick)}>
          LEASE SHELL
        </button>
      </div>
      {status ? <p className="text-[10px] leading-relaxed text-phosphor">{status}</p> : null}
    </div>
  );
}
