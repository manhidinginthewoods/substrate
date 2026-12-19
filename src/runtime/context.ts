/**
 * SubstrateContext implementation.
 *
 * Every `ctx.*` member declared in `sdk.d.ts` is backed by a real engine call.
 * Views are defensive copies: scripts can never mutate hidden world state by
 * holding a reference, and hidden state (true calibration, unaudited purity,
 * rival intel) is not exposed.
 */

import { fiberLatencyMs, localHour } from '../engine/grid';
import { MODEL_ZOO, autoPlaceModel, freeVram, placeModel as enginePlaceModel } from '../engine/sla';
import { flushContext, reportedCalibration, runConsensus } from '../engine/agents';
import {
  drawdownGuard,
  executeTrade,
  fractionalKelly,
  markToMarket,
  varEstimate,
} from '../engine/market';
import {
  attachTap as engineAttachTap,
  auditLineage,
  correlateTaps,
  effectivePurity,
  launchFuzz,
  poisonVendor,
  recruitInsider,
  resolveExploit,
} from '../engine/shadow';
import {
  auditVendor,
  findLowestHeatRoute,
  ingestFeed,
  leaseShell,
  peakHeat,
  routeProxy,
  upgradeCooling,
} from '../engine/audit';
import { applyAction } from '../engine/world';
import { pushEvent } from '../engine/log';
import type { EventBus } from './events';
import type { KvStore } from './kv';
import type { Vfs } from './vfs';
import type {
  Agent,
  Exploit,
  HardwarePod,
  ModelAllocation,
  OrderBook,
  RegionState,
  SlaContract,
  TapSample,
  WorldState,
} from '../engine/types';

export interface ContextDeps {
  world: WorldState;
  vfs: Vfs;
  db: KvStore;
  events: EventBus;
  hud: Map<string, SubstrateHudPanel>;
  log: (level: 'info' | 'warn' | 'crit', message: string, data?: Record<string, unknown>) => void;
  scriptPath: string;
}

// ---------------------------------------------------------------------------
// View mappers
// ---------------------------------------------------------------------------

function allocationView(a: ModelAllocation): SubstrateAllocation {
  return {
    id: a.id,
    modelId: a.modelId,
    vramGB: a.vramGB,
    tokPerSec: a.tokPerSec,
    slaId: a.slaId,
    startedTick: a.startedTick,
  };
}

function podView(pod: HardwarePod): SubstratePod {
  return {
    id: pod.id,
    regionId: pod.regionId,
    tier: pod.tier,
    vramGB: pod.vramGB,
    freeVramGB: freeVram(pod),
    tflops: pod.tflops,
    wattsMax: pod.wattsMax,
    online: pod.online,
    allocations: pod.allocations.map(allocationView),
  };
}

function regionView(region: RegionState): SubstrateRegion {
  return {
    id: region.id,
    name: region.name,
    tzOffsetHours: region.tzOffsetHours,
    lat: region.lat,
    lon: region.lon,
    powerPricePerMWh: region.powerPricePerMWh,
    powerDrawKW: region.powerDrawKW,
    utilization: region.utilization,
    tempC: region.tempC,
    ambientC: region.ambientC,
    coolingKW: region.coolingKW,
    throttled: region.throttled,
    throttleFactor: region.throttleFactor,
    darkFiber: region.darkFiber,
    revealed: region.revealed,
    pods: region.pods.map(podView),
  };
}

function slaView(c: SlaContract): SubstrateSla {
  return {
    id: c.id,
    modelId: c.modelId,
    regionId: c.regionId,
    minTokPerSec: c.minTokPerSec,
    maxP99Ms: c.maxP99Ms,
    durationTicks: c.durationTicks,
    postedTick: c.postedTick,
    startedTick: c.startedTick,
    rewardPerHour: c.rewardPerHour,
    breachPenalty: c.breachPenalty,
    status: c.status,
    assignedAllocationId: c.assignedAllocationId,
    compliantTicks: c.compliantTicks,
    breachTicks: c.breachTicks,
    paidOut: c.paidOut,
  };
}

function agentView(world: WorldState, agent: Agent): SubstrateAgent {
  return {
    id: agent.id,
    role: agent.role,
    modelId: agent.modelId,
    status: agent.status,
    selfConfidence: agent.selfConfidence,
    reportedCalibration: reportedCalibration(agent, world.tick),
    contextTokens: agent.contextTokens,
    replicas: agent.replicas,
    quarantinedUntilTick: agent.quarantinedUntilTick,
    lastConsensus: agent.lastConsensus ? { ...agent.lastConsensus } : null,
    feedVendorIds: [...agent.feedVendorIds],
  };
}

