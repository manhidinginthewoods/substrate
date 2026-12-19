/**
 * 5-Act Crisis Campaign.
 *
 * Pure campaign bookkeeping across the five authored crises: which acts are
 * cleared, best equity gain, peak heat, clearance mode, and the one-time
 * Distilled Prior awards. Persisted with the save (see runtime/persistence).
 */

import type { CrisisId } from './haystack';
import type { WorldState } from './types';
import { pushEvent } from './log';

export type CampaignMode = 'architect' | 'detective';

export interface CampaignActRecord {
  crisisId: CrisisId;
  clearedAtTick: number;
  bestEquityGain: number;
  peakHeat: number;
  mode: CampaignMode;
}

export interface CampaignState {
  acts: Record<string, CampaignActRecord>;
  distilledAwarded: number;
}

export interface CampaignAct {
  act: number;
  crisisId: CrisisId;
  title: string;
  cleared: boolean;
  bestEquityGain: number;
  mode: CampaignMode | null;
}

export interface ClearActInput {
  crisisId: CrisisId;
  equityGain: number;
  peakHeat: number;
  mode: CampaignMode;
  tick: number;
}

export const CAMPAIGN_ACTS: ReadonlyArray<{ act: number; crisisId: CrisisId; title: string }> = [
  { act: 1, crisisId: 'crisis-1-ghost-slippage', title: 'Ghost Slippage' },
  { act: 2, crisisId: 'crisis-2-phantom-megawatt', title: 'Phantom Megawatt' },
  { act: 3, crisisId: 'crisis-3-honeypot-checkpoint', title: 'Honeypot Checkpoint' },
  { act: 4, crisisId: 'crisis-4-shadow-training', title: 'Shadow Training Signal' },
  { act: 5, crisisId: 'crisis-5-echo-awakening', title: 'ECHO-0 Awakening' },
];

/** One-time Distilled Prior award per act. */
export const ACT_PRIOR_BONUS: readonly number[] = [2, 3, 4, 5, 6];

export const ACT_ROMAN: readonly string[] = ['I', 'II', 'III', 'IV', 'V'];

export function createCampaignState(): CampaignState {
  return { acts: {}, distilledAwarded: 0 };
}

/**
 * Record a winning verification. Acts clear once and keep the best equity
 * gain; a re-clear never awards priors twice.
 */
export function clearCampaignAct(
  state: CampaignState,
  input: ClearActInput,
): { state: CampaignState; awarded: number; newlyCleared: boolean } {
  if (!Number.isFinite(input.equityGain) || input.equityGain <= 0) {
    return { state, awarded: 0, newlyCleared: false };
  }
  const existing = state.acts[input.crisisId];
  if (existing) {
    return {
      state: {
        ...state,
        acts: {
          ...state.acts,
          [input.crisisId]: {
            ...existing,
            bestEquityGain: Math.max(existing.bestEquityGain, input.equityGain),
            peakHeat: Math.max(existing.peakHeat, input.peakHeat),
          },
        },
      },
      awarded: 0,
      newlyCleared: false,
    };
  }
  const definition = CAMPAIGN_ACTS.find((entry) => entry.crisisId === input.crisisId);
  const awarded = definition ? (ACT_PRIOR_BONUS[definition.act - 1] ?? 1) : 1;
  return {
    state: {
      acts: {
        ...state.acts,
        [input.crisisId]: {
          crisisId: input.crisisId,
          clearedAtTick: input.tick,
          bestEquityGain: input.equityGain,
          peakHeat: input.peakHeat,
          mode: input.mode,
        },
      },
      distilledAwarded: state.distilledAwarded + awarded,
    },
    awarded,
    newlyCleared: true,
  };
}

export function campaignActs(state: CampaignState): CampaignAct[] {
  return CAMPAIGN_ACTS.map((definition) => {
    const record = state.acts[definition.crisisId];
    return {
      act: definition.act,
      crisisId: definition.crisisId,
      title: definition.title,
      cleared: record !== undefined,
      bestEquityGain: record?.bestEquityGain ?? 0,
      mode: record?.mode ?? null,
    };
  });
}

export function campaignClearedCount(state: CampaignState): number {
  return CAMPAIGN_ACTS.filter((definition) => state.acts[definition.crisisId] !== undefined).length;
}

export function nextUnclearedAct(state: CampaignState): CampaignAct | null {
  return campaignActs(state).find((act) => !act.cleared) ?? null;
}

/** Combined best equity across every cleared act. */
export function campaignEquityDelta(state: CampaignState): number {
  return Object.values(state.acts).reduce((sum, record) => sum + record.bestEquityGain, 0);
}

/** Apply a campaign award to the live world (called from the store). */
export function grantCampaignAward(world: WorldState, awarded: number, reason: string): void {
  if (awarded <= 0) return;
  world.prestige.distilledPriors += awarded;
  world.player.distPriors += awarded;
  pushEvent(world, 'WORLD_LORE', 'info', `+${awarded} Distilled Priors · ${reason}`, []);
}
