#!/usr/bin/env tsx
/**
 * 1,000-tick Scratch balance stress test.
 *
 *   npm run sim:balance
 *
 * Runs a deterministic Era I playthrough with a realistic starter policy
 * (hire, provision, accept SLAs, flush drift, jittered trades, tap/shell for
 * Era III), then asserts there are no NaN/Infinity bugs, no thermal
 * out-of-bounds state, and no heat soft-lock. Prints an era milestone table.
 */

import { applyAction, createWorld, hireCost, tickWorld } from '../src/engine/world';
import { autoPlaceModel } from '../src/engine/sla';
import { rngFor } from '../src/engine/prng';
import type { AgentRole, HardwareTier } from '../src/engine/types';

const FULL = process.argv.includes('--full');
const TICKS = FULL ? 4_000 : 1_000;

const world = createWorld(2027, 'scratch');
const roles: AgentRole[] = ['VERIFIER', 'TRADER', 'ENGINEER', 'SCRAPER', 'BROKER', 'RED_TEAMER'];
const milestones: Array<{ era: string; tick: number; capital: number; agents: number; heat: number }> = [
  { era: world.era, tick: 0, capital: world.player.capital, agents: world.agents.length, heat: world.metrics.peakHeat },
];
const problems: string[] = [];
let lastEra = world.era;
let heatStreak = 0;
let maxHeatStreak = 0;
let placedContracts = 0;
let unplaceableContracts = 0;

function totalPods(): number {
  return Object.values(world.regions).reduce((sum, region) => sum + region.pods.length, 0);
}

for (let i = 0; i < TICKS; i += 1) {
  const rng = rngFor(world.seed, i, 'balance-policy');

  // Grow the swarm, but do not starve the Era II capital gate.
  const agentCap = world.player.capital > 300_000 ? 6 : 3;
  if (world.agents.length < agentCap && world.player.capital > hireCost(world) * 1.2) {
    const role = roles[world.agents.length % roles.length] ?? 'VERIFIER';
    applyAction(world, { type: 'hire-agent', role });
  }

  // Buy capacity when rich enough for the next tier.
  if (i % 120 === 0 && world.player.capital > 60_000) {
    const regionId = rng.pick(['us-east-va', 'eu-north-rkv', 'ap-south-sin']);
    const tier: HardwareTier =
      world.player.capital > 600_000 ? 'h200-8x-blade' : 'rtx-5090-dual';
    applyAction(world, { type: 'provision-pod', regionId, tier });
  }

  // Staff posted SLAs.
  if (i % 15 === 0) {
    const posted = world.slas.find((contract) => contract.status === 'posted');
    if (posted) {
      const spot = autoPlaceModel(world, posted.modelId);
      if (spot) {
        const ok = applyAction(world, {
          type: 'place-model',
          modelId: posted.modelId,
          regionId: spot.regionId,
          podId: spot.podId,
          slaId: posted.id,
        });
        if (ok) placedContracts += 1;
      } else {
        unplaceableContracts += 1;
      }
    }
  }

  // Keep the swarm honest.
  if (i % 10 === 0 && world.agents.length > 0) {
    const worst = [...world.agents].sort((a, b) => a.selfConfidence - b.selfConfidence)[0];
    if (worst) applyAction(world, { type: 'flush-context', agentId: worst.id });
  }

  // Jittered, proxy-minded trading.
  if (i % 20 === 0) {
    applyAction(world, { type: 'set-trading-policy', twapIntervalMs: 800, jitterMs: 140, proxyHopCount: 2 });
    applyAction(world, {
      type: 'trade',
      instrument: 'PRED:AETHERIS_Q3_RELEASE',
      side: 'buy',
      qty: 2,
      orderKind: 'market',
      jitterMs: 140,
    });
  }

  // Dark-fiber and shell groundwork for Era III+.
  if (i % 240 === 0) {
    const relay = world.relays.find((entry) => !entry.tapped);
    if (relay) {
      relay.compromised = true;
      applyAction(world, { type: 'tap-relay', relayId: relay.id });
    }
    if (world.taps.length >= 3) applyAction(world, { type: 'correlate-taps' });
    if (world.era !== 'era-1' && world.audit.shellCompanies.length < 4) {
      applyAction(world, { type: 'lease-shell', jurisdiction: 'delaware' });
    }
  }

  // --full: simulate the player having decoded ECHO-0's structural phrase.
  // The phrase itself comes from full-ledger forensics in the game.
  if (FULL && (world.era === 'era-4' || world.era === 'era-5')) {
    world.flags.checksumAnomaly = true;
    world.flags.rkvJitter = true;
    world.flags.phraseMatch = true;
  }
  if (FULL && world.era === 'era-5' && world.flags.echoHandshakeAvailable && world.ending === null) {
    applyAction(world, { type: 'set-doctrine', doctrine: 'open-commons' });
  }

  tickWorld(world);

  const finite = [
    world.player.capital,
    world.player.netPerHour,
    world.metrics.peakHeat,
    world.metrics.pflops,
    world.metrics.powerMW,
    ...world.agents.map((agent) => agent.trueCalibration),
    ...Object.values(world.regions).map((region) => region.tempC),
  ];
  if (finite.some((value) => !Number.isFinite(value))) problems.push(`non-finite value at tick ${i}`);
  if (world.player.capital < -1e9) problems.push(`capital blew out at tick ${i}`);
  for (const region of Object.values(world.regions)) {
    if (region.tempC < region.ambientC - 1e-6 || region.tempC > 95 + 1e-6) {
      problems.push(`temperature out of bounds in ${region.id} (${region.tempC.toFixed(1)}C) at tick ${i}`);
    }
  }
  if (world.metrics.peakHeat >= 99.5) {
    heatStreak += 1;
    maxHeatStreak = Math.max(maxHeatStreak, heatStreak);
  } else {
    heatStreak = 0;
  }
  if (world.era !== lastEra) {
    milestones.push({
      era: world.era,
      tick: i,
      capital: world.player.capital,
      agents: world.agents.length,
      heat: world.metrics.peakHeat,
    });
    lastEra = world.era;
  }
}

