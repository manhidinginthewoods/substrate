/**
 * Autonomous agent swarms and the Silent Drift mechanic.
 *
 * Each agent carries two numbers: a hidden `trueCalibration` (how trustworthy
 * its outputs actually are) and an observable `selfConfidence` (what it says
 * about itself). Long context, poisoned feeds and rival injections decay the
 * former while the latter stays deceptively high. Consensus across distinct
 * checkpoints is the only way to *measure* the gap; flushing context is the
 * only way to recover from it.
 */

import { rngFor } from './prng';
import type {
  Agent,
  AgentRole,
  ConsensusReport,
  DriftSample,
  ModelId,
  WorldState,
} from './types';
import { MODEL_ZOO, resolveModelSpec } from './sla';

export const AGENT_ROLES: readonly AgentRole[] = [
  'SCRAPER',
  'VERIFIER',
  'TRADER',
  'ENGINEER',
  'RED_TEAMER',
  'BROKER',
];

const TRACE_LIMIT = 120;

export function clamp01(x: number): number {
  return Math.min(1, Math.max(0, x));
}

export function spawnAgent(seed: number, role: AgentRole, modelId: ModelId, index: number): Agent {
  const rng = rngFor(seed, index, `agent:${role}`);
  const trueCalibration = rng.float(0.82, 0.95);
  return {
    id: `${role.toLowerCase()}-${index + 1}`,
    role,
    modelId,
    status: 'idle',
    trueCalibration,
    selfConfidence: Math.min(0.99, trueCalibration + rng.float(0.02, 0.06)),
    contextTokens: rng.int(20_000),
    replicas: 1 + rng.int(2),
    modelCheckpoints: [`${modelId.replace('local/', '')}@${rng.int(9)}`],
    quarantinedUntilTick: null,
    lastConsensus: null,
    feedVendorIds: [],
    driftTrace: [],
  };
}

function pushTrace(agent: Agent, sample: DriftSample): void {
  agent.driftTrace.push(sample);
  if (agent.driftTrace.length > TRACE_LIMIT) agent.driftTrace.shift();
}

/** Weighted mean upstream purity of the feeds an agent consumes, 0..1. */
export function feedPurity(state: WorldState, agent: Agent): number {
  if (agent.feedVendorIds.length === 0) return 1;
  let sum = 0;
  let count = 0;
  for (const vendorId of agent.feedVendorIds) {
    const node = state.lineage.nodes.find((n) => n.id === vendorId);
    if (!node) continue;
    sum += node.purity;
    count += 1;
  }
  return count === 0 ? 1 : sum / count;
}

/**
 * One tick of drift physics.
 *
 *   pressure = 0.0004·log2(1 + ctx/1000)
 *            + 0.0016·poisonedFeedShare
 *            + 0.0010·rivalInjection
 *   trueCal  -= pressure · (0.5 + driftSensitivity)
 *   selfConf += 0.0004 · (1 - selfConf)
 */
export function stepAgents(state: WorldState): void {
  for (const agent of state.agents) {
    if (agent.status === 'quarantined') {
      agent.trueCalibration = clamp01(agent.trueCalibration + 0.002);
      agent.contextTokens = Math.floor(agent.contextTokens * 0.995);
      if (agent.quarantinedUntilTick !== null && state.tick >= agent.quarantinedUntilTick) {
        agent.status = 'idle';
        agent.quarantinedUntilTick = null;
      }
      pushTrace(agent, {
        tick: state.tick,
        trueCalibration: agent.trueCalibration,
        selfConfidence: agent.selfConfidence,
      });
      continue;
    }

    const spec = resolveModelSpec(state, agent.modelId);
    const ctxPressure = 0.00012 * Math.log2(1 + agent.contextTokens / 1000);
    const poisonedFeedShare = 1 - feedPurity(state, agent);
    const rivalInjection = Math.min(1, state.audit.corporateThreat / 100) * 0.5;
    // Low-precision fleet models leak calibration across the whole swarm.
    const fleetDrift =
      Object.values(state.customModels).length > 0
        ? Math.max(...Object.values(state.customModels).map((model) => model.driftSensitivity)) * 0.0005
        : 0;
    const pressure = ctxPressure + 0.002 * poisonedFeedShare + 0.001 * rivalInjection + fleetDrift;

    if (agent.status === 'running') {
      agent.trueCalibration = clamp01(agent.trueCalibration - pressure * (0.5 + spec.driftSensitivity));
      agent.contextTokens += 350 + Math.floor(agent.contextTokens * 0.001);
      agent.selfConfidence = clamp01(agent.selfConfidence + 0.0004 * (1 - agent.selfConfidence));
    } else {
      // Idle agents still leak a little context but recover slowly.
      agent.trueCalibration = clamp01(agent.trueCalibration - pressure * 0.25 + 0.0004);
    }

    pushTrace(agent, {
      tick: state.tick,
      trueCalibration: agent.trueCalibration,
      selfConfidence: agent.selfConfidence,
    });
  }
}

