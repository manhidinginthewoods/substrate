/**
 * Chief Architect console - the chat surface between the player and Savant.
 *
 * Reads the architect transcript from the store and renders player directives
 * (right-aligned, amber), Savant replies (left-aligned, cyan prefix), system
 * notices (dim) and a pulsing cursor for streaming messages. Forensic hops
 * become pills that open the World Ledger at their token offset; patches become
 * cards with a compact diff preview and the Sim-Lab / fleet action buttons.
 */

import { useEffect, useRef, useState } from 'react';
import { useSubstrate } from './store';
import { unifiedDiff } from './diff';
import { DetectiveControls } from './DetectiveMode';
import type { ArchitectMessage } from './store';
import type { ArchitectPatch, ForensicHop } from '../architect/types';

export interface PatchSummary {
  added: number;
  removed: number;
  preview: string[];
}

export interface ArchitectConsoleProps {
  onSendDirective: (text: string) => void | Promise<void>;
  onVerifyPatches: (patches: ArchitectPatch[]) => void | Promise<void>;
  onDeployPatches: (patches: ArchitectPatch[]) => void | Promise<void>;
}

const PREVIEW_LINES = 8;

/**
 * Compact diff preview for a patch. When the current file content is known,
 * a real line diff is computed against it; otherwise every content line counts
 * as an addition. Delete patches collapse to a `(delete)` marker.
 */
export function summarizePatch(patch: ArchitectPatch, currentContent: string | null = null): PatchSummary {
  if (patch.action === 'delete') {
    return {
      added: 0,
      removed: currentContent === null ? 0 : currentContent.split('\n').length,
      preview: ['(delete)'],
    };
  }
  const content = patch.content ?? '';
  if (currentContent !== null && patch.action === 'replace') {
    const diff = unifiedDiff(currentContent, content);
    return {
      added: diff.added,
      removed: diff.removed,
      preview: diff.lines
        .filter((line) => line.kind !== 'context')
        .slice(0, PREVIEW_LINES)
        .map((line) => `${line.kind === 'add' ? '+' : '-'}${line.text}`),
    };
  }
  const lines = content.length > 0 ? content.split('\n') : [];
  return {
    added: lines.length,
    removed: 0,
    preview: lines.slice(0, PREVIEW_LINES).map((line) => `+${line}`),
  };
}

const ACTION_STYLES: Record<ArchitectPatch['action'], string> = {
  create: 'text-emerald border-emerald/50',
  replace: 'text-amber border-amber/50',
  delete: 'text-crimson border-crimson/50',
};

function StreamingCursor() {
  return (
    <span data-testid="streaming-cursor" className="ml-1 inline-block animate-pulse text-phosphor">
      █
    </span>
  );
}

function HopPill({ hop }: { hop: ForensicHop }) {
  const openLedger = useSubstrate((state) => state.openLedger);
  return (
    <button
      type="button"
      title={hop.finding}
      onClick={() => openLedger(hop.token_offset_approx, hop.log_id)}
      className="pill cursor-pointer border-phosphor/30 text-phosphor/80 transition-colors hover:border-phosphor hover:text-phosphor"
    >
      {`HOP ${hop.hop} · TOKEN #${hop.token_offset_approx.toLocaleString()} · ${hop.source_stream}`}
    </button>
  );
}

