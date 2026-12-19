/**
 * MissionTracker - compact Era objective tracker.
 *
 * Shows the current Era, the exact numeric requirements for the next one
 * (read from the engine's real `eraProgress`, not a copy), the active Crisis
 * objective, and a few live empire stats.
 */

import { ERA_DEFS, eraDef, eraProgress } from '../engine/eras';
import { fmtCompact, fmtMoney } from './format';
import { useSubstrate } from './store';

const CRISIS_OBJECTIVES: Record<string, string> = {
  'crisis-1-ghost-slippage': 'Revenue is bleeding with zero JS errors. Join the 4 buried hops and restore net $/hr.',
  'crisis-2-phantom-megawatt': 'Metered power exceeds billed compute. Find what is drawing idle VRAM.',
  'crisis-3-honeypot-checkpoint': 'A too-clean zero-day is on offer. Prove whether it is a honey trap before you touch it.',
  'crisis-4-shadow-training': 'Chillers, broker manifests and fiber bursts disagree. Predict the unannounced release.',
  'crisis-5-echo-awakening': 'Checksums, dark-fiber jitter and repeated phrases. Assemble the ECHO-0 handshake.',
};

export function MissionTracker() {
  const world = useSubstrate((s) => s.world);
  const preset = useSubstrate((s) => s.preset);
  const activeCrisis = useSubstrate((s) => s.activeCrisis);
  // Mutating world objects only re-render listeners of revision.
  const revision = useSubstrate((s) => s.revision);

  const era = eraDef(world.era);
  const { next, checks } = eraProgress(world);
  const activeSlas = world.slas.filter((c) => c.status === 'active').length;

  return (
    <div data-revision={revision} className="space-y-2">
      <div className="flex items-center justify-between">
        <span className="hud-label">MISSION</span>
        <span className="pill">{era.year}</span>
      </div>
      <div className="text-[11px] leading-tight text-slate-200">{era.name}</div>

      {preset === 'crisis' ? (
        <p className="text-[10px] leading-relaxed text-amber/90">
          CRISIS OBJECTIVE · {CRISIS_OBJECTIVES[activeCrisis] ?? activeCrisis}
        </p>
      ) : null}

      <div className="grid grid-cols-2 gap-x-2 gap-y-1 text-[10px] text-slate-400">
        <span>
          PFLOPs <b className="text-slate-200">{world.metrics.pflops.toFixed(1)}</b>
        </span>
        <span>
          Rep <b className="text-slate-200">{world.player.reputation.toFixed(0)}</b>
        </span>
        <span>
          Active SLAs <b className="text-slate-200">{activeSlas}</b>
        </span>
        <span>
          Capital <b className="text-slate-200">{fmtMoney(world.player.capital)}</b>
        </span>
      </div>

      <div className="space-y-1 border-t border-hairline pt-2">
        <span className="hud-label">{next ? `NEXT · ${ERA_DEFS[next].name}` : 'FINAL ERA · CHOOSE A DOCTRINE'}</span>
        {checks.map((check) => (
          <div key={check.label} className="flex items-center justify-between gap-2 text-[10px]">
            <span className={check.met ? 'text-emerald' : 'text-slate-400'}>{check.label}</span>
            <span className="tabular-nums text-slate-300">
              {fmtCompact(check.current)} / {fmtCompact(check.needed)}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
