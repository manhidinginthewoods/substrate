/**
 * Lazy World Ledger source.
 *
 * Generating a multi-million-token ledger is expensive, so it runs off the UI
 * thread through the Sim-Lab worker when one is available, and results are
 * cached by (seed, crisis, target). LedgerModal consumes this instead of
 * generating synchronously during render.
 */

import { createSimlabTransport } from './simlabActions';
import type { SimlabTransport } from './simlabActions';
import type { CrisisId, WorldLedger } from '../engine/haystack';

const CACHE = new Map<string, Promise<WorldLedger>>();
let transport: SimlabTransport | null = null;

function getTransport(): SimlabTransport {
  if (!transport) transport = createSimlabTransport();
  return transport;
}

export function ledgerCacheKey(seed: number, crisisId: CrisisId, targetTokens: number): string {
  return `${seed}:${crisisId}:${targetTokens}`;
}

export function loadWorldLedger(
  seed: number,
  crisisId: CrisisId,
  targetTokens: number,
  forgeVectors?: readonly CrisisId[] | null,
): Promise<WorldLedger> {
  const vectors = forgeVectors && forgeVectors.length > 0 ? [...forgeVectors] : null;
  const key = `${seed}:${crisisId}:${targetTokens}:${vectors ? vectors.join(',') : 'single'}`;
  const hit = CACHE.get(key);
  if (hit) return hit;
  const pending = getTransport().ledger({ seed, crisisId, targetTokens }, vectors ?? undefined);
  CACHE.set(key, pending);
  pending.catch(() => CACHE.delete(key));
  return pending;
}

export function clearLedgerCache(): void {
  CACHE.clear();
}
