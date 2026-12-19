/**
 * Command Palette (Cmd/Ctrl+K).
 *
 * Fuzzy-jumps to workspaces, crises, scripts, modals, the demo and terminal
 * commands. Pure `filterCommands` is exported for tests.
 */

import { useEffect, useMemo, useRef, useState } from 'react';

export interface PaletteCommand {
  id: string;
  label: string;
  hint?: string;
  run: () => void | Promise<void>;
}

export interface CommandPaletteProps {
  open: boolean;
  commands: PaletteCommand[];
  onClose: () => void;
}

/** Subsequence fuzzy match, ranked by first hit, gaps and label length. */
export function filterCommands(commands: PaletteCommand[], query: string): PaletteCommand[] {
  const needle = query.trim().toLowerCase();
  if (needle.length === 0) return commands;
  const scored: Array<{ command: PaletteCommand; score: number }> = [];
  for (const command of commands) {
    const label = command.label.toLowerCase();
    let cursor = 0;
    let first = -1;
    let last = -1;
    let gaps = 0;
    let matched = true;
    for (const char of needle) {
      const found = label.indexOf(char, cursor);
      if (found < 0) {
        matched = false;
        break;
      }
      if (first < 0) first = found;
      if (last >= 0) gaps += found - last - 1;
      last = found;
      cursor = found + 1;
    }
    if (!matched) continue;
    scored.push({ command, score: first * 10 + gaps + label.length * 0.1 });
  }
  return scored.sort((a, b) => a.score - b.score).map((entry) => entry.command);
}

export function CommandPalette({ open, commands, onClose }: CommandPaletteProps) {
  const [query, setQuery] = useState('');
  const [index, setIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const filtered = useMemo(() => filterCommands(commands, query).slice(0, 12), [commands, query]);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setIndex(0);
    inputRef.current?.focus();
  }, [open]);

  useEffect(() => {
    setIndex(0);
  }, [query]);

  if (!open) return null;

  const runCommand = (command: PaletteCommand | undefined): void => {
    if (!command) return;
    void command.run();
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/70 p-6 pt-[12vh]"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Command palette"
        className="panel w-full max-w-xl"
        onClick={(event) => event.stopPropagation()}
      >
        <input
          ref={inputRef}
          aria-label="Command search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Escape') onClose();
            else if (event.key === 'ArrowDown') {
              event.preventDefault();
              setIndex((current) => Math.min(filtered.length - 1, current + 1));
            } else if (event.key === 'ArrowUp') {
              event.preventDefault();
              setIndex((current) => Math.max(0, current - 1));
            } else if (event.key === 'Enter') {
              event.preventDefault();
              runCommand(filtered[index]);
            }
          }}
          placeholder="jump to workspace, crisis, script, modal, demo…"
          className="w-full border-b border-hairline bg-transparent px-3 py-2.5 font-mono text-[12px] text-slate-200 outline-none"
        />
        <ul className="max-h-80 overflow-y-auto p-1">
          {filtered.length === 0 ? <li className="hud-label p-2">no matches</li> : null}
          {filtered.map((command, position) => (
            <li key={command.id}>
              <button
                type="button"
                onClick={() => runCommand(command)}
                onMouseEnter={() => setIndex(position)}
                className={`flex w-full items-center justify-between gap-2 rounded-sm px-2 py-1 text-left text-[11px] ${
                  position === index ? 'bg-phosphor/10 text-phosphor' : 'text-slate-400'
                }`}
              >
                <span className="truncate">{command.label}</span>
                {command.hint ? (
                  <span className="shrink-0 text-[9px] text-slate-600">{command.hint}</span>
                ) : null}
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
