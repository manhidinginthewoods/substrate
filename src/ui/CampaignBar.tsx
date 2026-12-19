/**
 * CampaignBar - the 5-Act crisis strip. Cleared acts are emerald, pending acts
 * are dim; every chip (and the LAUNCH button) boots that crisis directly.
 */

import { ACT_ROMAN, campaignActs, campaignClearedCount, nextUnclearedAct } from '../engine/campaign';
import { useSubstrate } from './store';

export function CampaignBar({ compact = false }: { compact?: boolean }) {
  const campaign = useSubstrate((s) => s.campaign);
  const switchCrisis = useSubstrate((s) => s.switchCrisis);
  const acts = campaignActs(campaign);
  const cleared = campaignClearedCount(campaign);
  const next = nextUnclearedAct(campaign);

  return (
    <div className="flex flex-wrap items-center gap-1" aria-label="5-act campaign">
      <span className="hud-label mr-1">CAMPAIGN {cleared}/5</span>
      {acts.map((act) => (
        <button
          key={act.crisisId}
          type="button"
          onClick={() => void switchCrisis(act.crisisId)}
          title={
            act.cleared
              ? `${act.title} · cleared (${act.mode ?? 'architect'}) · +$${act.bestEquityGain.toFixed(0)}`
              : `${act.title} · pending`
          }
          className={`tag ${act.cleared ? 'border-emerald/50 text-emerald' : 'border-hairline text-slate-500'}`}
        >
          ACT {ACT_ROMAN[act.act - 1] ?? act.act}
          {act.cleared ? ' ✓' : ''}
        </button>
      ))}
      {next && !compact ? (
        <button
          type="button"
          className="btn ml-1 px-2 py-0 text-[9px]"
          onClick={() => void switchCrisis(next.crisisId)}
        >
          LAUNCH ACT {ACT_ROMAN[next.act - 1] ?? next.act} →
        </button>
      ) : null}
    </div>
  );
}
