/**
 * World Ledger viewer - raw multi-million-token log inspection.
 *
 * Shows the entries overlapping a token window around the store's current
 * offset, highlights the entry a forensic hop pointed at, and lets the player
 * jump anywhere in the ledger by token number.
 *
 * When no entries are injected (production), the ledger for the *active
 * crisis* is generated off the UI thread through the worker-backed
 * `ledgerSource` and cached by (seed, crisis, target). Tests inject entries.
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import { loadWorldLedger } from './ledgerSource';
import { generateDossier } from '../architect/dossiers';
import type { GeneratedDossier } from '../architect/dossiers';
import { tokenizeLedgerText } from '../engine/ablation';
import { useSubstrate } from './store';
import { clamp, fmtTokens } from './format';
import type { CrisisId, EvidenceRequest, HopClue, LedgerEntry, WorldLedger } from '../engine/haystack';

export interface LedgerModalProps {
  entries?: LedgerEntry[];
}

const WINDOW_TOKENS = 8_000;
const MAX_ROWS = 120;
const FALLBACK_TARGET_TOKENS = 200_000;
const FOOTNOTE_MARKER = /Exhibit|Program note|Marginal note/;

/** PDF generation is pure and fast; cache the promise per crisis:request. */
const DOSSIER_CACHE = new Map<string, Promise<GeneratedDossier>>();

function cachedDossier(crisisId: CrisisId, request: EvidenceRequest): Promise<GeneratedDossier> {
  const key = `${crisisId}:${request.id}`;
  const hit = DOSSIER_CACHE.get(key);
  if (hit) return hit;
  const pending = generateDossier(crisisId, request);
  DOSSIER_CACHE.set(key, pending);
  pending.catch(() => DOSSIER_CACHE.delete(key));
  return pending;
}

type LedgerTab = 'ledger' | 'evidence' | 'wall';

/** Shared-term overlap between two hop texts (why RAG cannot bridge them). */
export function lexicalOverlap(a: string, b: string): { shared: number; union: number; ratio: number } {
  const setA = new Set(tokenizeLedgerText(a));
  const setB = new Set(tokenizeLedgerText(b));
  let shared = 0;
  for (const term of setA) if (setB.has(term)) shared += 1;
  const union = new Set([...setA, ...setB]).size;
  return { shared, union, ratio: union === 0 ? 0 : shared / union };
}

interface WallNode {
  key: string;
  label: string;
  stream: string;
  tokenOffset: number;
  text: string;
}

