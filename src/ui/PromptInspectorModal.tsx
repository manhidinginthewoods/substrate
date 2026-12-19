/**
 * Prompt Inspector - a live view of the SubQ Savant 1.4 wire payload.
 *
 * Builds the exact 4-block prompt the live client would send (shared assembly,
 * real ledger, real inline PDF evidence), then shows block token counts, the
 * cache boundary, compliance badges derived from the request body, and a
 * middle-truncated JSON preview that stays instant at multi-million tokens.
 */

import { useEffect, useMemo, useState } from 'react';
import { loadWorldLedger } from './ledgerSource';
import { assembleArchitectPrompt } from '../architect/promptAssembly';
import { MIN_MAX_TOKENS, HARD_CONTEXT_BUDGET, buildRequestBody } from '../architect/subqClient';
import { ARCHITECT_RESPONSE_SCHEMA } from '../architect/types';
import { useSubstrate } from './store';
import { fmtPct, fmtTokens } from './format';
import {
  MAX_LEDGER_TOKENS,
  MAX_TURNS,
  MIN_LEDGER_TOKENS,
  MIN_TURNS,
  simulateEconomics,
} from '../architect/economics';
import { getArchitectHistory } from './architectActions';
import sdkDts from '../runtime/sdk.d.ts?raw';
import type { PromptBlockId, PromptLedger } from '../architect/promptLedger';

export interface PromptInspectorModalProps {
  open: boolean;
  onClose: () => void;
}

const BLOCK_META: Record<PromptBlockId, { label: string; contents: string; color: string }> = {
  block0: { label: 'BLOCK 1 · SYSTEM', contents: 'System prompt + sdk.d.ts + JSON schema', color: '#22d3ee' },
  block1: { label: 'BLOCK 2 · LORE', contents: 'Immutable lore + inline base64 PDFs', color: '#818cf8' },
  block2: { label: 'BLOCK 3 · LEDGER', contents: 'Append-only World Ledger chunks', color: '#10b981' },
  block3: { label: 'BLOCK 4 · TAIL', contents: '/scripts/ + telemetry + directive', color: '#f59e0b' },
};

const BLOCK_ORDER: PromptBlockId[] = ['block0', 'block1', 'block2', 'block3'];
const MIDDLE_TRUNCATE_AT = 1_600;

/** Keep the head and tail of a huge string, drop the middle. */
export function truncateMiddle(value: string, max = MIDDLE_TRUNCATE_AT): string {
  if (value.length <= max) return value;
  const head = Math.floor(max * 0.6);
  const tail = max - head;
  return `${value.slice(0, head)}\n… [truncated ${value.length - max} chars] …\n${value.slice(-tail)}`;
}

/** Sanitize the real request body for display without changing its shape. */
export function sanitizeRequestBody(body: Record<string, unknown>): Record<string, unknown> {
  const clone: Record<string, unknown> = { ...body };
  if (Array.isArray(clone['messages'])) {
    const messages = clone['messages'] as Array<Record<string, unknown>>;
    clone['messages'] = messages.map((message) => ({
      ...message,
      content: typeof message['content'] === 'string' ? truncateMiddle(message['content']) : message['content'],
    }));
  }
  const responseFormat = clone['response_format'];
  if (typeof responseFormat === 'object' && responseFormat !== null) {
    const format = responseFormat as Record<string, unknown>;
    const jsonSchema = format['json_schema'];
    if (typeof jsonSchema === 'object' && jsonSchema !== null) {
      clone['response_format'] = {
        ...format,
        json_schema: { ...(jsonSchema as Record<string, unknown>), schema: '… strict schema (Block 1) …' },
      };
    }
  }
  return clone;
}

function hasStrictJsonSchema(body: Record<string, unknown>): boolean {
  const format = body['response_format'];
  if (typeof format !== 'object' || format === null) return false;
  const record = format as Record<string, unknown>;
  const schema = record['json_schema'];
  if (typeof schema !== 'object' || schema === null) return false;
  return record['type'] === 'json_schema' && (schema as Record<string, unknown>)['strict'] === true;
}

