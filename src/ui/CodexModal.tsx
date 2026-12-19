/**
 * CodexModal - the lore & mechanics archive with category tabs.
 */

import { useState } from 'react';
import { CODEX_ENTRIES, codexProgress } from '../engine/codex';
import type { CodexCategory } from '../engine/codex';
import { useSubstrate } from './store';

const CATEGORIES: ReadonlyArray<{ id: CodexCategory; label: string }> = [
  { id: 'eras', label: 'ERAS I-V' },
  { id: 'rivals', label: 'RIVALS' },
  { id: 'doctrines', label: 'DOCTRINES' },
  { id: 'phenomena', label: 'PHENOMENA' },
];

export interface CodexModalProps {
  open: boolean;
  onClose: () => void;
}

export function CodexModal({ open, onClose }: CodexModalProps) {
  const unlocked = useSubstrate((s) => s.codexUnlocked);
  const [category, setCategory] = useState<CodexCategory>('eras');
  if (!open) return null;

  const progress = codexProgress(unlocked);
  const set = new Set(unlocked);
  const entries = CODEX_ENTRIES.filter((entry) => entry.category === category);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
      <div role="dialog" aria-modal="true" aria-label="Codex" className="panel flex max-h-[88vh] w-full max-w-3xl flex-col">
        <div className="panel-header">
          <span>CODEX · LORE ARCHIVE</span>
          <div className="flex items-center gap-2">
            <span className="hud-label text-phosphor">
              {progress.unlocked}/{progress.total} UNLOCKED
            </span>
            <button type="button" className="btn px-2 py-0.5" aria-label="Close codex" onClick={onClose}>
              ✕
            </button>
          </div>
        </div>

        <nav className="flex flex-wrap gap-1 border-b border-hairline p-2">
          {CATEGORIES.map((entry) => {
            const counts = progress.byCategory[entry.id];
            return (
              <button
                key={entry.id}
                type="button"
                aria-pressed={category === entry.id}
                onClick={() => setCategory(entry.id)}
                className={`btn px-2 py-0.5 text-[9px] ${category === entry.id ? 'border-phosphor/60 text-phosphor' : ''}`}
              >
                {entry.label} · {counts.unlocked}/{counts.total}
              </button>
            );
          })}
        </nav>

        <div className="min-h-0 flex-1 space-y-2 overflow-y-auto p-3">
          {entries.map((entry) => {
            const isUnlocked = set.has(entry.id);
            return (
              <article
                key={entry.id}
                className={`rounded-sm border p-2 ${isUnlocked ? 'border-hairline bg-slate-raised/40' : 'border-hairline/60 opacity-70'}`}
              >
                <h3 className={`text-[11px] tracking-wide ${isUnlocked ? 'text-phosphor' : 'text-slate-500'}`}>
                  {isUnlocked ? entry.title : '??? · LOCKED'}
                </h3>
                {isUnlocked ? (
                  <p className="mt-1 text-[10px] leading-relaxed text-slate-400">{entry.lore}</p>
                ) : (
                  <p className="mt-1 text-[9px] italic leading-relaxed text-slate-600">{entry.unlockHint}</p>
                )}
              </article>
            );
          })}
        </div>
      </div>
    </div>
  );
}
