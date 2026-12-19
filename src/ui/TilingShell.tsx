/**
 * Tmux-style cyberdeck shell: resizable split panes plus workspace presets.
 *
 * `Split` is a binary, flex-basis layout with a 4px draggable gutter
 * (pointer drag, arrow-key resize, double-click reset). `TilingShell` maps a
 * workspace id onto a nested tree of splits so every region stays mounted in
 * every workspace.
 */

import { useRef, useState } from 'react';
import type {
  KeyboardEvent as ReactKeyboardEvent,
  PointerEvent as ReactPointerEvent,
  ReactElement,
  ReactNode,
} from 'react';
import { useSubstrate } from './store';

export type WorkspaceId = 'command' | 'forensics' | 'simlab';

export interface TilingRegions {
  topology: ReactNode;
  market: ReactNode;
  architect: ReactNode;
  editor: ReactNode;
  simlab: ReactNode;
  hud: ReactNode;
  terminal: ReactNode;
}

export interface TilingShellProps {
  workspace: WorkspaceId;
  onWorkspaceChange: (id: WorkspaceId) => void;
  regions: TilingRegions;
  /** Optional chrome actions rendered in the header strip. */
  actions?: ReactNode;
}

interface SplitProps {
  orientation: 'horizontal' | 'vertical';
  initialRatio: number;
  first: ReactNode;
  second: ReactNode;
  minRatio?: number;
  className?: string;
}

const KEY_STEP = 0.02;

function clamp(value: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, value));
}

export function Split({
  orientation,
  initialRatio,
  first,
  second,
  minRatio,
  className,
}: SplitProps): ReactElement {
  const [ratio, setRatio] = useState(initialRatio);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef(false);

  const horizontal = orientation === 'horizontal';
  const min = minRatio ?? 0.15;
  const max = 1 - min;

  function handlePointerDown(event: ReactPointerEvent<HTMLDivElement>): void {
    event.preventDefault();
    draggingRef.current = true;
    event.currentTarget.focus();
    if (typeof event.currentTarget.setPointerCapture === 'function') {
      try {
        event.currentTarget.setPointerCapture(event.pointerId);
      } catch {
        // Pointer capture is unavailable in some environments (e.g. jsdom).
      }
    }
  }

  function handlePointerMove(event: ReactPointerEvent<HTMLDivElement>): void {
    if (!draggingRef.current) return;
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return;
    const size = horizontal ? rect.width : rect.height;
    if (size <= 0) return;
    const offset = horizontal ? event.clientX - rect.left : event.clientY - rect.top;
    setRatio(clamp(offset / size, min, max));
  }

  function handlePointerUp(event: ReactPointerEvent<HTMLDivElement>): void {
    draggingRef.current = false;
    if (typeof event.currentTarget.releasePointerCapture === 'function') {
      try {
        event.currentTarget.releasePointerCapture(event.pointerId);
      } catch {
        // Ignore environments without pointer capture.
      }
    }
  }

  function handleKeyDown(event: ReactKeyboardEvent<HTMLDivElement>): void {
    let next: number;
    if (horizontal) {
      if (event.key === 'ArrowLeft') next = ratio - KEY_STEP;
      else if (event.key === 'ArrowRight') next = ratio + KEY_STEP;
      else return;
    } else {
      if (event.key === 'ArrowUp') next = ratio - KEY_STEP;
      else if (event.key === 'ArrowDown') next = ratio + KEY_STEP;
      else return;
    }
    event.preventDefault();
    setRatio(clamp(next, min, max));
  }

  const gutterClass = horizontal ? 'w-1 cursor-col-resize' : 'h-1 cursor-row-resize';

  return (
    <div
      ref={containerRef}
      className={`flex h-full w-full min-h-0 min-w-0 ${horizontal ? 'flex-row' : 'flex-col'} ${
        className ?? ''
      }`}
    >
      <div
        className="min-h-0 min-w-0 overflow-hidden"
        style={{ flexGrow: 0, flexShrink: 1, flexBasis: `${ratio * 100}%` }}
      >
        {first}
      </div>
      <div
        role="separator"
        aria-orientation={horizontal ? 'vertical' : 'horizontal'}
        aria-label={`Resize ${orientation} panes`}
        aria-valuemin={Math.round(min * 100)}
        aria-valuemax={Math.round(max * 100)}
        aria-valuenow={Math.round(ratio * 100)}
        tabIndex={0}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onKeyDown={handleKeyDown}
        onDoubleClick={() => setRatio(initialRatio)}
        className={`shrink-0 touch-none bg-hairline transition-colors hover:bg-phosphor/60 focus-visible:bg-phosphor focus-visible:outline-none ${gutterClass}`}
      />
      <div
        className="min-h-0 min-w-0 overflow-hidden"
        style={{ flexGrow: 1, flexShrink: 1, flexBasis: `${(1 - ratio) * 100}%` }}
      >
        {second}
      </div>
    </div>
  );
}

const WORKSPACE_TABS: ReadonlyArray<{ id: WorkspaceId; label: string }> = [
  { id: 'command', label: 'COMMAND DECK' },
  { id: 'forensics', label: 'FORENSICS' },
  { id: 'simlab', label: 'SIM-LAB' },
];

