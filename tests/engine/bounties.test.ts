import { describe, expect, it } from 'vitest';
import { BOUNTIES, bountyProgress, stepBounties } from '../../src/engine/bounties';
import { applyAction, createWorld } from '../../src/engine/world';
import type { WorldState } from '../../src/engine/types';

function freshWorld(): WorldState {
  return createWorld(7, 'scratch');
}

function stepTimes(world: WorldState, times: number): void {
  for (let i = 0; i < times; i += 1) {
    world.tick += 1;
    stepBounties(world);
  }
}

function completed(world: WorldState): string[] {
  return world.bountyState?.completed ?? [];
}

describe('bounties', () => {
  it('defines eight progressive contracts', () => {
    expect(BOUNTIES).toHaveLength(8);
    expect(new Set(BOUNTIES.map((b) => b.id)).size).toBe(8);
    for (const bounty of BOUNTIES) {
      expect(bounty.target).toBeGreaterThan(0);
      expect(bounty.rewardCapital).toBeGreaterThan(0);
    }
  });

  it('awards Thermal Discipline after 60 cool ticks, exactly once', () => {
    const world = freshWorld();
    const before = world.player.capital;
    stepTimes(world, 59);
    expect(completed(world)).not.toContain('thermal-discipline');
    stepTimes(world, 1);
    expect(completed(world)).toContain('thermal-discipline');
    const after = world.player.capital;
    expect(after).toBeGreaterThan(before);
    stepTimes(world, 5);
    expect(world.player.capital).toBe(after);
  });

  it('breaks the thermal streak when a hub overheats', () => {
    const world = freshWorld();
    stepTimes(world, 30);
    const region = world.regions['us-east-va'];
    if (!region) throw new Error('missing region');
    region.tempC = 90;
    stepTimes(world, 1);
    expect(world.bountyState?.counters['thermalStreak']).toBe(0);
    region.tempC = 40;
    stepTimes(world, 30);
    expect(completed(world)).not.toContain('thermal-discipline');
  });

  it('completes First Profitable SLA on a sustained profitable uptime', () => {
    const world = freshWorld();
    world.metrics.slaUptime = 1;
    world.player.netPerHour = 50;
    stepTimes(world, 20);
    expect(completed(world)).toContain('first-profitable-sla');
  });

  it('completes Silent Drift Catch when a verifier is quarantined', () => {
    const world = freshWorld();
    const agent = world.agents[0];
    if (!agent) throw new Error('missing agent');
    agent.status = 'quarantined';
    stepTimes(world, 1);
    expect(completed(world)).toContain('silent-drift-catch');
  });

  it('completes Beat the Front-Runner with five clean jittered fills', () => {
    const world = freshWorld();
    world.player.tradingPolicy = { twapIntervalMs: 800, jitterMs: 140, proxyHopCount: 2 };
    world.player.recentSlippageBps = [3, 4, 5, 6, 7];
    stepTimes(world, 1);
    expect(completed(world)).toContain('beat-front-runner');
  });

  it('completes Dark-Fiber Triangulation after a cluster is revealed', () => {
    const world = freshWorld();
    world.flags.darkClusterRevealed = true;
    stepTimes(world, 1);
    expect(completed(world)).toContain('dark-fiber-triangulation');
  });

  it('completes Shell Shield after 30 diluted low-heat ticks', () => {
    const world = freshWorld();
    world.audit.shellCompanies.push({
      id: 'shell-test',
      name: 'TEST HOLDINGS',
      jurisdiction: 'delaware',
      upkeepPerHour: 300,
      heatDilution: 0.15,
      registered: true,
    });
    world.audit.regulatoryKyc = 20;
    stepTimes(world, 30);
    expect(completed(world)).toContain('shell-shield');
  });

  it('completes Scale to Era III only outside replay mode', () => {
    const replay = freshWorld();
    replay.flags.replayMode = true;
    replay.era = 'era-3';
    stepTimes(replay, 1);
    expect(completed(replay)).not.toContain('scale-era-three');

    const scratch = freshWorld();
    scratch.era = 'era-3';
    stepTimes(scratch, 1);
    expect(completed(scratch)).toContain('scale-era-three');
  });

  it('completes Context Mastery from a recorded positive Sim-Lab result', () => {
    const world = freshWorld();
    expect(applyAction(world, { type: 'record-simlab-result', equityGain: 1234 })).toBe(true);
    stepTimes(world, 1);
    expect(completed(world)).toContain('context-mastery');
  });

  it('projects bounded progress for the HUD', () => {
    const world = freshWorld();
    stepTimes(world, 10);
    const rows = bountyProgress(world);
    expect(rows).toHaveLength(8);
    for (const row of rows) {
      expect(row.progress).toBeGreaterThanOrEqual(0);
      expect(row.progress).toBeLessThanOrEqual(1);
      expect(row.current).toBeLessThanOrEqual(row.target);
    }
    const thermal = rows.find((row) => row.id === 'thermal-discipline');
    expect(thermal?.current).toBe(10);
  });
});
