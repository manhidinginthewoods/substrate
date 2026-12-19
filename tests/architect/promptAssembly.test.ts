import { describe, expect, it } from 'vitest';
import { assembleArchitectPrompt } from '../../src/architect/promptAssembly';
import { generateWorldLedger } from '../../src/engine/haystack';
import { CRISIS_SCRIPTS, createVfs } from '../../src/runtime/vfs';

describe('multi-turn prefix identity', () => {
  it('keeps Blocks 1-3 byte-identical as history grows in Block 4', async () => {
    const ledger = generateWorldLedger({
      seed: 7,
      crisisId: 'crisis-1-ghost-slippage',
      targetTokens: 30_000,
    });
    const vfs = createVfs(CRISIS_SCRIPTS);

    const first = await assembleArchitectPrompt({
      worldSeed: 7,
      ledger,
      vfs,
      directive: 'trace the bleed',
    });
    const second = await assembleArchitectPrompt({
      worldSeed: 7,
      ledger,
      vfs,
      directive: 'now patch it',
      history: [
        { role: 'player', content: 'trace the bleed' },
        { role: 'architect', content: 'the vendor sub-processor changed' },
      ],
    });

    const prefix = (prompt: typeof first): string[] =>
      prompt.blocks.slice(0, 3).map((block) => block.content);
    expect(prefix(second)).toEqual(prefix(first));
    expect(second.blocks[3]?.content).toContain('CONVERSATION HISTORY');
    expect(second.blocks[3]?.content).toContain('now patch it');
    expect(second.blocks[3]?.content).not.toBe(first.blocks[3]?.content);
  });
});