function commandLayout(regions: TilingRegions): ReactElement {
  return (
    <Split
      orientation="vertical"
      initialRatio={0.78}
      first={
        <Split
          orientation="horizontal"
          initialRatio={0.26}
          first={
            <Split
              orientation="vertical"
              initialRatio={0.55}
              first={regions.topology}
              second={regions.market}
            />
          }
          second={
            <Split
              orientation="horizontal"
              initialRatio={0.62}
              first={
                <Split
                  orientation="vertical"
                  initialRatio={0.58}
                  first={regions.architect}
                  second={regions.editor}
                />
              }
              second={
                <Split
                  orientation="vertical"
                  initialRatio={0.5}
                  first={regions.hud}
                  second={regions.simlab}
                />
              }
            />
          }
        />
      }
      second={regions.terminal}
    />
  );
}

function forensicsLayout(regions: TilingRegions): ReactElement {
  return (
    <Split
      orientation="vertical"
      initialRatio={0.82}
      first={
        <Split
          orientation="horizontal"
          initialRatio={0.32}
          first={
            <Split
              orientation="vertical"
              initialRatio={0.4}
              first={regions.topology}
              second={
                <Split
                  orientation="vertical"
                  initialRatio={0.5}
                  first={regions.market}
                  second={regions.hud}
                />
              }
            />
          }
          second={
            <Split
              orientation="horizontal"
              initialRatio={0.65}
              first={regions.architect}
              second={
                <Split
                  orientation="vertical"
                  initialRatio={0.6}
                  first={regions.editor}
                  second={regions.simlab}
                />
              }
            />
          }
        />
      }
      second={regions.terminal}
    />
  );
}

function simlabLayout(regions: TilingRegions): ReactElement {
  return (
    <Split
      orientation="vertical"
      initialRatio={0.8}
      first={
        <Split
          orientation="horizontal"
          initialRatio={0.4}
          first={
            <Split
              orientation="vertical"
              initialRatio={0.7}
              first={regions.simlab}
              second={regions.topology}
            />
          }
          second={
            <Split
              orientation="vertical"
              initialRatio={0.4}
              first={regions.hud}
              second={
                <Split
                  orientation="vertical"
                  initialRatio={0.5}
                  first={regions.architect}
                  second={
                    <Split
                      orientation="vertical"
                      initialRatio={0.5}
                      first={regions.editor}
                      second={regions.market}
                    />
                  }
                />
              }
            />
          }
        />
      }
      second={regions.terminal}
    />
  );
}

const LAYOUTS: Record<WorkspaceId, (regions: TilingRegions) => ReactElement> = {
  command: commandLayout,
  forensics: forensicsLayout,
  simlab: simlabLayout,
};

export function TilingShell({ workspace, onWorkspaceChange, regions, actions }: TilingShellProps): ReactElement {
  const tick = useSubstrate((state) => state.world.tick);

  function handleKeyDown(event: ReactKeyboardEvent<HTMLDivElement>): void {
    const target = event.target;
    if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) return;
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    const next: WorkspaceId | null =
      event.key === '1'
        ? 'command'
        : event.key === '2'
          ? 'forensics'
          : event.key === '3'
            ? 'simlab'
            : null;
    if (!next) return;
    event.preventDefault();
    onWorkspaceChange(next);
  }

  return (
    <div
      data-testid="tiling-shell"
      tabIndex={0}
      onKeyDown={handleKeyDown}
      className="flex h-full w-full flex-col overflow-hidden bg-obsidian font-mono text-slate-200 outline-none"
    >
      <header className="flex h-9 shrink-0 items-center justify-between gap-3 border-b border-hairline bg-slate-raised/80 px-2">
        <nav aria-label="Workspaces" className="flex items-center gap-1">
          {WORKSPACE_TABS.map((tab) => {
            const active = tab.id === workspace;
            return (
              <button
                key={tab.id}
                type="button"
                aria-pressed={active}
                onClick={() => onWorkspaceChange(tab.id)}
                className={`border px-2 py-1 text-[10px] tracking-[0.14em] transition-colors ${
                  active
                    ? 'border-phosphor/60 bg-phosphor/10 text-phosphor'
                    : 'border-transparent text-slate-500 hover:border-hairline hover:text-slate-300'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </nav>
        <div className="flex items-center gap-2 text-[9px] uppercase tracking-[0.14em] text-slate-500">
          <span>SUBSTRATE // CYBERDECK</span>
          <span className="flex items-center gap-1.5 border border-hairline bg-obsidian/60 px-1.5 py-0.5">
            <span
              aria-hidden="true"
              className="h-1.5 w-1.5 rounded-full bg-emerald shadow-[0_0_6px_rgba(16,185,129,0.8)]"
            />
            <span>TICK</span>
            <span className="tabular-nums text-phosphor" data-testid="world-tick">{tick}</span>
          </span>
          {actions}
        </div>
      </header>
      <main className="min-h-0 flex-1 p-1">{LAYOUTS[workspace](regions)}</main>
    </div>
  );
}