/** Causal Evidence Graph: hops chained by their measured lexical overlap. */
export function EvidenceWall({
  hops,
  entries,
  onInspect,
}: {
  hops: HopClue[];
  entries: LedgerEntry[];
  onInspect: (tokenOffset: number, logId: string) => void;
}) {
  const nodes: WallNode[] = hops.map((hop) => {
    const entry = entries.find((candidate) => candidate.id === hop.logId);
    return {
      key: hop.logId,
      label: `H${hop.hop}`,
      stream: hop.stream,
      tokenOffset: hop.tokenOffset,
      text: entry?.text ?? hop.finding,
    };
  });
  const root: WallNode = {
    key: 'root-cause',
    label: 'ROOT',
    stream: 'CAUSE',
    tokenOffset: nodes[nodes.length - 1]?.tokenOffset ?? 0,
    text: 'Joined conclusion across every hop.',
  };
  const all = [...nodes, root];
  if (nodes.length === 0) return <p className="hud-label p-3">NO HOPS IN THIS LEDGER</p>;

  const width = 1000;
  const height = 210;
  const margin = 30;
  const nodeW = 150;
  const gap = all.length > 1 ? (width - margin * 2 - nodeW * all.length) / (all.length - 1) : 0;
  const xAt = (index: number): number => margin + index * (nodeW + gap);

  return (
    <div className="p-2">
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full" role="img" aria-label="causal evidence graph">
        <defs>
          <marker id="wall-arrow" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto">
            <path d="M0,0 L6,3 L0,6 Z" fill="#475569" />
          </marker>
        </defs>
        {all.slice(0, -1).map((node, index) => {
          const next = all[index + 1];
          if (!next) return null;
          const overlap = lexicalOverlap(node.text, next.text);
          const x1 = xAt(index) + nodeW;
          const x2 = xAt(index + 1);
          const y = 84;
          return (
            <g key={`edge-${node.key}`}>
              <line x1={x1} y1={y} x2={x2 - 3} y2={y} stroke="#475569" strokeWidth={1} markerEnd="url(#wall-arrow)" />
              <text
                x={(x1 + x2) / 2}
                y={y - 8}
                textAnchor="middle"
                fontSize={8.5}
                fill={overlap.shared === 0 ? '#10b981' : '#f59e0b'}
              >
                {`${overlap.shared}/${overlap.union} shared (${(overlap.ratio * 100).toFixed(0)}%)`}
              </text>
            </g>
          );
        })}
        {all.map((node, index) => {
          const isRoot = node.key === 'root-cause';
          const x = xAt(index);
          return (
            <g
              key={node.key}
              role="button"
              tabIndex={0}
              aria-label={`evidence node ${node.label}`}
              className="cursor-pointer"
              onClick={() => onInspect(node.tokenOffset, node.key)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') onInspect(node.tokenOffset, node.key);
              }}
            >
              <rect
                x={x}
                y={50}
                width={nodeW}
                height={68}
                rx={3}
                fill={isRoot ? 'rgba(16,185,129,0.08)' : 'rgba(13,17,23,0.95)'}
                stroke={isRoot ? '#10b981' : '#1f2937'}
              />
              <text x={x + 10} y={68} fontSize={10} fill={isRoot ? '#10b981' : '#22d3ee'}>
                {`${node.label} · ${node.stream}`}
              </text>
              <text x={x + 10} y={84} fontSize={8.5} fill="#64748b">
                {`@ ${node.tokenOffset.toLocaleString('en-US')} tokens`}
              </text>
              <text x={x + 10} y={101} fontSize={8.5} fill="#94a3b8">
                {isRoot ? 'joined causal conclusion' : 'click to inspect'}
              </text>
            </g>
          );
        })}
      </svg>
      <p className="mt-1 text-[10px] leading-relaxed text-slate-500">
        Edges show measured lexical overlap between consecutive clues. Low overlap is why keyword
        retrieval cannot bridge the chain - the graph is joined by reasoning, not shared words.
      </p>
    </div>
  );
}

