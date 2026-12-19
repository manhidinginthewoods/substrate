import { describe, expect, it } from 'vitest';
import {
  ACT_PRIOR_BONUS,
  CAMPAIGN_ACTS,
  campaignActs,
  campaignClearedCount,
  campaignEquityDelta,
  clearCampaignAct,
  createCampaignState,
  grantCampaignAward,
  nextUnclearedAct,
} from '../../src/engine/campaign';
import type { CrisisId } from '../../src/engine/haystack';
import { createWorld } from '../../src/engine/world';

function clearInput(crisisId: CrisisId, equityGain = 500, mode: 'architect' | 'detective' = 'architect') {
  return { crisisId, equityGain, peakHeat: 40, mode, tick: 10 };
}

describe('campaign', () => {
  it('starts empty with five acts and Act I next', () => {
    const state = createCampaignState();
    expect(campaignActs(state)).toHaveLength(5);
    expect(campaignClearedCount(state)).toBe(0);
    expect(nextUnclearedAct(state)?.crisisId).toBe(CAMPAIGN_ACTS[0]?.crisisId);
  });

  it('clears an act once and awards its prior bonus', () => {
    const first = clearCampaignAct(createCampaignState(), clearInput('crisis-1-ghost-slippage', 500));
    expect(first.newlyCleared).toBe(true);
    expect(first.awarded).toBe(ACT_PRIOR_BONUS[0]);
    expect(campaignClearedCount(first.state)).toBe(1);

    const again = clearCampaignAct(first.state, clearInput('crisis-1-ghost-slippage', 100));
    expect(again.newlyCleared).toBe(false);
    expect(again.awarded).toBe(0);
    expect(again.state.acts['crisis-1-ghost-slippage']?.bestEquityGain).toBe(500);
    expect(campaignEquityDelta(again.state)).toBe(500);
  });

  it('records detective clearance and ignores non-positive gains', () => {
    const detective = clearCampaignAct(
      createCampaignState(),
      clearInput('crisis-3-honeypot-checkpoint', 900, 'detective'),
    );
    expect(detective.state.acts['crisis-3-honeypot-checkpoint']?.mode).toBe('detective');

    const ignored = clearCampaignAct(createCampaignState(), clearInput('crisis-1-ghost-slippage', 0));
    expect(ignored.newlyCleared).toBe(false);
    expect(ignored.awarded).toBe(0);
  });

  it('advances to the next uncleared act', () => {
    const first = clearCampaignAct(createCampaignState(), clearInput('crisis-1-ghost-slippage'));
    expect(nextUnclearedAct(first.state)?.crisisId).toBe('crisis-2-phantom-megawatt');
  });

  it('grants priors into the live world', () => {
    const world = createWorld(1);
    const before = world.prestige.distilledPriors;
    grantCampaignAward(world, 3, 'Act I cleared');
    expect(world.prestige.distilledPriors).toBe(before + 3);
    expect(world.player.distPriors).toBe(3);
    expect(world.events.some((event) => event.message.includes('Distilled Priors'))).toBe(true);
    grantCampaignAward(world, 0, 'nothing');
    expect(world.prestige.distilledPriors).toBe(before + 3);
  });
});
