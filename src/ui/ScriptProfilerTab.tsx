/**
 * ScriptProfilerTab - per-script flamegraph rows and a filterable ctx.log
 * console, fed by the sandbox worker through the store.
 */

import { useState } from 'react';
import { useSubstrate } from './store';
import type { SandboxLogEntry } from '../runtime/sandbox';

const LEVELS = ['ALL', 'INFO', 'WARN', 'CRIT', 'ERROR'] as const;
type LevelFilter = (typeof LEVELS)[number];

function levelTone(level: SandboxLogEntry['level']): string {
  if (level === 'crit' || level === 'error') return 'text-crimson';
  if (level === 'warn') return 'text-amber';
  return 'text-slate-400';
}

function levelMatches(level: SandboxLogEntry['level'], filter: LevelFilter): boolean {
  if (filter === 'ALL') return true;
  if (filter === 'INFO') return level === 'info';
  if (filter === 'WARN') return level === 'warn';
  if (filter === 'CRIT') return level === 'crit';
  return level === 'error';
}

export function ScriptProfilerTab() {
  const profiles = useSubstrate((s) => s.scriptProfiles);
  const logs = useSubstrate((s) => s.scriptLogs);
  const clearScriptLogs = useSubstrate((s) => s.clearScriptLogs);
  const [level, setLevel] = useState<LevelFilter>('ALL');
  const [pathFilter, setPathFilter] = useState('');

  const visibleLogs = logs.filter(
    (entry) =>
      levelMatches(entry.level, level) &&
      (pathFilter.trim().length === 0 || entry.script.includes(pathFilter.trim())),
  );
  const maxDuration = Math.max(1, ...profiles.map((row) => row.durationMs));

  return (
    <div className="flex h-full min-h-0 flex-col overflow-y-auto p-2">
      <section className="space-y-1">
        <div className="flex items-center justify-between">
          <span className="hud-label">SCRIPT PROFILES</span>
          <span className="text-[9px] text-slate-600">{profiles.length} scripts</span>
        </div>
        {profiles.length === 0 ? (
          <p className="text-[10px] text-slate-500">no execution spans yet - run a tick</p>
        ) : (
          profiles.map((row) => (
            <div key={row.script} className="rounded-sm border border-hairline p-1.5">
              <div className="flex items-center justify-between gap-2 text-[10px]">
                <span className="truncate text-slate-300">{row.script}</span>
                <span className="shrink-0 tabular-nums text-phosphor">{row.durationMs.toFixed(2)}ms</span>
              </div>
              <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-hairline">
                <div
                  className="h-full rounded-full bg-phosphor/80"
                  style={{ width: `${((row.durationMs / maxDuration) * 100).toFixed(1)}%` }}
                />
              </div>
              <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-[8.5px] text-slate-500">
                <span>{row.spans} spans</span>
                <span>{row.flops.toFixed(1)} FLOPs</span>
                <span>{row.peakVramGB.toFixed(1)} GB VRAM</span>
                <span className={row.roiPerHour < 0 ? 'text-crimson' : 'text-emerald'}>
                  ROI ${row.roiPerHour.toFixed(2)}/hr
                </span>
                <span>$/hr per MW {(row.roiPerHour / 1).toFixed(2)}</span>
              </div>
            </div>
          ))
        )}
      </section>

      <section className="mt-3 flex min-h-0 flex-1 flex-col">
        <div className="flex flex-wrap items-center gap-1">
          <span className="hud-label mr-1">CTX.LOG CONSOLE</span>
          {LEVELS.map((entry) => (
            <button
              key={entry}
              type="button"
              aria-pressed={level === entry}
              onClick={() => setLevel(entry)}
              className={`btn px-1.5 py-0 text-[8px] ${level === entry ? 'border-phosphor/60 text-phosphor' : ''}`}
            >
              {entry}
            </button>
          ))}
          <input
            aria-label="Filter logs by script path"
            value={pathFilter}
            onChange={(event) => setPathFilter(event.target.value)}
            placeholder="/scripts/…"
            className="min-w-24 flex-1 rounded-sm border border-hairline bg-obsidian px-1.5 py-0.5 font-mono text-[9px] text-slate-300 outline-none focus:border-phosphor/50"
          />
          <button type="button" className="btn px-1.5 py-0 text-[8px]" onClick={clearScriptLogs}>
            CLEAR
          </button>
        </div>

        <div className="mt-1 min-h-0 flex-1 overflow-y-auto rounded-sm border border-hairline bg-obsidian/60 p-1 font-mono text-[9px] leading-relaxed">
          {visibleLogs.length === 0 ? (
            <p className="p-1 text-slate-600">no matching log lines</p>
          ) : (
            visibleLogs.map((entry, index) => (
              <div key={`${entry.tick}-${index}`} className="flex gap-1.5">
                <span className="shrink-0 text-slate-600">t{entry.tick}</span>
                <span className={`shrink-0 uppercase ${levelTone(entry.level)}`}>{entry.level}</span>
                <span className="shrink-0 text-slate-600">{entry.script}</span>
                <span className="min-w-0 break-words text-slate-300">{entry.message}</span>
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  );
}
