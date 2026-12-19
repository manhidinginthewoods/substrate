import { describe, expect, it } from 'vitest';
import { applyAction, createWorld, runTicks } from '../../src/engine/world';
import { autoPlaceModel, placeModel, stepSlaExchange } from '../../src/engine/sla';

describe('world creation and presets', () => {
  it('creates a scratch world with six hubs, hidden clusters and ten books', () => {
    const world = createWorld(5);
    expect(Object.values(world.regions).filter((r) => !r.darkFiber)).toHaveLength(6);
    expect(Object.values(world.regions).filter((r) => r.darkFiber)).toHaveLength(2);
    expect(Object.keys(world.books)).toHaveLength(10);
    expect(world.agents).toHaveLength(2);
    expect(world.era).toBe('era-1');
    expect(world.player.capital).toBe(25_000);
  });

  it('boots the mature empire at 1.84M-token scale with a live SLA', () => {
    const world = createWorld(99, 'mature');
    expect(world.player.capital).toBe(2_400_000);
    expect(world.era).toBe('era-3');
    expect(world.agents).toHaveLength(6);
    expect(world.slas.some((c) => c.status === 'active')).toBe(true);
    expect(world.ledger.targetTokens).toBe(1_842_610);
    expect(world.audit.shellCompanies.length).toBeGreaterThanOrEqual(2);
    expect(world.taps.length).toBeGreaterThanOrEqual(1);
  });

  it('boots the crisis preset with poisoned vendor, Kestrel edge and three taps', () => {
    const world = createWorld(99, 'crisis');
    expect(world.flags.replayMode).toBe(true);
    expect(world.taps.length).toBeGreaterThanOrEqual(3);
    const vendor = world.lineage.nodes.find((n) => n.id === 'vektorfeed-tier2');
    expect(vendor?.poisoned).toBe(true);
    expect(world.rivals.kestrel.intel.frontRunBps).toBeGreaterThan(0);
    expect(world.slas.some((c) => c.status === 'active')).toBe(true);
  });

  it('stays finite and physically bounded over four simulated hours', () => {
    const world = createWorld(1, 'crisis');
    runTicks(world, 240);
    expect(Number.isFinite(world.metrics.capital)).toBe(true);
    expect(Number.isFinite(world.metrics.netPerHour)).toBe(true);
    expect(world.metrics.peakHeat).toBeGreaterThanOrEqual(0);
    expect(world.metrics.peakHeat).toBeLessThanOrEqual(100);
    for (const region of Object.values(world.regions)) {
      expect(Number.isFinite(region.tempC)).toBe(true);
      expect(region.tempC).toBeLessThanOrEqual(95);
      expect(region.powerPricePerMWh).toBeGreaterThanOrEqual(8);
    }
    for (const agent of world.agents) {
      expect(agent.trueCalibration).toBeGreaterThanOrEqual(0);
      expect(agent.trueCalibration).toBeLessThanOrEqual(1);
    }
  });
});

describe('action dispatcher', () => {
  it('rejects endgame actions before they are earned', () => {
    const world = createWorld(5);
    expect(applyAction(world, { type: 'broadcast-echo' })).toBe(false);
    expect(applyAction(world, { type: 'set-doctrine', doctrine: 'open-commons' })).toBe(false);
  });

  it('places models, posts and accepts SLAs through real primitives', () => {
    const world = createWorld(5);
    const spot = autoPlaceModel(world, 'local/core-32b-q4');
    expect(spot).not.toBeNull();
    if (!spot) return;
    const allocation = placeModel(world, 'local/core-32b-q4', spot.regionId, spot.podId);
    expect(allocation).not.toBeNull();

    world.tick = 0;
    stepSlaExchange(world);
    const posted = world.slas.find((c) => c.status === 'posted');
    expect(posted).toBeDefined();
    if (!posted || !allocation) return;
    const accepted = applyAction(world, {
      type: 'accept-sla',
      contractId: posted.id,
      allocationId: allocation.id,
    });
    expect(accepted).toBe(true);
    expect(posted.status).toBe('active');
  });

  it('honors doctrine guardrails and cooling upgrades', () => {
    const world = createWorld(5, 'mature');
    const region = world.regions['eu-north-rkv'];
    if (!region) throw new Error('missing region');
    const cooling = region.coolingKW;
    expect(applyAction(world, { type: 'upgrade-cooling', regionId: region.id, kw: 25, costUsd: 10_000 })).toBe(true);
    expect(region.coolingKW).toBe(cooling + 25);
    expect(applyAction(world, { type: 'set-guardrails', maxDrawdown: 0.1, maxAuditHeat: 60 })).toBe(true);
    expect(world.player.doctrineGuardrails.maxAuditHeat).toBe(60);
  });
});