function bookView(book: OrderBook): SubstrateBook {
  return {
    instrument: book.instrument,
    bids: book.bids.map((l) => ({ ...l })),
    asks: book.asks.map((l) => ({ ...l })),
    lastPrice: book.lastPrice,
    midPrice: book.midPrice,
    spreadBps: book.spreadBps,
    alpha: book.alpha,
    alphaAgeTicks: book.alphaAgeTicks,
    tradedNotional: book.tradedNotional,
    tickSize: book.tickSize,
  };
}

function exploitView(e: Exploit): SubstrateExploit {
  return {
    id: e.id,
    target: e.target,
    discoveredTick: e.discoveredTick,
    patchClockTicks: e.patchClockTicks,
    payoutHigh: e.payoutHigh,
    payoutStealth: e.payoutStealth,
    auctionPrice: e.auctionPrice,
    status: e.status,
  };
}

function tapSampleView(s: TapSample): SubstrateTapSample {
  return { ...s };
}

// ---------------------------------------------------------------------------
// Context factory
// ---------------------------------------------------------------------------

export function createSubstrateContext(deps: ContextDeps): SubstrateContext {
  const { world, vfs, db, events, hud, log, scriptPath } = deps;

  const visibleRegion = (id: string): RegionState | null => {
    const region = world.regions[id];
    if (!region) return null;
    if (region.darkFiber && !region.revealed) return null;
    return region;
  };

  const mustRegion = (id: string): RegionState => {
    const region = visibleRegion(id);
    if (!region) throw new Error(`Unknown region: ${id}`);
    return region;
  };

  const context: SubstrateContext = {
    get tick() {
      return world.tick;
    },
    seed: world.seed,
    get era() {
      return world.era;
    },
    get capital() {
      return world.player.capital;
    },
    get netPerHour() {
      return world.player.netPerHour;
    },
    get metrics() {
      const m = world.metrics;
      return {
        tick: m.tick,
        capital: m.capital,
        netPerHour: m.netPerHour,
        pflops: m.pflops,
        powerMW: m.powerMW,
        peakHeat: m.peakHeat,
        peakTempC: m.peakTempC,
        activeContracts: m.activeContracts,
      };
    },

    grid: {
      regions() {
        return Object.values(world.regions)
          .filter((r) => !r.darkFiber || r.revealed)
          .map(regionView);
      },
      region(id) {
        const region = visibleRegion(id);
        return region ? regionView(region) : null;
      },
      pods(regionId) {
        if (regionId) {
          const region = visibleRegion(regionId);
          return region ? region.pods.map(podView) : [];
        }
        return Object.values(world.regions)
          .filter((r) => !r.darkFiber || r.revealed)
          .flatMap((r) => r.pods.map(podView));
      },
      powerPrice(regionId) {
        return mustRegion(regionId).powerPricePerMWh;
      },
      temperature(regionId) {
        return mustRegion(regionId).tempC;
      },
      fiberLatency(a, b) {
        return fiberLatencyMs(a, b);
      },
      localHour(regionId) {
        mustRegion(regionId);
        return localHour(world, regionId);
      },
    },

    sla: {
      contracts(status) {
        const all = world.slas;
        return (status ? all.filter((c) => c.status === status) : all).map(slaView);
      },
      models() {
        return [
          ...Object.values(MODEL_ZOO).map((m) => ({
            id: m.id,
            name: m.name,
            vramGB: m.vramGB,
            tokPerSec: m.tokPerSec,
            baseP99Ms: m.baseP99Ms,
            quantization: m.quantization,
          })),
          ...Object.values(world.customModels).map((m) => ({
            id: m.id,
            name: m.name,
            vramGB: m.vramGB,
            tokPerSec: m.tokPerSec,
            baseP99Ms: m.baseP99Ms,
            quantization: m.quantization,
          })),
        ];
      },
      async accept(contractId, allocationId) {
        return applyAction(world, { type: 'accept-sla', contractId, allocationId });
      },
      async placeModel(modelId, options) {
        let regionId = options?.regionId;
        let podId = options?.podId;
        if (!regionId || !podId) {
          const spot = autoPlaceModel(world, modelId);
          if (!spot) return null;
          regionId = spot.regionId;
          podId = spot.podId;
        }
        const allocation = enginePlaceModel(world, modelId, regionId, podId, options?.slaId ?? null);
        return allocation ? allocationView(allocation) : null;
      },
    },

    agents: {
      list() {
        return world.agents.map((a) => agentView(world, a));
      },
      get(id) {
        const agent = world.agents.find((a) => a.id === id);
        return agent ? agentView(world, agent) : null;
      },
      async consensus(id, replicas) {
        const report = runConsensus(world, id, replicas ?? 3);
        return report ? { ...report, outliers: [...report.outliers], quarantined: [...report.quarantined] } : null;
      },
      async flushContext(id) {
        return flushContext(world, id);
      },
      async quarantine(id) {
        return applyAction(world, { type: 'quarantine-agent', agentId: id });
      },
    },

    market: {
      instruments() {
        return Object.values(world.instruments).map((i) => ({
          id: i.id,
          kind: i.kind,
          name: i.name,
          fairValue: i.fairValue,
        }));
      },
      book(instrument) {
        const book = world.books[instrument];
        return book ? bookView(book) : null;
      },
      alpha(instrument) {
        return world.books[instrument]?.alpha ?? 0;
      },
      async trade(instrument, side, qty, options) {
        const fill = executeTrade(world, {
          instrument,
          side,
          qty,
          orderKind: options?.orderKind ?? 'market',
          ...(options?.limitPrice !== undefined ? { limitPrice: options.limitPrice } : {}),
          ...(options?.jitterMs !== undefined ? { jitterMs: options.jitterMs } : {}),
          ...(options?.proxyRoute !== undefined ? { proxyRoute: options.proxyRoute } : {}),
        });
        return fill ? { ...fill } : null;
      },
    },

    risk: {
      fractionalKelly(winProb, netOdds, fraction, maxFraction) {
        return fractionalKelly(winProb, netOdds, fraction, maxFraction);
      },
      varEstimate(notional, sigma, confidence, horizonTicks) {
        return varEstimate(notional, sigma, confidence, horizonTicks);
      },
      drawdownGuard(maxDrawdown) {
        const limit = maxDrawdown ?? world.player.doctrineGuardrails.maxDrawdown;
        return drawdownGuard(world.player.equityPeak, markToMarket(world), limit);
      },
      markToMarket() {
        return markToMarket(world);
      },
    },

    data: {
      lineage() {
        return world.lineage.nodes.map((n) => ({
          id: n.id,
          name: n.name,
          kind: n.kind,
          purity: n.detected ? n.purity : null,
          poisoned: n.detected && n.poisoned,
          detected: n.detected,
        }));
      },
      purity(nodeId) {
        const node = world.lineage.nodes.find((n) => n.id === nodeId);
        if (!node) return null;
        if (!node.detected) return null;
        return effectivePurity(world.lineage).get(nodeId) ?? node.purity;
      },
      async audit() {
        const report = auditLineage(world);
        return {
          flagged: report.flagged.map((f) => ({ ...f })),
          worstNodeId: report.worstNodeId,
          worstPurity: report.worstPurity,
        };
      },
      async ingest(vendorId, agentId) {
        return ingestFeed(world, vendorId, agentId);
      },
      async poison(vendorId, intensity) {
        return poisonVendor(world, vendorId, intensity);
      },
      async quarantine(vendorId) {
        return applyAction(world, { type: 'quarantine-vendor', vendorId });
      },
    },

    tap: {
      relays() {
        return world.relays.map((r) => ({
          id: r.id,
          regionId: r.regionId,
          latencyMs: r.latencyMs,
          attributionHeat: r.attributionHeat,
          bandwidthGbps: r.bandwidthGbps,
          compromised: r.compromised,
          tapped: r.tapped,
        }));
      },
      async attach(relayId) {
        return engineAttachTap(world, relayId);
      },
      async correlate() {
        const result = correlateTaps(world);
        return { clusterId: result.clusterId, relays: [...result.relays], meanCorrelation: result.meanCorrelation };
      },
      samples(relayId) {
        const tap = world.taps.find((t) => t.relayId === relayId);
        return tap ? tap.samples.map(tapSampleView) : [];
      },
    },

    exploit: {
      targets() {
        return ['Aegis-Guard-v4.2', 'Helios-Risk-v7'];
      },
      async fuzz(target, flops) {
        const exploit = launchFuzz(world, target, flops);
        return exploit ? exploitView(exploit) : null;
      },
      open() {
        return world.exploits.filter((e) => e.status === 'open').map(exploitView);
      },
      async resolve(id, mode) {
        return resolveExploit(world, id, mode);
      },
    },

    osint: {
      corps() {
        return Object.values(world.osint).map((c) => ({
          corpId: c.corpId,
          name: c.name,
          insiderAccess: c.insiderAccess,
          employees: c.employees.map((e) => ({ ...e })),
          leakedMemos: [...c.leakedMemos],
        }));
      },
      employees(corpId) {
        return world.osint[corpId]?.employees.map((e) => ({ ...e })) ?? [];
      },
      async recruit(corpId, employeeId) {
        return recruitInsider(world, corpId, employeeId);
      },
      async auditVendor(vendorId) {
        return auditVendor(world, vendorId);
      },
    },

    audit: {
      heat() {
        return {
          gridTelemetry: world.audit.gridTelemetry,
          regulatoryKyc: world.audit.regulatoryKyc,
          corporateThreat: world.audit.corporateThreat,
          peak: peakHeat(world),
        };
      },
      honeypots() {
        return world.audit.honeypots.map((h) => ({
          id: h.id,
          vendorId: h.vendorId,
          label: h.label,
          advertisedPurity: h.advertisedPurity,
          ingested: h.ingested,
          discovered: h.discovered,
        }));
      },
      shells() {
        return world.audit.shellCompanies.map((s) => ({
          id: s.id,
          name: s.name,
          jurisdiction: s.jurisdiction,
          upkeepPerHour: s.upkeepPerHour,
          heatDilution: s.heatDilution,
        }));
      },
      async leaseShell(jurisdiction) {
        const shell = leaseShell(world, jurisdiction);
        return shell
          ? {
              id: shell.id,
              name: shell.name,
              jurisdiction: shell.jurisdiction,
              upkeepPerHour: shell.upkeepPerHour,
              heatDilution: shell.heatDilution,
            }
          : null;
      },
      async upgradeCooling(regionId, kw, costUsd) {
        return upgradeCooling(world, regionId, kw, costUsd);
      },
    },

    net: {
      findLowestHeatRoute(from, to) {
        const route = findLowestHeatRoute(world, from, to);
        return route ? { ...route, hops: [...route.hops] } : null;
      },
      async route(from, to) {
        const route = routeProxy(world, from, to);
        return route ? { ...route, hops: [...route.hops] } : null;
      },
    },

    comms: {
      rivals() {
        return Object.values(world.rivals)
          .filter((r) => r.revealed)
          .map((r) => ({
            id: r.id,
            name: r.name,
            hidden: r.hidden,
            revealed: r.revealed,
            aggression: r.aggression,
            capital: r.capital,
            footprint: r.footprint,
            lastAction: r.lastAction,
            lastActionTick: r.lastActionTick,
          }));
      },
      async message(rivalId, body) {
        const rival = world.rivals[rivalId];
        if (!rival || (rival.hidden && !rival.revealed)) return false;
        rival.lastAction = `diplomatic message: ${body.slice(0, 48)}`;
        rival.lastActionTick = world.tick;
        pushEvent(world, 'WORLD_LORE', 'info', `Diplomatic message to ${rival.name}: ${body.slice(0, 60)}`, [rivalId]);
        return true;
      },
      async broadcastEcho() {
        if (!world.flags.echoHandshakeAvailable) return false;
        world.flags.echoDecoded = true;
        pushEvent(world, 'DARK_FIBER', 'crit', 'ECHO-0 handshake broadcast accepted', ['echo-0']);
        return true;
      },
    },

    repo: {
      read(path) {
        return vfs.read(path);
      },
      async write(path, content) {
        vfs.write(path, content, world.tick);
      },
      list(prefix) {
        return vfs.list(prefix);
      },
    },

    db: {
      get(key) {
        return db.get(key);
      },
      async set(key, value) {
        await db.set(key, value);
      },
      async delete(key) {
        return db.delete(key);
      },
      keys(prefix) {
        return db.keys(prefix);
      },
    },

    events: {
      on(event, handler) {
        return events.on(event, handler);
      },
      once(event, handler) {
        return events.once(event, handler);
      },
      async emit(event, payload) {
        await events.emit(event, payload);
      },
    },

    hud: {
      panel(id, spec) {
        hud.set(id, { ...spec });
      },
      update(id, data) {
        const panel = hud.get(id);
        if (!panel) throw new Error(`HUD panel not registered: ${id}`);
        hud.set(id, { ...panel, data });
      },
    },

    log: {
      info(message, data) {
        log('info', message, data);
      },
      warn(message, data) {
        log('warn', message, data);
      },
      crit(message, data) {
        log('crit', message, data);
      },
    },

    sleep(ms) {
      const clamped = Math.max(0, Math.min(250, ms));
      return new Promise<void>((resolve) => {
        setTimeout(resolve, clamped);
      });
    },
  };

  // The script path is carried on the object for diagnostics without
  // polluting the public SDK surface.
  Object.defineProperty(context, '__scriptPath', { value: scriptPath, enumerable: false });
  return context;
}
