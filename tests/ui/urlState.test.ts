import { describe, expect, it } from 'vitest';
import { buildUrlState, parseUrlState, encodeScriptShare, decodeScriptShare } from '../../src/ui/urlState';

describe('urlState', () => {
  it('parses crisis links', () => {
    expect(parseUrlState('?crisis=crisis-2-phantom-megawatt&seed=7')).toEqual({
      kind: 'crisis',
      seed: 7,
      crisisId: 'crisis-2-phantom-megawatt',
    });
  });

  it('parses forge links and clamps the token scale', () => {
    const parsed = parseUrlState('?forge=vendor-poison,echo-signal&seed=9&tokens=99999999');
    expect(parsed?.kind).toBe('forge');
    expect(parsed?.seed).toBe(9);
    expect(parsed?.forgeVectors).toEqual(['vendor-poison', 'echo-signal']);
    expect(parsed?.tokens).toBe(3_500_000);

    const small = parseUrlState('?forge=vendor-poison,echo-signal&seed=9&tokens=1');
    expect(small?.tokens).toBe(200_000);
  });

  it('rejects invalid links', () => {
    expect(parseUrlState('')).toBeNull();
    expect(parseUrlState('?crisis=crisis-1-ghost-slippage')).toBeNull(); // no seed
    expect(parseUrlState('?crisis=nope&seed=1')).toBeNull();
    expect(parseUrlState('?forge=vendor-poison&seed=1')).toBeNull(); // < 2 vectors
    expect(parseUrlState('?seed=1')).toBeNull();
  });

  it('round-trips a canonical crisis URL', () => {
    const url = buildUrlState({
      seed: 42,
      activeCrisis: 'crisis-3-honeypot-checkpoint',
      forgeVectors: null,
      ledgerTokens: 1234,
      location: { origin: 'https://example.test', pathname: '/substrate/' },
    });
    expect(url.startsWith('https://example.test/substrate/?')).toBe(true);
    expect(parseUrlState(url.slice(url.indexOf('?')))).toEqual({
      kind: 'crisis',
      seed: 42,
      crisisId: 'crisis-3-honeypot-checkpoint',
    });
  });

  it('builds forge URLs with the token scale', () => {
    const url = buildUrlState({
      seed: 5,
      activeCrisis: 'crisis-1-ghost-slippage',
      forgeVectors: ['crisis-1-ghost-slippage', 'crisis-2-phantom-megawatt'],
      ledgerTokens: 300_000,
      location: { origin: 'http://x', pathname: '/' },
    });
    expect(url).toContain('forge=vendor-poison%2Cthermal-hijack');
    expect(url).toContain('tokens=300000');
    expect(url).toContain('seed=5');
  });

  it('round-trips a shared strategy script', () => {
    const script = { path: '/scripts/trader.ts', content: 'ctx.log.info("hi");\nawait ctx.db.set("k", 1);' };
    const encoded = encodeScriptShare(script);
    expect(encoded).not.toBeNull();
    expect(decodeScriptShare(encoded ?? '')).toEqual(script);

    const url = buildUrlState({
      seed: 5,
      activeCrisis: 'crisis-1-ghost-slippage',
      forgeVectors: null,
      ledgerTokens: 1000,
      script,
      location: { origin: 'http://x', pathname: '/' },
    });
    const parsed = parseUrlState(url.slice(url.indexOf('?')));
    expect(parsed?.script).toEqual(script);
    expect(parsed?.crisisId).toBe('crisis-1-ghost-slippage');
    expect(parsed?.seed).toBe(5);
  });

  it('enforces the shared-script size guard', () => {
    const huge = { path: '/scripts/big.ts', content: 'x'.repeat(20_000) };
    expect(encodeScriptShare(huge)).toBeNull();
    const url = buildUrlState({
      seed: 1,
      activeCrisis: 'crisis-1-ghost-slippage',
      forgeVectors: null,
      ledgerTokens: 1,
      script: huge,
      location: { origin: 'http://x', pathname: '/' },
    });
    expect(url).not.toContain('script=');
  });

  it('rejects malformed or unsafe shared scripts', () => {
    expect(decodeScriptShare('!!!not-base64!!!')).toBeNull();
    const unsafe = btoa(JSON.stringify({ path: '/etc/passwd', content: 'x' }))
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');
    expect(decodeScriptShare(unsafe)).toBeNull();
  });
});