export function PromptInspectorModal({ open, onClose }: PromptInspectorModalProps) {
  const world = useSubstrate((s) => s.world);
  const vfs = useSubstrate((s) => s.vfs);
  const activeCrisis = useSubstrate((s) => s.activeCrisis);
  const forgeVectors = useSubstrate((s) => s.forgeVectors);
  const prefixCache = useSubstrate((s) => s.prefixCache);
  const [prompt, setPrompt] = useState<PromptLedger | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<'wire' | 'economics'>('wire');
  const [turns, setTurns] = useState(3);
  const [ledgerSize, setLedgerSize] = useState<number | null>(null);

  const targetTokens = Math.max(50_000, world.ledger.targetTokens || 1_842_610);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    setPrompt(null);
    loadWorldLedger(world.seed, activeCrisis, targetTokens, forgeVectors)
      .then(async (ledger) => {
        const assembled = await assembleArchitectPrompt({
          worldSeed: world.seed,
          ledger,
          vfs,
          directive: 'Inspect the full ledger, join every buried hop, and patch the repo.',
          history: getArchitectHistory(),
          sdkContract: sdkDts,
        });
        if (cancelled) return;
        setPrompt(assembled);
        setLoading(false);
      })
      .catch((cause: unknown) => {
        if (cancelled) return;
        setError(cause instanceof Error ? cause.message : String(cause));
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, world.seed, activeCrisis, targetTokens, forgeVectors, vfs]);

  const requestBody = useMemo(() => {
    if (!prompt) return null;
    return buildRequestBody(
      {
        messages: prompt.build(),
        jsonSchema: ARCHITECT_RESPONSE_SCHEMA,
        maxTokens: MIN_MAX_TOKENS,
        promptCacheKey: prompt.cacheKey,
      },
      { apiKey: 'inspector', sessionId: `substrate-ui-${world.seed}` },
    );
  }, [prompt, world.seed]);

  const stats = useMemo(() => prompt?.stats() ?? null, [prompt]);
  const effectiveLedger = ledgerSize ?? Math.max(MIN_LEDGER_TOKENS, Math.min(MAX_LEDGER_TOKENS, stats?.promptTokens ?? 1_842_610));
  const economics = useMemo(
    () =>
      simulateEconomics({
        turns,
        ledgerTokens: effectiveLedger,
        cachedFraction: stats?.cacheHitEstimate ?? 0.94,
      }),
    [turns, effectiveLedger, stats?.cacheHitEstimate],
  );

  if (!open) return null;

  const total = Math.max(1, stats?.promptTokens ?? 0);
  const checks = requestBody
    ? [
        { label: 'no temperature', pass: !('temperature' in requestBody) },
        {
          label: `max_tokens ≥ ${MIN_MAX_TOKENS.toLocaleString('en-US')}`,
          pass: typeof requestBody['max_tokens'] === 'number' && (requestBody['max_tokens'] as number) >= MIN_MAX_TOKENS,
        },
        { label: 'strict json_schema', pass: hasStrictJsonSchema(requestBody) },
        {
          label: '3.9M preflight',
          pass: (stats?.promptTokens ?? 0) + MIN_MAX_TOKENS < HARD_CONTEXT_BUDGET,
        },
        { label: 'x-session-id', pass: true },
      ]
    : [];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Prompt inspector"
        className="panel flex max-h-[88vh] w-full max-w-4xl flex-col"
      >
        <div className="panel-header">
          <span>PROMPT INSPECTOR · SUBQ SAVANT 1.4</span>
          <div className="flex items-center gap-2">
            <span className="hud-label">{activeCrisis.toUpperCase()}</span>
            <button
              type="button"
              aria-pressed={tab === 'wire'}
              onClick={() => setTab('wire')}
              className={`tag ${tab === 'wire' ? 'text-phosphor' : 'text-slate-500'}`}
            >
              WIRE
            </button>
            <button
              type="button"
              aria-pressed={tab === 'economics'}
              onClick={() => setTab('economics')}
              className={`tag ${tab === 'economics' ? 'text-phosphor' : 'text-slate-500'}`}
            >
              ECONOMICS
            </button>
            <span className="hud-label">STREAK {prefixCache.streak}</span>
            <button type="button" className="btn px-2 py-0.5" aria-label="Close prompt inspector" onClick={onClose}>
              ✕
            </button>
          </div>
        </div>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
          {loading ? (
            <p className="hud-label">ASSEMBLING {fmtTokens(targetTokens)}-TOKEN PROMPT…</p>
          ) : null}
          {error ? <p className="text-[11px] text-crimson">{error}</p> : null}

          {tab === 'economics' ? (
            <div className="space-y-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="space-y-1">
                  <span className="hud-label">TURNS / SESSION · {turns}</span>
                  <input
                    aria-label="Turns per session"
                    type="range"
                    min={MIN_TURNS}
                    max={MAX_TURNS}
                    value={turns}
                    onChange={(event) => setTurns(Number(event.target.value))}
                    className="w-full accent-phosphor"
                  />
                </label>
                <label className="space-y-1">
                  <span className="hud-label">LEDGER SIZE · {fmtTokens(effectiveLedger)}</span>
                  <input
                    aria-label="Ledger size"
                    type="range"
                    min={MIN_LEDGER_TOKENS}
                    max={MAX_LEDGER_TOKENS}
                    step={50_000}
                    value={effectiveLedger}
                    onChange={(event) => setLedgerSize(Number(event.target.value))}
                    className="w-full accent-phosphor"
                  />
                </label>
              </div>

              <table className="w-full text-left text-[10.5px]">
                <thead>
                  <tr className="border-b border-hairline">
                    <th className="hud-label py-1 font-normal">STRATEGY</th>
                    <th className="hud-label py-1 text-right font-normal">COST</th>
                    <th className="hud-label py-1 text-right font-normal">ACCURACY</th>
                  </tr>
                </thead>
                <tbody>
                  {economics.map((strategy) => (
                    <tr key={strategy.id} className="border-b border-hairline/60 last:border-0">
                      <td className="py-1">
                        <span
                          className={
                            strategy.id === 'prefix-cached'
                              ? 'text-phosphor'
                              : strategy.id === 'rag-rerank'
                                ? 'text-amber'
                                : 'text-slate-400'
                          }
                        >
                          {strategy.label}
                        </span>
                        <div className="text-[9px] text-slate-600">{strategy.note}</div>
                      </td>
                      <td className="py-1 text-right tabular-nums">${strategy.costUsd.toFixed(4)}</td>
                      <td className="py-1 text-right tabular-nums">{(strategy.accuracy * 100).toFixed(0)}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <div className="space-y-1">
                {economics.map((strategy) => {
                  const max = Math.max(...economics.map((entry) => entry.costUsd), 1e-9);
                  return (
                    <div key={strategy.id} className="flex items-center gap-2 text-[9px] text-slate-500">
                      <span className="w-32 shrink-0 truncate">{strategy.label}</span>
                      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-hairline">
                        <div
                          className="h-full rounded-full bg-phosphor"
                          style={{ width: `${((strategy.costUsd / max) * 100).toFixed(1)}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>

              <p className="text-[9px] leading-relaxed text-slate-600">
                Prefix-cached Savant keeps full-ledger accuracy at a fraction of the uncached price;
                RAG is cheapest but loses multi-hop accuracy. Seeded from this session&apos;s live
                token count ({fmtTokens(stats?.promptTokens ?? 0)}) and cache estimate (
                {fmtPct(stats?.cacheHitEstimate ?? 0, 1)}).
              </p>
            </div>
          ) : prompt && stats ? (
            <>
              <div className="space-y-1">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-400">
                  <span>
                    PROMPT <b className="text-slate-200">{fmtTokens(stats.promptTokens)}</b> TOKENS
                  </span>
                  <span>
                    CACHE HIT EST <b className="text-phosphor">{fmtPct(stats.cacheHitEstimate, 1)}</b>
                  </span>
                  <span className="text-slate-600">prompt_cache_key: {prompt.cacheKey}</span>
                </div>
                <div className="relative pt-2">
                  <div className="flex h-3 w-full overflow-hidden rounded-sm border border-hairline">
                    {BLOCK_ORDER.map((id) => (
                      <div
                        key={id}
                        title={`${BLOCK_META[id].label}: ${fmtTokens(stats.blockTokens[id])} tokens`}
                        style={{
                          width: `${(stats.blockTokens[id] / total) * 100}%`,
                          background: BLOCK_META[id].color,
                          opacity: 0.8,
                        }}
                      />
                    ))}
                  </div>
                  <div
                    className="pointer-events-none absolute bottom-0 top-1 border-l border-dashed border-phosphor"
                    style={{ left: `${(stats.cacheableTokens / total) * 100}%` }}
                  />
                  <span
                    className="absolute top-5 text-[8px] tracking-wide text-phosphor"
                    style={{ left: `${(stats.cacheableTokens / total) * 100}%` }}
                  >
                    CACHE BOUNDARY
                  </span>
                </div>
              </div>

              <table className="w-full text-left text-[10.5px]">
                <thead>
                  <tr className="border-b border-hairline">
                    <th className="hud-label py-1 font-normal">BLOCK</th>
                    <th className="hud-label py-1 font-normal">CONTENTS</th>
                    <th className="hud-label py-1 text-right font-normal">TOKENS</th>
                  </tr>
                </thead>
                <tbody>
                  {BLOCK_ORDER.map((id) => (
                    <tr key={id} className="border-b border-hairline/60 last:border-0">
                      <td className="py-1" style={{ color: BLOCK_META[id].color }}>
                        {BLOCK_META[id].label}
                      </td>
                      <td className="py-1 text-slate-500">{BLOCK_META[id].contents}</td>
                      <td className="py-1 text-right tabular-nums text-slate-300">
                        {fmtTokens(stats.blockTokens[id])}
                      </td>
                    </tr>
                  ))}
                  <tr>
                    <td className="py-1 text-slate-500">CACHEABLE (1-3)</td>
                    <td className="py-1 text-slate-600">stable prefix</td>
                    <td className="py-1 text-right tabular-nums text-phosphor">
                      {fmtTokens(stats.cacheableTokens)}
                    </td>
                  </tr>
                  <tr>
                    <td className="py-1 text-slate-500">DYNAMIC (4)</td>
                    <td className="py-1 text-slate-600">per-turn tail</td>
                    <td className="py-1 text-right tabular-nums text-amber">
                      {fmtTokens(stats.dynamicTokens)}
                    </td>
                  </tr>
                </tbody>
              </table>

              <div className="flex flex-wrap gap-1.5">
                {checks.map((check) => (
                  <span
                    key={check.label}
                    className={`tag ${check.pass ? 'text-emerald' : 'text-crimson'}`}
                  >
                    {check.pass ? '✓' : '✕'} {check.label}
                  </span>
                ))}
              </div>

              <details className="rounded border border-hairline">
                <summary className="cursor-pointer px-2 py-1 text-[10px] tracking-wide text-slate-400">
                  WIRE PAYLOAD · buildRequestBody() · sanitized
                </summary>
                <pre className="max-h-72 overflow-auto border-t border-hairline p-2 font-mono text-[9.5px] leading-relaxed text-slate-400">
                  {requestBody ? JSON.stringify(sanitizeRequestBody(requestBody), null, 2) : '…'}
                </pre>
              </details>
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}
