/**
 * The 4-block, append-only prompt ledger.
 *
 * Prefix caching only pays off when every previously emitted byte stays in
 * place: block0 (system contract) and block1 (seed corpus) are immutable,
 * block2 only ever grows with raw World Ledger chunks, and block3 is the sole
 * replaceable tail (repo/db snapshots, Sim-Lab report, player directive).
 */

import { estimateTokens } from './types';
import type { ChatMessage } from './subqClient';

export type PromptBlockId = 'block0' | 'block1' | 'block2' | 'block3';

export interface PromptBlock {
  id: PromptBlockId;
  label: string;
  content: string;
  immutable: boolean;
}

export interface PromptLedgerStats {
  promptTokens: number;
  blockTokens: Record<PromptBlockId, number>;
  cacheableTokens: number;
  dynamicTokens: number;
  cacheHitEstimate: number;
}

export interface PromptLedger {
  readonly cacheKey: string;
  blocks: PromptBlock[];
  appendLedgerChunk(text: string): void;
  setDynamicTail(text: string): void;
  build(): ChatMessage[];
  stats(): PromptLedgerStats;
}

export interface PromptLedgerOptions {
  seed: number;
  systemPrompt: string;
  loreCorpus: string;
  cacheKey?: string;
}

const JSON_SCHEMA_RULES = [
  '## JSON schema rules',
  '- Reply with exactly one JSON object that validates against ARCHITECT_RESPONSE_SCHEMA.',
  '- Required keys: executive_summary, forensic_trace, root_cause, patches, expected_simlab_impact.',
  '- forensic_trace[] entries: hop, log_id, token_offset_approx, source_stream, finding.',
  '- patches[] entries: path, action ("create" | "replace" | "delete"), rationale, optional content.',
  '- expected_simlab_impact: pnl_direction, heat_direction, risk_notes.',
  '- Never wrap the object in prose, Markdown fences or tool calls.',
].join('\n');

const SDK_CONTRACT = [
  '## SDK contract',
  '- The caller parses choices[0].message.content as JSON; streamed output is reassembled from SSE deltas.',
  '- Token accounting comes from the usage object; cached prompt tokens are billed at the cached rate.',
  '- The client exposes no tool calling: response_format is json_schema only and always strict.',
].join('\n');

export function promptCacheKey(seed: number): string {
  return `substrate-${seed.toString(16)}-savant`;
}

export function createPromptLedger(options: PromptLedgerOptions): PromptLedger {
  const block0: PromptBlock = {
    id: 'block0',
    label: 'System contract',
    content: renderSystemBlock(options.systemPrompt),
    immutable: true,
  };
  const block1: PromptBlock = {
    id: 'block1',
    label: 'Seed corpus',
    content: renderSeedBlock(options.seed, options.loreCorpus),
    immutable: true,
  };
  const block2: PromptBlock = {
    id: 'block2',
    label: 'World Ledger',
    content: '',
    immutable: false,
  };
  const block3: PromptBlock = {
    id: 'block3',
    label: 'Dynamic tail',
    content: '',
    immutable: false,
  };
  const blocks: PromptBlock[] = [block0, block1, block2, block3];

  return {
    cacheKey: options.cacheKey ?? promptCacheKey(options.seed),
    blocks,

    appendLedgerChunk(text: string): void {
      block2.content += text;
    },

    setDynamicTail(text: string): void {
      block3.content = text;
    },

    build(): ChatMessage[] {
      const userContent = [renderSection(block1), renderSection(block2), renderSection(block3)].join('\n\n');
      return [
        { role: 'system', content: block0.content },
        { role: 'user', content: userContent },
      ];
    },

    stats(): PromptLedgerStats {
      const blockTokens: Record<PromptBlockId, number> = {
        block0: estimateTokens(block0.content),
        block1: estimateTokens(block1.content),
        block2: estimateTokens(block2.content),
        block3: estimateTokens(block3.content),
      };
      const promptTokens =
        blockTokens.block0 + blockTokens.block1 + blockTokens.block2 + blockTokens.block3;
      const cacheableTokens = blockTokens.block0 + blockTokens.block1 + blockTokens.block2;
      const dynamicTokens = blockTokens.block3;
      return {
        promptTokens,
        blockTokens,
        cacheableTokens,
        dynamicTokens,
        cacheHitEstimate: promptTokens === 0 ? 0 : cacheableTokens / promptTokens,
      };
    },
  };
}

function renderSystemBlock(systemPrompt: string): string {
  return [systemPrompt, JSON_SCHEMA_RULES, SDK_CONTRACT]
    .map((section) => section.trim())
    .filter((section) => section.length > 0)
    .join('\n\n');
}

function renderSeedBlock(seed: number, loreCorpus: string): string {
  return [
    `World seed: ${seed}`,
    'Corpus: lore, org charts, vendor lineage, PDF dossier extracts.',
    loreCorpus,
  ]
    .filter((part) => part.trim().length > 0)
    .join('\n');
}

function renderSection(block: PromptBlock): string {
  return `=== ${block.id.toUpperCase()} · ${block.label} ===\n${block.content}`;
}
