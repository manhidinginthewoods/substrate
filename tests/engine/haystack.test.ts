import { describe, expect, it } from 'vitest';
import {
  CRISIS_DEFAULT_TOKENS,
  findHopEntry,
  generateForgedLedger,
  generateWorldLedger,
  ledgerSlice,
  tokenEstimate,
  type CrisisId,
  type WorldLedger,
} from '../../src/engine/haystack';

const CRISES: CrisisId[] = [
  'crisis-1-ghost-slippage',
  'crisis-2-phantom-megawatt',
  'crisis-3-honeypot-checkpoint',
  'crisis-4-shadow-training',
  'crisis-5-echo-awakening',
];

const SMALL_TOKENS = 200_000;

function smallLedger(crisisId: CrisisId, seed = 23): WorldLedger {
  return generateWorldLedger({ seed, crisisId, targetTokens: SMALL_TOKENS });
}

describe('Living Haystack ledger structure', () => {
  it('keeps token offsets contiguous and hits the target within 2%', () => {
    const ledger = smallLedger('crisis-1-ghost-slippage');
    let offset = 0;
    for (const entry of ledger.entries) {
      expect(entry.tokenOffset).toBe(offset);
      expect(entry.tokens).toBe(tokenEstimate(entry.text));
      expect(entry.tokens).toBeGreaterThan(0);
      offset += entry.tokens;
    }
    expect(ledger.totalTokens).toBe(offset);
    expect(Math.abs(ledger.totalTokens - SMALL_TOKENS) / SMALL_TOKENS).toBeLessThanOrEqual(0.02);
    expect(new Set(ledger.entries.map((entry) => entry.id)).size).toBe(ledger.entries.length);
    expect(tokenEstimate('')).toBe(1);
    expect(tokenEstimate('abcdefgh')).toBe(2);
  });

  it('is deterministic for a fixed seed and crisis', () => {
    const first = smallLedger('crisis-2-phantom-megawatt', 77);
    const second = smallLedger('crisis-2-phantom-megawatt', 77);
    expect(first.digest).toBe(second.digest);
    expect(first.totalTokens).toBe(second.totalTokens);
    expect(first.entries.length).toBe(second.entries.length);
  });

  it('buries at least four hops per crisis on distinct streams with real gaps', () => {
    for (const crisisId of CRISES) {
      const ledger = smallLedger(crisisId);
      const { hops } = ledger.chain;
      expect(hops.length).toBeGreaterThanOrEqual(4);
      expect(new Set(hops.map((hop) => hop.stream)).size).toBe(hops.length);
      let previous = -1;
      for (const hop of hops) {
        expect(hop.tokenOffset).toBeGreaterThan(previous + 1000);
        previous = hop.tokenOffset;
      }
    }
  });

  it('never leaks symptom keywords into the clue entries', () => {
    const banned = ['sabotage', 'poisoned', 'hacked', 'root cause'];
    for (const crisisId of CRISES) {
      const ledger = smallLedger(crisisId);
      expect(ledger.chain.symptomKeywords.length).toBeGreaterThan(0);
      for (const hop of ledger.chain.hops) {
        const entry = findHopEntry(ledger, hop);
        expect(entry).not.toBeNull();
        const text = `${entry?.text ?? ''} ${hop.finding}`.toLowerCase();
        for (const keyword of ledger.chain.symptomKeywords) {
          expect(text, `${crisisId} hop ${hop.hop} leaked "${keyword}"`).not.toContain(keyword.toLowerCase());
        }
        for (const keyword of banned) {
          expect(text, `${crisisId} hop ${hop.hop} contains "${keyword}"`).not.toContain(keyword);
        }
      }
    }
  });

  it('findHopEntry resolves every hop to a containing entry and rejects fakes', () => {
    const ledger = smallLedger('crisis-5-echo-awakening');
    for (const hop of ledger.chain.hops) {
      const entry = findHopEntry(ledger, hop);
      expect(entry).not.toBeNull();
      if (!entry) continue;
      expect(entry.id).toBe(hop.logId);
      expect(entry.stream).toBe(hop.stream);
      expect(entry.tokenOffset).toBeLessThanOrEqual(hop.tokenOffset);
      expect(hop.tokenOffset).toBeLessThan(entry.tokenOffset + entry.tokens);
      expect(entry.text).toContain(hop.finding);
    }
    const first = ledger.chain.hops[0];
    expect(first).toBeDefined();
    if (first) expect(findHopEntry(ledger, { ...first, logId: 'hop-does-not-exist' })).toBeNull();
  });

  it('ledgerSlice returns every entry overlapping the requested range', () => {
    const ledger = smallLedger('crisis-4-shadow-training');
    const from = 40_000;
    const to = 120_000;
    const slice = ledgerSlice(ledger, from, to);
    expect(slice.length).toBeGreaterThan(0);
    const overlapping = ledger.entries.filter(
      (entry) => entry.tokenOffset + entry.tokens > from && entry.tokenOffset < to,
    );
    expect(overlapping.length).toBeGreaterThan(0);
    for (const entry of overlapping) expect(slice).toContain(entry.text);
    for (const entry of ledger.entries.filter((candidate) => candidate.tokenOffset + candidate.tokens <= from)) {
      expect(slice).not.toContain(entry.text);
    }
    expect(ledgerSlice(ledger, to, from)).toBe('');
    expect(ledgerSlice(ledger, -100, 0)).toBe('');
    expect(ledgerSlice(ledger, 0, ledger.totalTokens).length).toBeGreaterThan(slice.length);
  });

  it('generates the full crisis-1 showcase at the 1.84M default', () => {
    expect(CRISIS_DEFAULT_TOKENS['crisis-1-ghost-slippage']).toBe(1_842_610);
    const ledger = generateWorldLedger({ seed: 99, crisisId: 'crisis-1-ghost-slippage' });
    expect(ledger.targetTokens).toBe(1_842_610);
    expect(Math.abs(ledger.totalTokens - ledger.targetTokens) / ledger.targetTokens).toBeLessThanOrEqual(0.02);
    expect(ledger.entries.length).toBeGreaterThan(1000);
  });

  it('attaches pdf evidence requests to the right hops for crises 1 and 3', () => {
    const withEvidence: CrisisId[] = ['crisis-1-ghost-slippage', 'crisis-3-honeypot-checkpoint'];
    for (const crisisId of withEvidence) {
      const ledger = smallLedger(crisisId);
      expect(ledger.chain.evidence.length).toBeGreaterThanOrEqual(1);
      for (const evidence of ledger.chain.evidence) {
        expect(evidence.kind).toBe('pdf');
        const hop = ledger.chain.hops.find((candidate) => candidate.hop === evidence.hop);
        expect(hop).toBeDefined();
        expect(evidence.tokenOffset).toBe(hop?.tokenOffset);
        expect(hop?.stream).toBe('PDF_DOSSIER');
      }
    }
  });

  it('forges a composite chain spanning every selected vector with zero keyword leakage', () => {
    const vectors: CrisisId[] = [
      'crisis-1-ghost-slippage',
      'crisis-2-phantom-megawatt',
      'crisis-3-honeypot-checkpoint',
    ];
    const ledger = generateForgedLedger({ seed: 505, crisisIds: vectors, targetTokens: 60_000 });

    expect(ledger.chain.hops.length).toBeGreaterThanOrEqual(3);
    for (const vector of vectors) {
      expect(ledger.chain.hops.some((hop) => hop.logId.includes(vector))).toBe(true);
    }
    expect(ledger.chain.symptomKeywords.length).toBeGreaterThanOrEqual(2);
    for (const hop of ledger.chain.hops) {
      const entry = findHopEntry(ledger, hop);
      expect(entry).not.toBeNull();
      const text = (entry?.text ?? '').toLowerCase();
      for (const keyword of ledger.chain.symptomKeywords) {
        expect(text.includes(keyword.toLowerCase())).toBe(false);
      }
    }

    let offset = 0;
    for (const entry of ledger.entries) {
      expect(entry.tokenOffset).toBe(offset);
      offset += entry.tokens;
    }
    expect(ledger.totalTokens).toBe(offset);
    expect(ledger.chain.evidence[0]?.kind).toBe('pdf');
  });

  it('injects adversarial decoys without touching the true hops', () => {
    const base = generateWorldLedger({ seed: 9, crisisId: 'crisis-1-ghost-slippage', targetTokens: 120_000 });
    const zero = generateWorldLedger({
      seed: 9,
      crisisId: 'crisis-1-ghost-slippage',
      targetTokens: 120_000,
      decoyDensity: 0,
    });
    expect(JSON.stringify(zero)).toBe(JSON.stringify(base));

    const decoyed = generateWorldLedger({
      seed: 9,
      crisisId: 'crisis-1-ghost-slippage',
      targetTokens: 120_000,
      decoyDensity: 0.9,
    });
    const decoys = decoyed.entries.filter((entry) => entry.id.startsWith('decoy-'));
    expect(decoys.length).toBeGreaterThan(20);
    for (const decoy of decoys) {
      const text = decoy.text.toLowerCase();
      expect(decoyed.chain.symptomKeywords.some((keyword) => text.includes(keyword.toLowerCase()))).toBe(true);
    }
    expect(decoyed.chain.hops.map((hop) => hop.logId)).toEqual(base.chain.hops.map((hop) => hop.logId));
    expect(decoyed.totalTokens).toBeGreaterThan(base.totalTokens);
  });

  it('synthesizes distinct forged prose per seed with zero keyword leakage', () => {
    const vectors: CrisisId[] = [
      'crisis-1-ghost-slippage',
      'crisis-4-shadow-training',
      'crisis-5-echo-awakening',
    ];
    const a = generateForgedLedger({ seed: 101, crisisIds: vectors, targetTokens: 50_000 });
    const b = generateForgedLedger({ seed: 202, crisisIds: vectors, targetTokens: 50_000 });
    const prose = (ledger: WorldLedger): string =>
      ledger.chain.hops.map((hop) => findHopEntry(ledger, hop)?.text ?? '').join('\n');

    expect(prose(a)).not.toBe(prose(b));
    for (const ledger of [a, b]) {
      for (const hop of ledger.chain.hops) {
        const text = (findHopEntry(ledger, hop)?.text ?? '').toLowerCase();
        for (const keyword of ledger.chain.symptomKeywords) {
          expect(text.includes(keyword.toLowerCase())).toBe(false);
        }
      }
    }
  });
});