if (maxHeatStreak >= 200) problems.push(`heat soft-lock: ${maxHeatStreak} consecutive ticks at >= 99.5`);
if (FULL) {
  for (const era of ['era-2', 'era-3', 'era-4', 'era-5']) {
    if (!milestones.some((milestone) => milestone.era === era)) problems.push(`--full did not reach ${era}`);
  }
  if (world.ending === null) problems.push('--full did not unlock a doctrine ending');
} else if (milestones.length < 2) {
  problems.push('no era progression in 1,000 ticks');
}

console.log(`\nSUBSTRATE balance sim · ${TICKS} ticks · seed ${world.seed} · ${totalPods()} pods`);
console.log('| Era | Tick | Capital | Agents | Peak Heat |');
console.log('| --- | ---: | ---: | ---: | ---: |');
for (const milestone of milestones) {
  console.log(
    `| ${milestone.era} | ${milestone.tick} | $${milestone.capital.toLocaleString('en-US', { maximumFractionDigits: 0 })} | ${milestone.agents} | ${milestone.heat.toFixed(1)} |`,
  );
}
console.log(
  `final: tick ${world.tick} · capital $${world.player.capital.toFixed(0)} · heat ${world.metrics.peakHeat.toFixed(1)} · agents ${world.agents.length} · max heat streak ${maxHeatStreak}`,
);
console.log(
  `diagnostics: active SLAs ${world.slas.filter((contract) => contract.status === 'active').length} · placed ${placedContracts} · unplaceable ${unplaceableContracts} · net $${world.player.netPerHour.toFixed(0)}/h · power ${world.metrics.powerMW.toFixed(3)} MW`,
);

if (problems.length > 0) {
  console.error('\nFAILED invariants:');
  for (const problem of [...new Set(problems)].slice(0, 12)) console.error(` - ${problem}`);
  process.exitCode = 1;
} else {
  console.log('\nAll invariants passed: finite state, bounded thermals, no heat soft-lock, era progression.');
}
