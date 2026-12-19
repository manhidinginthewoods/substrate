import { describe, expect, it } from 'vitest';
import { createWorld } from '../../src/engine/world';
import {
  REGION_SPECS,
  fiberLatencyMs,
  spotPrice,
  stepGrid,
} from '../../src/engine/grid';
import {
  flushContext,
  reportedCalibration,
  runConsensus,
  stepAgents,
} from '../../src/engine/agents';
import {
  drawdownGuard,
  executeTrade,
  fractionalKelly,
  seedAlpha,
  varEstimate,
} from '../../src/engine/market';
import {
  applyHeat,
  findLowestHeatRoute,
  ingestFeed,
  leaseShell,
  thermalHeatTarget,
} from '../../src/engine/audit';
import {
  attachTap,
  correlateTaps,
  effectivePurity,
  launchFuzz,
  poisonVendor,
  resolveExploit,
  sampleTaps,
} from '../../src/engine/shadow';

describe('physical grid', () => {
  it('exposes a realistic, symmetric fiber matrix', () => {
    expect(REGION_SPECS).toHaveLength(6);
    expect(fiberLatencyMs('us-east-va', 'eu-central-fra')).toBe(76);
    expect(fiberLatencyMs('eu-central-fra', 'us-east-va')).toBe(76);
    expect(fiberLatencyMs('ap-south-sin', 'sa-east-gru')).toBe(320);
    expect(fiberLatencyMs('us-east-va', 'us-east-va')).toBe(0);
  });

  it('applies a diurnal spot tariff shifted by region', () => {
    const afternoon = spotPrice(5, 'us-east-va', 48, 0.45, 15, 0);
    const night = spotPrice(5, 'us-east-va', 48, 0.45, 3, 0);
    expect(afternoon).toBeGreaterThan(night);
    const reykjavik = spotPrice(5, 'eu-north-rkv', 19, 0.08, 15, 0);
    const tokyo = spotPrice(5, 'ap-east-tyo', 71, 0.4, 15, 0);
    expect(reykjavik).toBeLessThan(tokyo);
    // Same settlement window replays identically.
    expect(spotPrice(5, 'us-east-va', 48, 0.45, 15, 7)).toBe(spotPrice(5, 'us-east-va', 48, 0.45, 15, 8));
  });

  it('throttles FLOPs when thermals exceed cooling headroom', () => {
    const world = createWorld(3);
    const region = world.regions['us-east-va'];
    expect(region).toBeDefined();
    if (!region) return;
    region.coolingKW = 1;
    region.thermalMass = 5;
    for (const pod of region.pods) {
      pod.allocations.push({
        id: `stress-${pod.id}`,
        modelId: 'local/apex-405b-fp8',
        vramGB: pod.vramGB,
        tokPerSec: 18,
        slaId: null,
        agentId: null,
        startedTick: 0,
      });
    }
    const initialTemp = region.tempC;
    for (let i = 0; i < 200; i += 1) {
      world.tick = i;
      stepGrid(world);
    }
    expect(region.tempC).toBeGreaterThan(initialTemp);
    expect(region.tempC).toBeLessThanOrEqual(95);
    expect(region.throttled).toBe(true);
    expect(region.throttleFactor).toBeLessThan(1);
    expect(thermalHeatTarget(world)).toBeGreaterThan(0);
  });
});

describe('agent calibration drift', () => {
  it('decays hidden truth while self-confidence stays high', () => {
    const world = createWorld(3);
    const agent = world.agents[0];
    const vendor = world.lineage.nodes.find((n) => n.id === 'vektorfeed-tier2');
    expect(agent).toBeDefined();
    expect(vendor).toBeDefined();
    if (!agent || !vendor) return;
    vendor.purity = 0.4;
    agent.feedVendorIds = [vendor.id];
    agent.status = 'running';
    const beforeTrue = agent.trueCalibration;
    for (let i = 0; i < 200; i += 1) {
      world.tick = i;
      stepAgents(world);
    }
    expect(agent.trueCalibration).toBeLessThan(beforeTrue - 0.01);
    expect(agent.selfConfidence).toBeGreaterThanOrEqual(agent.trueCalibration);
    expect(agent.contextTokens).toBeGreaterThan(20_000);
  });

  it('measures the gap with multi-replica consensus and quarantines liars', () => {
    const world = createWorld(4);
    const agent = world.agents[0];
    if (!agent) throw new Error('missing agent');
    agent.trueCalibration = 0.3;
    agent.selfConfidence = 0.9;
    const report = runConsensus(world, agent.id, 5);
    expect(report).not.toBeNull();
    if (!report) return;
    expect(report.replicas).toBe(5);
    expect(report.sd).toBeGreaterThan(0);
    expect(report.lowerBound).toBeLessThan(report.mean);
    expect(agent.status).toBe('quarantined');
    expect(agent.selfConfidence).toBeLessThanOrEqual(report.mean + 0.05);
  });

  it('flushes context and prefers fresh consensus over self-report', () => {
    const world = createWorld(4);
    const agent = world.agents[0];
    if (!agent) throw new Error('missing agent');
    agent.status = 'idle';
    const ctxBefore = agent.contextTokens;
    agent.lastConsensus = null;
    expect(reportedCalibration(agent, 10)).toBe(agent.selfConfidence);
    expect(flushContext(world, agent.id)).toBe(true);
    expect(agent.contextTokens).toBeLessThan(ctxBefore);
  });
});