/**
 * Multi-replica consensus across distinct model checkpoints.
 *
 * Returns the honest lower confidence bound: mean - 1.96·sd/√k. The engine
 * samples each replica around the hidden truth with noise that grows with the
 * drift gap, so a drifting swarm visibly disagrees with itself.
 */
export function runConsensus(state: WorldState, agentId: string, replicaCount: number): ConsensusReport | null {
  const agent = state.agents.find((a) => a.id === agentId);
  if (!agent) return null;
  const k = Math.max(2, Math.min(9, Math.floor(replicaCount)));
  const samples: number[] = [];
  const outliers: string[] = [];
  const gap = Math.max(0, agent.selfConfidence - agent.trueCalibration);
  for (let i = 0; i < k; i += 1) {
    const rng = rngFor(state.seed, state.tick, `consensus:${agentId}:${i}`);
    // Noise grows with the hidden drift gap: replicas disagree when the swarm lies.
    const noise = rng.gauss(0, 0.012 + gap * 0.09);
    samples.push(clamp01(agent.trueCalibration + noise));
  }
  const mean = samples.reduce((s, x) => s + x, 0) / k;
  const variance = samples.reduce((s, x) => s + (x - mean) ** 2, 0) / Math.max(1, k - 1);
  const sd = Math.sqrt(variance);
  const lowerBound = clamp01(mean - (1.96 * sd) / Math.sqrt(k));
  const threshold = Math.max(0.02, 2.5 * sd);
  samples.forEach((x, i) => {
    if (Math.abs(x - mean) > threshold) outliers.push(`${agent.modelCheckpoints[0] ?? 'ckpt'}#r${i}`);
  });

  const quarantined: string[] = [];
  if (lowerBound < 0.5 && agent.status !== 'quarantined') {
    agent.status = 'quarantined';
    agent.quarantinedUntilTick = state.tick + 120;
    quarantined.push(agent.id);
  }
  // Consensus humbles an over-confident swarm.
  agent.selfConfidence = Math.min(agent.selfConfidence, mean + 0.05);
  const report: ConsensusReport = {
    tick: state.tick,
    replicas: k,
    mean,
    sd,
    lowerBound,
    outliers,
    quarantined,
  };
  agent.lastConsensus = report;
  return report;
}

/** Drop accumulated context; the only direct recovery lever for drift. */
export function flushContext(state: WorldState, agentId: string): boolean {
  const agent = state.agents.find((a) => a.id === agentId);
  if (!agent) return false;
  agent.contextTokens = Math.floor(agent.contextTokens * 0.1);
  agent.trueCalibration = clamp01(agent.trueCalibration + 0.01);
  return true;
}

/**
 * Calibration the *player* would believe: self-reported confidence unless a
 * fresh consensus report exists. This is what makes drift silent.
 */
export function reportedCalibration(agent: Agent, tick: number, freshnessTicks = 60): number {
  if (agent.lastConsensus && tick - agent.lastConsensus.tick <= freshnessTicks) {
    return agent.lastConsensus.lowerBound;
  }
  return agent.selfConfidence;
}

export function meanTrueCalibration(state: WorldState): number {
  if (state.agents.length === 0) return 1;
  return state.agents.reduce((s, a) => s + a.trueCalibration, 0) / state.agents.length;
}

/** Worst-calibrated agent: one drifting verifier can invalidate the whole swarm. */
export function minTrueCalibration(state: WorldState): number {
  if (state.agents.length === 0) return 1;
  return state.agents.reduce((worst, a) => Math.min(worst, a.trueCalibration), 1);
}

export function meanReportedCalibration(state: WorldState): number {
  if (state.agents.length === 0) return 1;
  return state.agents.reduce((s, a) => s + reportedCalibration(a, state.tick), 0) / state.agents.length;
}