function PatchCard({ patch }: { patch: ArchitectPatch }) {
  const vfs = useSubstrate((state) => state.vfs);
  const revision = useSubstrate((state) => state.revision);
  const [inspect, setInspect] = useState(false);
  const current = vfs.read(patch.path);
  const summary = summarizePatch(patch, current);
  const fullDiff =
    current !== null && patch.content !== undefined && patch.action !== 'delete'
      ? unifiedDiff(current, patch.content)
      : null;

  return (
    <div className="panel mt-2 p-2" data-revision={revision}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-mono text-[11px] text-slate-200">{patch.path}</span>
        <span className={`tag ${ACTION_STYLES[patch.action]}`}>{patch.action}</span>
        <span className="ml-auto font-mono text-[10px]">
          <span className="text-emerald">+{summary.added}</span>{' '}
          <span className="text-crimson">-{summary.removed}</span>
        </span>
      </div>
      <p className="mt-1 text-[11px] leading-relaxed text-slate-400">{patch.rationale}</p>
      {summary.preview.length > 0 ? (
        <pre className="mt-1 max-h-40 overflow-auto border-t hairline pt-1 font-mono text-[10px] leading-relaxed text-emerald/80">
          {summary.preview.join('\n')}
        </pre>
      ) : null}
      {inspect && fullDiff ? (
        <pre className="mt-1 max-h-72 overflow-auto border-t hairline pt-1 font-mono text-[10px] leading-relaxed">
          {fullDiff.lines.map((line, index) => (
            <div
              key={index}
              className={
                line.kind === 'add'
                  ? 'text-emerald/90'
                  : line.kind === 'remove'
                    ? 'text-crimson/90'
                    : 'text-slate-600'
              }
            >
              {`${line.kind === 'add' ? '+' : line.kind === 'remove' ? '-' : ' '}${line.text}`}
            </div>
          ))}
        </pre>
      ) : null}
      {fullDiff ? (
        <button
          type="button"
          className="btn mt-1 px-2 py-0.5 text-[9px]"
          onClick={() => setInspect((value) => !value)}
        >
          {inspect ? 'COLLAPSE DIFF' : 'INSPECT DIFF'}
        </button>
      ) : null}
    </div>
  );
}

interface MessageRowProps {
  message: ArchitectMessage;
  onVerifyPatches: ArchitectConsoleProps['onVerifyPatches'];
  onDeployPatches: ArchitectConsoleProps['onDeployPatches'];
}