describe('market microstructure', () => {
  it('keeps an uncrossed ladder and fills with real slippage', () => {
    const world = createWorld(11);
    const book = world.books['EQ:AETH'];
    if (!book) throw new Error('missing book');
    expect(book.bids[0]?.price).toBeLessThan(book.asks[0]?.price ?? 0);
    const capitalBefore = world.player.capital;
    const fill = executeTrade(world, { instrument: 'EQ:AETH', side: 'buy', qty: 10, orderKind: 'market' });
    expect(fill).not.toBeNull();
    if (!fill) return;
    expect(fill.filledQty).toBeGreaterThan(0);
    expect(fill.slippageBps).toBeGreaterThanOrEqual(0);
    expect(world.player.capital).toBeLessThan(capitalBefore);
    expect(world.player.positions['EQ:AETH']?.qty).toBeCloseTo(fill.filledQty);
    const sell = executeTrade(world, { instrument: 'EQ:AETH', side: 'sell', qty: fill.filledQty, orderKind: 'market' });
    expect(sell).not.toBeNull();
    expect(world.player.positions['EQ:AETH']).toBeUndefined();
  });

  it('burns alpha with traded notional', () => {
    const world = createWorld(12);
    const book = world.books['EQ:AETH'];
    if (!book) throw new Error('missing book');
    seedAlpha(world, 'EQ:AETH', 0.05);
    expect(book.alpha).toBeCloseTo(0.05);
    executeTrade(world, { instrument: 'EQ:AETH', side: 'buy', qty: 20, orderKind: 'market' });
    expect(book.alpha).toBeLessThan(0.05);
  });

  it('computes Kelly, drawdown and VaR honestly', () => {
    expect(fractionalKelly(0.6, 1, 0.25, 0.2)).toBeCloseTo(0.05);
    expect(fractionalKelly(0.4, 1, 0.25, 0.2)).toBe(0);
    const guard = drawdownGuard(100, 60, 0.35);
    expect(guard.drawdown).toBeCloseTo(0.4);
    expect(guard.blocked).toBe(true);
    expect(varEstimate(1_000_000, 0.02)).toBeCloseTo(32_900, 0);
  });
});

describe('audit, routing and shadow layer', () => {
  it('clamps heat and prefers low-attribution multi-hop routes', () => {
    const world = createWorld(17, 'mature');
    applyHeat(world, 'corporateThreat', 500);
    expect(world.audit.corporateThreat).toBe(100);
    const route = findLowestHeatRoute(world, 'us-east-va', 'eu-central-fra');
    expect(route).not.toBeNull();
    if (!route) return;
    expect(route.hops.length).toBeGreaterThanOrEqual(1);
    expect(route.latencyMs).toBeGreaterThan(0);
    const globalMax = Math.max(...world.relays.map((r) => r.attributionHeat));
    expect(route.attributionHeat).toBeLessThanOrEqual(globalMax);
  });

  it('propagates upstream poison through the lineage DAG', () => {
    const world = createWorld(18);
    const before = effectivePurity(world.lineage).get('aegis-guard') ?? 1;
    expect(poisonVendor(world, 'vektorfeed-tier2', 0.3)).toBe(true);
    const after = effectivePurity(world.lineage).get('aegis-guard') ?? 1;
    expect(after).toBeLessThan(before);
  });

  it('lets honeypot bait poison an agent feed', () => {
    const world = createWorld(19);
    const honeypot = world.audit.honeypots[0];
    const agent = world.agents[0];
    if (!honeypot || !agent) throw new Error('missing honeypot/agent');
    const node = world.lineage.nodes.find((n) => n.id === honeypot.vendorId);
    if (!node) throw new Error('missing vendor node');
    const purityBefore = node.purity;
    expect(ingestFeed(world, honeypot.vendorId, agent.id)).toBe(true);
    expect(honeypot.ingested).toBe(true);
    expect(node.purity).toBeLessThan(purityBefore);
    expect(agent.feedVendorIds).toContain(honeypot.vendorId);
  });

  it('registers shells against capital', () => {
    const world = createWorld(20, 'mature');
    const capital = world.player.capital;
    const shell = leaseShell(world, 'cayman');
    expect(shell).not.toBeNull();
    expect(world.player.capital).toBeLessThan(capital);
    expect(world.audit.shellCompanies.length).toBeGreaterThan(0);
  });

  it('triangulates correlated taps into a hidden cluster', () => {
    const world = createWorld(23);
    const tapped = world.relays.slice(0, 3);
    for (const relay of tapped) {
      relay.compromised = true;
      relay.darkClusterLink = 'pending';
      relay.bandwidthGbps = 400;
      expect(world.taps.length).toBeLessThanOrEqual(3);
    }
    // attachTap lives behind the action dispatcher in practice; call the exported path.
    for (const relay of tapped) attachTap(world, relay.id);
    for (let t = 0; t < 16; t += 1) {
      world.tick = t;
      sampleTaps(world);
    }
    const result = correlateTaps(world);
    expect(result.clusterId).not.toBeNull();
    expect(Object.values(world.regions).some((r) => r.darkFiber && r.revealed)).toBe(true);
  });

  it('discovers and resolves a zero-day', () => {
    const world = createWorld(24);
    const exploit = launchFuzz(world, 'Aegis-Guard-v4.2', 100_000);
    expect(exploit).not.toBeNull();
    if (!exploit) return;
    expect(resolveExploit(world, exploit.id, 'burn')).toBe(true);
    expect(world.flags.globalHotfix).toBe(true);
    expect(exploit.status).toBe('burned');
  });
});
