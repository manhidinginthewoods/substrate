/**
 * EventTicker - slim live alert strip.
 *
 * Reads high-signal events from the engine's bounded event log plus a few
 * derived alerts (heat ceiling, Kestrel profiling, ECHO fragments). Clicking
 * an alert either focuses its region or opens the World Ledger at the
 * equivalent point in simulated time.
 */

import type { LedgerEvent, WorldState } from '../engine/types';
import { useSubstrate } from './store';

export interface TickerAlert {
  id: string;
  kind: string;
  severity: 'info' | 'warn' | 'crit';
  message: string;
  tick: number;
  regionId?: string;
  tokenOffset?: number;
}

const INTERESTING = /(throttl|cooling|thermal|breach|kestrel|cadence|front-run|echo|checksum|honeypot|quarantin)/i;

function regionRef(world: WorldState, event: LedgerEvent): string | undefined {
  return event.refs.find((ref) => world.regions[ref] !== undefined);
}

/** Pure derivation, exported for tests and reuse. Newest first, deduped. */
export function deriveAlerts(world: WorldState): TickerAlert[] {
  const alerts: TickerAlert[] = [];
  const maxTick = Math.max(1, world.tick);
  for (const event of world.events.slice(-80)) {
    const interesting =
      event.severity === 'warn' || event.severity === 'crit' || INTERESTING.test(event.message);
    if (!interesting) continue;
    const regionId = regionRef(world, event);
    alerts.push({
      id: `ev-${event.seq}`,
      kind: event.stream,
      severity: event.severity === 'crit' ? 'crit' : event.severity === 'warn' ? 'warn' : 'info',
      message: event.message,
      tick: event.tick,
      ...(regionId ? { regionId } : {}),
      tokenOffset: Math.round((event.tick / maxTick) * world.ledger.targetTokens),
    });
  }

  if (world.metrics.peakHeat > 80) {
    alerts.push({
      id: 'heat-ceiling',
      kind: 'AUDIT',
      severity: 'crit',
      message: `Audit heat ${world.metrics.peakHeat.toFixed(0)}/100 · enforcement threshold near`,
      tick: world.tick,
      tokenOffset: Math.round(world.ledger.targetTokens * 0.9),
    });
  }
  const kestrel = world.rivals.kestrel;
  const frontRun = kestrel?.intel.frontRunBps ?? 0;
  if (kestrel?.revealed && frontRun > 3) {
    alerts.push({
      id: 'kestrel-frontrun',
      kind: 'KESTREL',
      severity: 'warn',
      message: `Cadence profiled · front-run edge ${frontRun.toFixed(1)}bps`,
      tick: world.tick,
      tokenOffset: Math.round(world.ledger.targetTokens * 0.62),
    });
  }
  const echo = world.rivals['echo-0']?.echoFragments ?? 0;
  if (echo > 0) {
    alerts.push({
      id: 'echo-fragment',
      kind: 'ECHO-0',
      severity: 'info',
      message: `Signal fragment ${echo}/5 assembled`,
      tick: world.tick,
    });
  }

  const seen = new Set<string>();
  return alerts
    .reverse()
    .filter((alert) => {
      if (seen.has(alert.message)) return false;
      seen.add(alert.message);
      return true;
    })
    .slice(0, 8);
}

function tone(severity: TickerAlert['severity']): string {
  if (severity === 'crit') return 'border-crimson/50 text-crimson';
  if (severity === 'warn') return 'border-amber/50 text-amber';
  return 'border-phosphor/40 text-phosphor';
}

export function EventTicker() {
  const world = useSubstrate((s) => s.world);
  const revision = useSubstrate((s) => s.revision);
  const selectRegion = useSubstrate((s) => s.selectRegion);
  const openLedger = useSubstrate((s) => s.openLedger);
  const alerts = deriveAlerts(world);

  return (
    <div
      data-revision={revision}
      aria-label="Live event ticker"
      className="flex items-center gap-2 overflow-x-auto whitespace-nowrap border-b border-hairline bg-slate-raised/60 px-2 py-1"
    >
      <span className="hud-label shrink-0 text-phosphor/70">LIVE</span>
      {alerts.length === 0 ? (
        <span className="text-[10px] text-slate-500">no high-signal events</span>
      ) : null}
      {alerts.map((alert) => (
        <button
          key={alert.id}
          type="button"
          onClick={() => {
            if (alert.regionId) selectRegion(alert.regionId);
            else openLedger(alert.tokenOffset ?? 0);
          }}
          className="flex shrink-0 items-center gap-1.5 rounded-sm border border-hairline px-1.5 py-0.5 text-left transition-colors hover:border-phosphor/50"
          title={alert.regionId ? `focus ${alert.regionId}` : 'open ledger'}
        >
          <span className={`tag ${tone(alert.severity)}`}>{alert.kind}</span>
          <span className="max-w-[340px] truncate text-[10px] text-slate-300">{alert.message}</span>
          <span className="text-[9px] text-slate-600">t{alert.tick}</span>
        </button>
      ))}
    </div>
  );
}