function MessageRow({ message, onVerifyPatches, onDeployPatches }: MessageRowProps) {
  const hops = message.hops ?? [];
  const patches = message.patches ?? [];

  if (message.role === 'system') {
    return (
      <div className="hud-label flex items-start gap-1 px-1">
        <span className="whitespace-pre-wrap">{message.content}</span>
        {message.streaming ? <StreamingCursor /> : null}
      </div>
    );
  }

  if (message.role === 'player') {
    return (
      <div className="flex justify-end">
        <div className="max-w-[85%] rounded border border-amber/30 bg-amber/5 px-2 py-1 text-right text-amber">
          <span className="terminal-text whitespace-pre-wrap">{message.content}</span>
          {message.streaming ? <StreamingCursor /> : null}
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col items-start">
      <div className="w-full">
        <div className="terminal-text text-slate-200">
          <span className="glow-cyan mr-1 font-semibold text-phosphor">[SAVANT]</span>
          <span className="whitespace-pre-wrap">{message.content}</span>
          {message.streaming ? <StreamingCursor /> : null}
        </div>
        {hops.length > 0 ? (
          <div className="mt-1 flex flex-wrap gap-1">
            {hops.map((hop) => (
              <HopPill key={`hop-${hop.hop}-${hop.log_id}`} hop={hop} />
            ))}
          </div>
        ) : null}
        {patches.length > 0 ? (
          <div className="mt-1">
            {patches.map((patch, index) => (
              <PatchCard key={`${patch.path}-${index}`} patch={patch} />
            ))}
            <div className="mt-2 flex flex-wrap gap-2">
              <button type="button" className="btn" onClick={() => onVerifyPatches(patches)}>
                VERIFY IN 200X SIM-LAB
              </button>
              <button type="button" className="btn btn-primary" onClick={() => onDeployPatches(patches)}>
                HOT-DEPLOY TO FLEET
              </button>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}

const CRISIS_DIRECTIVES: Record<string, readonly string[]> = {
  'crisis-1-ghost-slippage': [
    'Trace the hidden P&L bleed',
    'Audit vendor & verifier drift',
    'Patch and prove in 200x Sim-Lab',
  ],
  'crisis-2-phantom-megawatt': [
    'Correlate chiller curves & firmware hashes',
    'Find the covert VRAM draw',
    'Patch thermals and prove in 200x Sim-Lab',
  ],
  'crisis-3-honeypot-checkpoint': [
    'Prove the zero-day is a honey trap',
    'Cross-check Tokyo relay latency',
    'Patch lineage and prove in 200x Sim-Lab',
  ],
  'crisis-4-shadow-training': [
    'Join chiller shifts to fiber bursts',
    'Predict the unannounced release',
    'Patch and prove in 200x Sim-Lab',
  ],
  'crisis-5-echo-awakening': [
    'Assemble the ECHO-0 handshake',
    'Correlate checksums & dark-fiber jitter',
    'Patch and prove in 200x Sim-Lab',
  ],
};

export function ArchitectConsole({ onSendDirective, onVerifyPatches, onDeployPatches }: ArchitectConsoleProps) {
  const messages = useSubstrate((state) => state.architectMessages);
  const activeCrisis = useSubstrate((state) => state.activeCrisis);
  const streaming = messages.some((message) => message.streaming === true);
  const detective = useSubstrate((state) => state.detective);
  const architectLocked = detective.active;
  const [draft, setDraft] = useState('');
  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const node = scrollRef.current;
    if (node) node.scrollTop = node.scrollHeight;
  }, [messages]);

  const send = (): void => {
    const text = draft.trim();
    if (text.length === 0) return;
    setDraft('');
    void onSendDirective(text);
  };

  return (
    <section className="panel flex h-full min-h-0 flex-col" data-tour-target="architect">
      <header className="panel-header">
        <span>Chief Architect</span>
        <div className="flex items-center gap-2">
          <DetectiveControls />
          <span className="hud-label">SUBQ SAVANT · 1.4</span>
        </div>
      </header>
      <div ref={scrollRef} className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-3" data-testid="architect-messages">
        {messages.length === 0 ? <p className="hud-label">NO TRANSMISSIONS YET</p> : null}
        {messages.map((message) => (
          <MessageRow
            key={message.id}
            message={message}
            onVerifyPatches={onVerifyPatches}
            onDeployPatches={onDeployPatches}
          />
        ))}
      </div>
      <footer className="border-t hairline p-2">
        <div className="mb-1.5 flex flex-wrap gap-1">
          {(CRISIS_DIRECTIVES[activeCrisis] ?? CRISIS_DIRECTIVES['crisis-1-ghost-slippage'] ?? []).map(
            (directive) => (
              <button
                key={directive}
                type="button"
                disabled={streaming || architectLocked}
                onClick={() => {
                  setDraft('');
                  void onSendDirective(directive);
                }}
                className="rounded-sm border border-hairline px-1.5 py-0.5 text-[9.5px] text-slate-400 transition-colors hover:border-phosphor/50 hover:text-phosphor disabled:cursor-not-allowed disabled:opacity-40"
              >
                {directive}
              </button>
            ),
          )}
        </div>
        <textarea
          value={draft}
          rows={3}
          disabled={architectLocked}
          placeholder={architectLocked ? 'Architect locked - solve it yourself or call Savant' : 'Issue a directive to the Chief Architect…'}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
              event.preventDefault();
              send();
            }
          }}
          className="w-full resize-none rounded border hairline bg-obsidian/60 p-2 font-mono text-[12px] text-slate-200 outline-none placeholder:text-slate-600 focus:border-phosphor/50"
        />
        <div className="mt-2 flex items-center justify-between">
          <span className="hud-label">CTRL+ENTER TO SEND</span>
          <button type="button" onClick={send} disabled={draft.trim().length === 0 || streaming || architectLocked} className="btn btn-primary">
            Send
          </button>
        </div>
      </footer>
    </section>
  );
}
