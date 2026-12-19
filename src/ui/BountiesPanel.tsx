/**
 * BountiesPanel - live progress for the eight auto-verified contracts.
 */

import { bountyProgress } from '../engine/bounties';
import { useSubstrate } from './store';
import { fmtMoney } from './format';

export function BountiesPanel() {
  const world = useSubstrate((s) => s.world);
  // Nested world state mutates in place; revision drives re-renders.
  const revision = useSubstrate((s) => s.revision);
  const rows = bountyProgress(world);
  const done = rows.filter((row) => row.completed).length;

  return (
    <div data-revision={revision} className="space-y-1.5">
      <div className="flex items-center justify-between">
        <span className="hud-label">BOUNTIES</span>
        <span className="text-[9px] text-slate-600">
          {done}/{rows.length}
        </span>
      </div>
      {rows.map((row) => (
        <div
          key={row.id}
          className={`rounded-sm border p-1.5 ${row.completed ? 'border-emerald/40' : 'border-hairline'}`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className={`text-[10px] ${row.completed ? 'text-emerald' : 'text-slate-300'}`}>
              {row.title}
            </span>
            <span className="text-[8.5px] text-slate-600">{fmtMoney(row.rewardCapital)}</span>
          </div>
          <p className="mt-0.5 text-[9px] leading-relaxed text-slate-500">{row.description}</p>
          <div className="mt-1 flex items-center gap-2">
            <div className="h-[3px] flex-1 overflow-hidden rounded-full bg-hairline">
              <div
                className={`h-full rounded-full ${row.completed ? 'bg-emerald' : 'bg-phosphor'}`}
                style={{ width: `${(row.progress * 100).toFixed(1)}%` }}
              />
            </div>
            <span className="text-[8.5px] tabular-nums text-slate-500">
              {row.current}/{row.target} {row.unit}
            </span>
          </div>
        </div>
      ))}
    </div>
  );
}
