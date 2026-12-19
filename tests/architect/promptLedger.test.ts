import { describe, expect, it } from 'vitest';
import { createPromptLedger, promptCacheKey } from '../../src/architect/promptLedger';
import type { PromptLedger, PromptLedgerOptions } from '../../src/architect/promptLedger';
import { estimateTokens } from '../../src/architect/types';

const BASE_OPTIONS: PromptLedgerOptions = {
  seed: 42,
  systemPrompt: 'You are the Substrate architect.',
  loreCorpus: 'Aetheris Labs acquired Kestrel Quantitative. Vendor lineage: Sable-Synthetic-v2.',
};

function blocksPrefix(ledger: PromptLedger): string {
  return ledger.blocks
    .slice(0, 3)
    .map((block) => block.content)
    .join('\u0000');
}

describe('prompt ledger structure', () => {
  it('exposes exactly four ordered blocks with immutable prefixes', () => {
    const ledger = createPromptLedger(BASE_OPTIONS);
    expect(ledger.blocks.map((block) => block.id)).toEqual(['block0', 'block1', 'block2', 'block3']);
    expect(ledger.blocks.map((block) => block.immutable)).toEqual([true, true, false, false]);
    expect(ledger.blocks[0].content).toContain('You are the Substrate architect.');
    expect(ledger.blocks[0].content).toContain('JSON schema');
    expect(ledger.blocks[1].content).toContain('Aetheris Labs');
    expect(ledger.blocks[2].content).toBe('');
    expect(ledger.blocks[3].content).toBe('');
  });

  it('only ever appends to blocks 0-2 and replaces only the dynamic tail', () => {
    const ledger = createPromptLedger(BASE_OPTIONS);
    const initial = blocksPrefix(ledger);

    ledger.appendLedgerChunk('day 1: market open\n');
    const afterFirst = blocksPrefix(ledger);
    expect(afterFirst.startsWith(initial)).toBe(true);

    ledger.appendLedgerChunk('day 2: slippage spike\n');
    const afterSecond = blocksPrefix(ledger);
    expect(afterSecond.startsWith(afterFirst)).toBe(true);

    const frozen = JSON.stringify(ledger.blocks.slice(0, 3));
    ledger.setDynamicTail('repo snapshot v2');
    expect(JSON.stringify(ledger.blocks.slice(0, 3))).toBe(frozen);
    expect(ledger.blocks[3].content).toBe('repo snapshot v2');

    ledger.setDynamicTail('repo snapshot v3');
    expect(JSON.stringify(ledger.blocks.slice(0, 3))).toBe(frozen);
    expect(ledger.blocks[3].content).toBe('repo snapshot v3');
  });
});

describe('prompt ledger stats', () => {
  it('computes per-block token stats and the cache-hit estimate', () => {
    const ledger = createPromptLedger(BASE_OPTIONS);
    ledger.appendLedgerChunk('12345678');
    ledger.setDynamicTail('abcd');
    const stats = ledger.stats();
    const [block0, block1] = ledger.blocks;
    expect(stats.blockTokens.block0).toBe(estimateTokens(block0.content));
    expect(stats.blockTokens.block1).toBe(estimateTokens(block1.content));
    expect(stats.blockTokens.block2).toBe(estimateTokens('12345678'));
    expect(stats.blockTokens.block3).toBe(estimateTokens('abcd'));
    expect(stats.promptTokens).toBe(
      stats.blockTokens.block0 +
        stats.blockTokens.block1 +
        stats.blockTokens.block2 +
        stats.blockTokens.block3,
    );
    expect(stats.cacheableTokens).toBe(
      stats.blockTokens.block0 + stats.blockTokens.block1 + stats.blockTokens.block2,
    );
    expect(stats.dynamicTokens).toBe(stats.blockTokens.block3);
    expect(stats.cacheHitEstimate).toBeCloseTo(stats.cacheableTokens / stats.promptTokens);
    expect(stats.cacheHitEstimate).toBeGreaterThan(0);
    expect(stats.cacheHitEstimate).toBeLessThan(1);
  });

  it('grows the cacheable prefix as ledger chunks arrive', () => {
    const ledger = createPromptLedger(BASE_OPTIONS);
    const before = ledger.stats().cacheableTokens;
    ledger.appendLedgerChunk('a'.repeat(400));
    expect(ledger.stats().cacheableTokens).toBe(before + estimateTokens('a'.repeat(400)));
  });
});

describe('prompt ledger build', () => {
  it('builds a system message plus an ordered user payload', () => {
    const ledger = createPromptLedger(BASE_OPTIONS);
    ledger.appendLedgerChunk('LEDGER-CHUNK');
    ledger.setDynamicTail('TAIL-CONTENT');
    const messages = ledger.build();
    expect(messages).toHaveLength(2);
    expect(messages[0].role).toBe('system');
    expect(messages[0].content).toBe(ledger.blocks[0].content);
    expect(messages[1].role).toBe('user');
    const user = messages[1].content;
    const loreIndex = user.indexOf(ledger.blocks[1].content);
    const ledgerIndex = user.indexOf('LEDGER-CHUNK');
    const tailIndex = user.indexOf('TAIL-CONTENT');
    expect(loreIndex).toBeGreaterThanOrEqual(0);
    expect(ledgerIndex).toBeGreaterThan(loreIndex);
    expect(tailIndex).toBeGreaterThan(ledgerIndex);
  });
});

describe('prompt cache key', () => {
  it('is deterministic per seed and differs across seeds', () => {
    expect(promptCacheKey(42)).toBe(promptCacheKey(42));
    expect(promptCacheKey(42)).not.toBe(promptCacheKey(43));
    expect(promptCacheKey(42)).toBe(`substrate-${(42).toString(16)}-savant`);
  });

  it('is used by the ledger unless an explicit key is supplied', () => {
    expect(createPromptLedger(BASE_OPTIONS).cacheKey).toBe(promptCacheKey(42));
    expect(createPromptLedger({ ...BASE_OPTIONS, cacheKey: 'custom-key' }).cacheKey).toBe('custom-key');
  });

  it('changes the seed block when the seed changes', () => {
    const a = createPromptLedger(BASE_OPTIONS);
    const b = createPromptLedger({ ...BASE_OPTIONS, seed: 43 });
    expect(a.blocks[1].content).not.toBe(b.blocks[1].content);
  });
});