export function LedgerModal({ entries: injectedEntries }: LedgerModalProps) {
  const ledgerState = useSubstrate((state) => state.ledger);
  const seed = useSubstrate((state) => state.world.seed);
  const targetTokens = useSubstrate((state) => state.world.ledger.targetTokens);
  const activeCrisis = useSubstrate((state) => state.activeCrisis);
  const forgeVectors = useSubstrate((state) => state.forgeVectors);
  const openLedger = useSubstrate((state) => state.openLedger);
  const closeLedger = useSubstrate((state) => state.closeLedger);

  const [jumpValue, setJumpValue] = useState('');
  const [generatedLedger, setGeneratedLedger] = useState<WorldLedger | null>(null);
  const [loading, setLoading] = useState(false);
  const [tab, setTab] = useState<LedgerTab>('ledger');
  const [dossiers, setDossiers] = useState<Record<string, GeneratedDossier>>({});
  const highlightRef = useRef<HTMLDivElement | null>(null);

  const { open, tokenOffset, highlightLogId } = ledgerState;
  const visible = open || injectedEntries !== undefined;
  const effectiveTarget = targetTokens || FALLBACK_TARGET_TOKENS;

  useEffect(() => {
    if (injectedEntries !== undefined || !open) return;
    let cancelled = false;
    setLoading(true);
    setGeneratedLedger(null);
    loadWorldLedger(seed, activeCrisis, effectiveTarget, forgeVectors)
      .then((ledger) => {
        if (cancelled) return;
        setGeneratedLedger(ledger);
        setLoading(false);
      })
      .catch(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [injectedEntries, open, seed, activeCrisis, effectiveTarget, forgeVectors]);

  const entries = injectedEntries ?? generatedLedger?.entries ?? [];
  const evidence = injectedEntries !== undefined ? [] : (generatedLedger?.chain.evidence ?? []);

  // Deep-linked opens can target a specific tab (ledger / evidence / wall).
  useEffect(() => {
    if (ledgerState.open && ledgerState.tab) setTab(ledgerState.tab);
  }, [ledgerState.open, ledgerState.tab]);

  useEffect(() => {
    if (!generatedLedger) {
      setDossiers({});
      return;
    }
    let cancelled = false;
    void Promise.all(
      generatedLedger.chain.evidence.map(async (request) => {
        const dossier = await cachedDossier(activeCrisis, request);
        return [request.id, dossier] as const;
      }),
    ).then((pairs) => {
      if (!cancelled) setDossiers(Object.fromEntries(pairs));
    });
    return () => {
      cancelled = true;
    };
  }, [generatedLedger, activeCrisis]);

  const totalTokens = useMemo(
    () => entries.reduce((max, entry) => Math.max(max, entry.tokenOffset + entry.tokens), 0),
    [entries],
  );

  const windowEntries = useMemo(() => {
    const from = tokenOffset - WINDOW_TOKENS;
    const to = tokenOffset + WINDOW_TOKENS;
    const rows: LedgerEntry[] = [];
    for (const entry of entries) {
      if (entry.tokenOffset + entry.tokens <= from) continue;
      if (entry.tokenOffset >= to) break;
      rows.push(entry);
      if (rows.length >= MAX_ROWS) break;
    }
    return rows;
  }, [entries, tokenOffset]);

  const highlightId = useMemo(() => {
    if (highlightLogId) {
      const match = entries.find((entry) => entry.id === highlightLogId);
      if (match) return match.id;
    }
    const containing = entries.find(
      (entry) => entry.tokenOffset <= tokenOffset && tokenOffset < entry.tokenOffset + entry.tokens,
    );
    return containing?.id ?? null;
  }, [entries, highlightLogId, tokenOffset]);

  useEffect(() => {
    const node = highlightRef.current;
    if (node && typeof node.scrollIntoView === 'function') {
      node.scrollIntoView({ block: 'center' });
    }
  }, [highlightId, tokenOffset, windowEntries]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') closeLedger();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, closeLedger]);

  const jump = (): void => {
    const parsed = Number.parseInt(jumpValue, 10);
    if (!Number.isFinite(parsed)) return;
    openLedger(clamp(parsed, 0, totalTokens));
    setJumpValue('');
  };

  if (!visible) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="World Ledger"
      className="fixed inset-0 z-50 flex items-center justify-center bg-obsidian/80 p-4"
    >
      <div className="panel flex h-[80vh] w-full max-w-5xl flex-col">
        <header className="panel-header">
          <span className="flex items-center gap-2">
            <span className="text-phosphor">WORLD LEDGER · {activeCrisis.toUpperCase()}</span>
            <button
              type="button"
              aria-pressed={tab === 'ledger'}
              onClick={() => setTab('ledger')}
              className={`tag ${tab === 'ledger' ? 'text-phosphor' : 'text-slate-500'}`}
            >
              LEDGER
            </button>
            <button
              type="button"
              aria-pressed={tab === 'evidence'}
              onClick={() => setTab('evidence')}
              className={`tag ${tab === 'evidence' ? 'text-amber' : 'text-slate-500'}`}
            >
              EVIDENCE ({evidence.length})
            </button>
            <button
              type="button"
              aria-pressed={tab === 'wall'}
              onClick={() => setTab('wall')}
              className={`tag ${tab === 'wall' ? 'text-phosphor' : 'text-slate-500'}`}
            >
              WALL
            </button>
          </span>
          <span className="font-mono text-[10px] normal-case tracking-normal text-slate-400">
            TOTAL {fmtTokens(totalTokens)} TOKENS · OFFSET {fmtTokens(tokenOffset)}
            {loading ? ' · GENERATING…' : ''}
          </span>
          <div className="flex items-center gap-2">
            <input
              aria-label="Jump to token"
              type="number"
              min={0}
              max={totalTokens}
              value={jumpValue}
              placeholder="jump to token"
              onChange={(event) => setJumpValue(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') jump();
              }}
              className="w-36 rounded border hairline bg-obsidian px-2 py-1 font-mono text-[11px] text-slate-200 outline-none focus:border-phosphor/60"
            />
            <button type="button" className="btn" onClick={jump}>
              GO
            </button>
            <button type="button" className="btn btn-danger" onClick={closeLedger} aria-label="Close ledger">
              CLOSE
            </button>
          </div>
        </header>
        {tab === 'ledger' ? (
          <div className="min-h-0 flex-1 overflow-y-auto font-mono">
          {loading && windowEntries.length === 0 ? (
            <p className="hud-label p-3">
              GENERATING {fmtTokens(effectiveTarget)}-TOKEN LEDGER FOR {activeCrisis.toUpperCase()}…
            </p>
          ) : null}
          {!loading && windowEntries.length === 0 ? (
            <p className="hud-label p-3">NO ENTRIES IN THIS WINDOW</p>
          ) : null}
          {windowEntries.map((entry) => {
            const highlighted = entry.id === highlightId;
            return (
              <div
                key={`${entry.id}-${entry.seq}`}
                ref={highlighted ? highlightRef : null}
                data-testid={`ledger-entry-${entry.id}`}
                data-highlighted={highlighted ? 'true' : 'false'}
                className={`border-b hairline px-3 py-1.5 text-[10.5px] leading-relaxed ${
                  highlighted ? 'bg-phosphor/10 text-phosphor' : 'text-slate-400'
                }`}
              >
                <span className="mr-2 text-slate-600">
                  [{entry.stream} @ {fmtTokens(entry.tokenOffset)}]
                </span>
                <span className="whitespace-pre-wrap break-words">{entry.text}</span>
              </div>
            );
          })}
          </div>
        ) : tab === 'evidence' ? (
          <div className="min-h-0 flex-1 overflow-y-auto p-3">
            {evidence.length === 0 ? (
              <p className="hud-label">NO EVIDENCE ATTACHED TO THIS LEDGER</p>
            ) : null}
            {evidence.map((request) => {
              const dossier = dossiers[request.id];
              if (!dossier) {
                return (
                  <div key={request.id} className="panel mb-2 p-2 text-[10px] text-slate-500">
                    GENERATING PDF · {request.title}…
                  </div>
                );
              }
              return (
                <div key={request.id} className="panel mb-2 p-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] text-slate-200">{request.title}</span>
                    <span className="pill">
                      HOP {request.hop} · TOKEN {fmtTokens(request.tokenOffset)}
                    </span>
                  </div>
                  <pre className="mt-1 max-h-48 overflow-auto whitespace-pre-wrap font-mono text-[10px] leading-relaxed">
                    {dossier.text.split('\n').map((line, index) => (
                      <div key={index} className={FOOTNOTE_MARKER.test(line) ? 'text-amber' : 'text-slate-400'}>
                        {line}
                      </div>
                    ))}
                  </pre>
                  <a
                    className="btn mt-1 inline-flex px-2 py-0.5 text-[9px]"
                    href={`data:application/pdf;base64,${dossier.base64}`}
                    download={`${request.id}.pdf`}
                  >
                    OPEN / DOWNLOAD PDF
                  </a>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="min-h-0 flex-1 overflow-y-auto">
            <EvidenceWall
              hops={generatedLedger?.chain.hops ?? []}
              entries={entries}
              onInspect={(offset, id) => {
                setTab('ledger');
                openLedger(offset, id);
              }}
            />
          </div>
        )}
      </div>
    </div>
  );
}
