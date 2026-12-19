import { describe, expect, it } from 'vitest';
import { useSubstrate } from '../../src/ui/store';

describe('prefix cache streak', () => {
  it('counts consecutive turns on the same prefix hash and resets on change', () => {
    const store = useSubstrate.getState();
    store.recordPrefixTurn('abc', { promptTokens: 100, cachedTokens: 90 });
    expect(useSubstrate.getState().prefixCache.streak).toBe(1);

    store.recordPrefixTurn('abc', { promptTokens: 100, cachedTokens: 92 });
    expect(useSubstrate.getState().prefixCache.streak).toBe(2);
    expect(useSubstrate.getState().prefixCache.cachedTokens).toBe(92);

    store.recordPrefixTurn('def', { promptTokens: 120, cachedTokens: 0 });
    const cache = useSubstrate.getState().prefixCache;
    expect(cache.streak).toBe(1);
    expect(cache.promptTokens).toBe(120);
  });
});
