/**
 * Shadow Ops - the hidden engine, surfaced.
 *
 * Lineage DAG with audit/quarantine, fiber taps with live Pearson
 * triangulation, the zero-day fuzzer with patch clocks, and corporate OSINT.
 * Every button dispatches a real PlayerAction through the sandbox client.
 */

import { useState } from 'react';
import { useSubstrate } from './store';
import { bypassProbability, effectivePurity, tapCorrelations } from '../engine/shadow';
import { fmtPct, fmtTokens } from './format';
import type { LineageNodeKind } from '../engine/types';

export interface ShadowOpsPanelProps {
  open: boolean;
  onClose: () => void;
}

const DEPTH: Record<LineageNodeKind, number> = { vendor: 0, broker: 1, trainer: 2, model: 3 };
const CORRELATION_THRESHOLD = 0.75;

export function ShadowOpsPanel({ open, onClose }: ShadowOpsPanelProps) {
  const world = useSubstrate((s) => s.world);
  const revision = useSubstrate((s) => s.revision);
  const execAction = useSubstrate((s) => s.execAction);
  const [fuzzTarget, setFuzzTarget] = useState('Aegis-Guard-v4.2');
  const [fuzzFlops, setFuzzFlops] = useState(1_200);
  const [status, setStatus] = useState<string | null>(null);

  if (!open) return null;

  const purity = effectivePurity(world.lineage);
  const correlations = tapCorrelations(world);
  const clusters = Object.values(world.regions).filter((region) => region.darkFiber);
  const revealed = clusters.filter((region) => region.revealed).length;
  const openExploits = world.exploits.filter((exploit) => exploit.status === 'open');
  const probability = bypassProbability(fuzzTarget, fuzzFlops);

  const positions = new Map<string, { x: number; y: number }>();
  const rows: Record<number, number> = {};
  for (const node of world.lineage.nodes) {
    const depth = DEPTH[node.kind];
    const row = rows[depth] ?? 0;
    rows[depth] = row + 1;
    positions.set(node.id, { x: 70 + depth * 220, y: 34 + row * 52 });
  }
  const svgHeight = Math.max(120, Math.max(...Object.values(rows)) * 52 + 50);

  const run = async (label: string, action: () => Promise<boolean>): Promise<void> => {
    const ok = await action();
    setStatus(ok ? label : `${label} failed`);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Shadow ops"
        className="panel flex max-h-[92vh] w-full max-w-5xl flex-col"
      >
        <div className="panel-header">
          <span>SHADOW OPS · LINEAGE · FIBER · FUZZ · OSINT</span>
          <button type="button" className="btn px-2 py-0.5" aria-label="Close shadow ops" onClick={onClose}>
            ✕
          </button>
        </div>

        <div data-revision={revision} className="min-h-0 flex-1 space-y-4 overflow-y-auto p-3">
          {status ? <p className="text-[10px] text-phosphor">{status}</p> : null}

          <section className="space-y-1">
            <div className="flex items-center justify-between">
              <span className="hud-label">SUPPLY-CHAIN LINEAGE DAG</span>
              <span className="text-[9px] text-slate-600">
                {world.lineage.nodes.filter((n) => n.detected).length}/{world.lineage.nodes.length} audited
              </span>
            </div>
            <svg
              viewBox={`0 0 920 ${svgHeight}`}
              className="w-full rounded border border-hairline bg-obsidian/60"
              role="img"
              aria-label="lineage graph"
            >
              {world.lineage.edges.map((edge) => {
                const from = positions.get(edge.from);
                const to = positions.get(edge.to);
                if (!from || !to) return null;
                const source = world.lineage.nodes.find((n) => n.id === edge.from);
                const target = world.lineage.nodes.find((n) => n.id === edge.to);
                const contaminated =
                  (source?.detected && (purity.get(edge.from) ?? 1) < 0.85) ||
                  (target?.detected && (purity.get(edge.to) ?? 1) < 0.85);
                return (
                  <path
                    key={`${edge.from}-${edge.to}`}
                    d={`M ${from.x + 150} ${from.y + 17} C ${from.x + 185} ${from.y + 17}, ${to.x - 35} ${to.y + 17}, ${to.x} ${to.y + 17}`}
                    fill="none"
                    stroke={contaminated ? '#ef4444' : '#334155'}
                    strokeWidth={contaminated ? 1.6 : 1}
                    strokeDasharray={contaminated ? '4 3' : undefined}
                  />
                );
              })}
              {world.lineage.nodes.map((node) => {
                const position = positions.get(node.id);
                if (!position) return null;
                const value = purity.get(node.id) ?? node.purity;
                const flagged = node.detected && value < 0.85;
                return (
                  <g key={node.id}>
                    <rect
                      x={position.x}
                      y={position.y}
                      width={150}
                      height={34}
                      rx={3}
                      fill={flagged ? 'rgba(239,68,68,0.10)' : 'rgba(13,17,23,0.95)'}
                      stroke={flagged ? '#ef4444' : node.detected ? '#10b981' : '#1f2937'}
                    />
                    <text x={position.x + 8} y={position.y + 14} fontSize={9} fill={flagged ? '#fca5a5' : '#cbd5e1'}>
                      {node.name.length > 22 ? `${node.name.slice(0, 21)}…` : node.name}
                    </text>
                    <text x={position.x + 8} y={position.y + 26} fontSize={8} fill="#64748b">
                      {node.detected ? `${(value * 100).toFixed(1)}% purity` : 'unaudited'}
                    </text>
                  </g>
                );
              })}
            </svg>

            <div className="grid gap-1 sm:grid-cols-2">
              {world.lineage.nodes
                .filter((node) => node.kind === 'vendor' || node.kind === 'broker')
                .map((node) => (
                  <div key={node.id} className="flex items-center justify-between gap-1 rounded-sm border border-hairline px-1.5 py-1">
                    <span className="truncate text-[9.5px] text-slate-400">{node.name}</span>
                    <span className="flex shrink-0 gap-1">
                      <button
                        type="button"
                        className="btn px-1 py-0 text-[8.5px]"
                        onClick={() => void run(`audited ${node.id}`, () => execAction({ type: 'audit-vendor', vendorId: node.id }))}
                      >
                        AUDIT
                      </button>
                      <button
                        type="button"
                        className="btn btn-danger px-1 py-0 text-[8.5px]"
                        onClick={() => void run(`quarantined ${node.id}`, () => execAction({ type: 'quarantine-vendor', vendorId: node.id }))}
                      >
                        QUARANTINE
                      </button>
                    </span>
                  </div>
                ))}
            </div>
          </section>

          <section className="space-y-1">
            <div className="flex items-center justify-between">
              <span className="hud-label">FIBER TAPS · TRIANGULATION MATRIX</span>
              <span className="flex items-center gap-2 text-[9px]">
                <span className={revealed > 0 ? 'text-emerald' : 'text-slate-600'}>
                  DARK CLUSTERS {revealed}/{clusters.length}
                </span>
                <button
                  type="button"
                  className="btn px-1.5 py-0 text-[8.5px]"
                  onClick={() => void run('correlated taps', () => execAction({ type: 'correlate-taps' }))}
                >
                  CORRELATE
                </button>
              </span>
            </div>
            <div className="grid gap-1 sm:grid-cols-2">
              {world.relays.map((relay) => (
                <div key={relay.id} className="flex items-center justify-between gap-1 rounded-sm border border-hairline px-1.5 py-1">
                  <span className="truncate text-[9px] text-slate-400">
                    {relay.id} · {relay.regionId} · heat {relay.attributionHeat.toFixed(0)}
                  </span>
                  <span className="flex shrink-0 items-center gap-1">
                    {relay.tapped ? <span className="tag text-amber">TAPPED</span> : null}
                    <button
                      type="button"
                      className="btn px-1 py-0 text-[8.5px]"
                      disabled={relay.tapped || !relay.compromised}
                      onClick={() => void run(`tapped ${relay.id}`, () => execAction({ type: 'tap-relay', relayId: relay.id }))}
                    >
                      TAP
                    </button>
                  </span>
                </div>
              ))}
            </div>
            <div className="rounded-sm border border-hairline p-1.5">
              <div className="hud-label mb-1">PAIRWISE PEARSON r · threshold {CORRELATION_THRESHOLD}</div>
              {correlations.length === 0 ? (
                <p className="text-[9px] text-slate-500">tap at least two relays to correlate</p>
              ) : (
                correlations.slice(0, 6).map((pair) => (
                  <div key={`${pair.a}-${pair.b}`} className="flex items-center gap-2 text-[9px]">
                    <span className="w-56 shrink-0 truncate text-slate-500">
                      {pair.a} ↔ {pair.b}
                    </span>
                    <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-hairline">
                      <div
                        className={`h-full rounded-full ${pair.r > CORRELATION_THRESHOLD ? 'bg-emerald' : 'bg-amber'}`}
                        style={{ width: `${Math.max(0, Math.min(1, pair.r)) * 100}%` }}
                      />
                    </div>
                    <span className={`w-12 text-right tabular-nums ${pair.r > CORRELATION_THRESHOLD ? 'text-emerald' : 'text-slate-400'}`}>
                      {pair.r.toFixed(2)}
                    </span>
                  </div>
                ))
              )}
            </div>
          </section>

          <section className="space-y-1">
            <span className="hud-label">ZERO-DAY FUZZER</span>
            <div className="flex flex-wrap items-center gap-1">
              <select
                aria-label="Fuzz target"
                value={fuzzTarget}
                onChange={(event) => setFuzzTarget(event.target.value)}
                className="rounded-sm border border-hairline bg-obsidian px-1.5 py-1 text-[10px] text-slate-300"
              >
                <option value="Aegis-Guard-v4.2">Aegis-Guard-v4.2</option>
                <option value="Helios-Risk-v7">Helios-Risk-v7</option>
              </select>
              <input
                aria-label="Fuzz FLOPs"
                type="range"
                min={100}
                max={5_000}
                step={100}
                value={fuzzFlops}
                onChange={(event) => setFuzzFlops(Number(event.target.value))}
                className="min-w-32 flex-1 accent-phosphor"
              />
              <span className="w-24 text-right text-[10px] tabular-nums text-phosphor">
                P {fmtPct(probability, 1)}
              </span>
              <button
                type="button"
                className="btn px-2 py-0.5 text-[9px]"
                onClick={() =>
                  void run(`fuzz launched · ${fuzzFlops} PFLOP-min`, () =>
                    execAction({ type: 'fuzz', target: fuzzTarget, flops: fuzzFlops }),
                  )
                }
              >
                FUZZ
              </button>
            </div>
            {openExploits.length === 0 ? (
              <p className="text-[9px] text-slate-500">no open bypasses</p>
            ) : (
              openExploits.map((exploit) => (
                <div key={exploit.id} className="space-y-0.5">
                  <div className="flex justify-between text-[9px] text-slate-400">
                    <span>{exploit.id} · {exploit.target}</span>
                    <span className="text-amber">{exploit.patchClockTicks}t to patch</span>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-hairline">
                    <div
                      className="h-full rounded-full bg-amber"
                      style={{ width: `${Math.max(0, Math.min(1, exploit.patchClockTicks / 240)) * 100}%` }}
                    />
                  </div>
                </div>
              ))
            )}
          </section>

          <section className="space-y-1">
            <span className="hud-label">CORPORATE OSINT · CONTACTS</span>
            {Object.values(world.osint).map((corp) => (
              <div key={corp.corpId} className="rounded-sm border border-hairline p-1.5">
                <div className="flex items-center justify-between text-[10px]">
                  <span className="text-slate-300">{corp.name}</span>
                  <span className="text-[8.5px] text-slate-600">insider access {corp.insiderAccess}</span>
                </div>
                <div className="mt-1 grid gap-1 sm:grid-cols-2">
                  {corp.employees.map((employee) => (
                    <div key={employee.id} className="flex items-center justify-between gap-1 text-[9px] text-slate-500">
                      <span className="truncate">
                        {employee.name} · {employee.role} · CL{employee.clearance}
                      </span>
                      <button
                        type="button"
                        className="btn px-1 py-0 text-[8px]"
                        disabled={employee.recruited}
                        onClick={() =>
                          void run(`approached ${employee.id}`, () =>
                            execAction({ type: 'recruit-insider', corpId: corp.corpId, employeeId: employee.id }),
                          )
                        }
                      >
                        {employee.recruited ? 'OWNED' : 'RECRUIT'}
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </section>

          <p className="text-[9px] text-slate-600">
            Ledger footprint: {fmtTokens(world.ledger.targetTokens)} tokens · {world.lineage.nodes.length} lineage
            nodes · {world.relays.length} relays
          </p>
        </div>
      </div>
    </div>
  );
}
