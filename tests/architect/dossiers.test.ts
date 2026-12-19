import { describe, expect, it } from 'vitest';
import { buildCrisisBundle, generateDossier } from '../../src/architect/dossiers';
import { generateForgedLedger, generateWorldLedger } from '../../src/engine/haystack';

describe('crisis dossiers', async () => {
  it('emits one valid base64 PDF per evidence request', async () => {
    const bundle = await buildCrisisBundle({
      seed: 5,
      crisisId: 'crisis-1-ghost-slippage',
      targetTokens: 60_000,
    });
    expect(bundle.ledger.chain.evidence.length).toBeGreaterThanOrEqual(1);
    expect(bundle.dossiers).toHaveLength(bundle.ledger.chain.evidence.length);
    for (const dossier of bundle.dossiers) {
      expect(dossier.base64.startsWith('JVBERi')).toBe(true); // "%PDF" in base64
      expect(dossier.text.length).toBeGreaterThan(50);
    }
  });

  it('buries the Kestrel/Sable footnote in the Crisis 1 memo', async () => {
    const ledger = generateWorldLedger({
      seed: 5,
      crisisId: 'crisis-1-ghost-slippage',
      targetTokens: 60_000,
    });
    const request = ledger.chain.evidence.find((e) => e.hop === 4);
    expect(request).toBeDefined();
    if (!request) return;
    const dossier = await generateDossier('crisis-1-ghost-slippage', request);
    expect(dossier.text).toContain('Sable-Synthetic-v2');
    expect(dossier.text).toContain('Kestrel');
  });

  it('is deterministic for the same seed and crisis', async () => {
    const a = await buildCrisisBundle({ seed: 77, crisisId: 'crisis-3-honeypot-checkpoint', targetTokens: 40_000 });
    const b = await buildCrisisBundle({ seed: 77, crisisId: 'crisis-3-honeypot-checkpoint', targetTokens: 40_000 });
    expect(a.dossiers.map((d) => d.base64)).toEqual(b.dossiers.map((d) => d.base64));
  });

  it('generates a composite dossier for forged chains', async () => {
    const ledger = generateForgedLedger({
      seed: 9,
      crisisIds: ['crisis-1-ghost-slippage', 'crisis-2-phantom-megawatt'],
      targetTokens: 40_000,
    });
    const request = ledger.chain.evidence[0];
    if (!request) throw new Error('expected composite evidence');
    const dossier = await generateDossier(ledger.chain.id, request);
    expect(dossier.base64.startsWith('JVBERi')).toBe(true);
    expect(dossier.text).toContain('composite root cause');
  });

  it('varies composite PDF content across forge seeds', async () => {
    const make = async (seed: number) => {
      const ledger = generateForgedLedger({
        seed,
        crisisIds: ['crisis-1-ghost-slippage', 'crisis-5-echo-awakening'],
        targetTokens: 30_000,
      });
      const request = ledger.chain.evidence[0];
      if (!request) throw new Error('expected composite evidence');
      return generateDossier(ledger.chain.id, request);
    };
    const a = await make(1);
    const b = await make(2);
    expect(a.base64).not.toBe(b.base64);
    expect(a.text).not.toBe(b.text);
  });
});
