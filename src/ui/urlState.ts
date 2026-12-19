/**
 * Deep-linkable URL state.
 *
 *   ?crisis=<id>&seed=<n>
 *   ?forge=<vec1,vec2,...>&seed=<n>&tokens=<n>
 *
 * Pure parsing/building so it is testable without a browser; `copyText` is the
 * only touch of the clipboard API and degrades to false when unavailable.
 */

import { CRISIS_DEFAULT_TOKENS } from '../engine/haystack';
import type { CrisisId } from '../engine/haystack';
import { FORGE_VECTORS } from '../engine/world';
import type { ForgeVector } from '../engine/world';

export interface DeepLinkState {
  kind: 'crisis' | 'forge';
  seed: number;
  crisisId?: CrisisId;
  forgeVectors?: ForgeVector[];
  tokens?: number;
  script?: ScriptShare;
}

export interface ScriptShare {
  path: string;
  content: string;
}

/** Shared scripts are capped so URLs stay pasteable. */
export const SHARE_SCRIPT_MAX_BYTES = 16 * 1024;

function encodeBase64Url(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function decodeBase64Url(value: string): string {
  const padded = value.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(value.length / 4) * 4, '=');
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

/** Encode a script for a share URL, or null when it exceeds the guard. */
export function encodeScriptShare(script: ScriptShare): string | null {
  const payload = JSON.stringify({ path: script.path, content: script.content });
  if (new TextEncoder().encode(payload).length > SHARE_SCRIPT_MAX_BYTES) return null;
  return encodeBase64Url(payload);
}

export function decodeScriptShare(value: string): ScriptShare | null {
  try {
    const decoded = decodeBase64Url(value);
    if (new TextEncoder().encode(decoded).length > SHARE_SCRIPT_MAX_BYTES) return null;
    const parsed: unknown = JSON.parse(decoded);
    if (typeof parsed !== 'object' || parsed === null) return null;
    const record = parsed as Record<string, unknown>;
    const path = record['path'];
    const content = record['content'];
    if (typeof path !== 'string' || typeof content !== 'string') return null;
    if (!path.startsWith('/scripts/') || !path.endsWith('.ts')) return null;
    return { path, content };
  } catch {
    return null;
  }
}

export const FORGE_MIN_TOKENS = 200_000;
export const FORGE_MAX_TOKENS = 3_500_000;

export function parseUrlState(search: string): DeepLinkState | null {
  const params = new URLSearchParams(search);
  const seed = Number.parseInt(params.get('seed') ?? '', 10);
  if (!Number.isFinite(seed)) return null;
  const scriptRaw = params.get('script');
  const script = scriptRaw === null ? undefined : (decodeScriptShare(scriptRaw) ?? undefined);
  const withScript = script ? { script } : {};

  const forge = params.get('forge');
  if (forge !== null) {
    const known = new Set(FORGE_VECTORS.map((vector) => vector.id));
    const vectors = forge
      .split(',')
      .map((value) => value.trim())
      .filter((value): value is ForgeVector => known.has(value as ForgeVector));
    const unique = [...new Set(vectors)];
    if (unique.length < 2) return null;
    const requested = Number.parseInt(params.get('tokens') ?? '', 10);
    const tokens = Number.isFinite(requested)
      ? Math.min(FORGE_MAX_TOKENS, Math.max(FORGE_MIN_TOKENS, requested))
      : 1_842_610;
    return { kind: 'forge', seed, forgeVectors: unique, tokens, ...withScript };
  }

  const crisis = params.get('crisis');
  if (crisis === null) return null;
  const crisisIds = Object.keys(CRISIS_DEFAULT_TOKENS) as CrisisId[];
  if (!crisisIds.includes(crisis as CrisisId)) return null;
  return { kind: 'crisis', seed, crisisId: crisis as CrisisId, ...withScript };
}

export interface UrlStateInput {
  seed: number;
  activeCrisis: CrisisId;
  forgeVectors: CrisisId[] | null;
  ledgerTokens: number;
  script?: ScriptShare | null;
  location?: { origin: string; pathname: string };
}

export function buildUrlState(input: UrlStateInput): string {
  const params = new URLSearchParams();
  if (input.forgeVectors && input.forgeVectors.length > 0) {
    const vectors = FORGE_VECTORS.filter((vector) => input.forgeVectors?.includes(vector.crisisId)).map(
      (vector) => vector.id,
    );
    params.set('forge', vectors.join(','));
    params.set('tokens', String(input.ledgerTokens));
  } else {
    params.set('crisis', input.activeCrisis);
  }
  params.set('seed', String(input.seed));
  if (input.script) {
    const encoded = encodeScriptShare(input.script);
    if (encoded !== null) params.set('script', encoded);
  }

  const origin = input.location?.origin ?? (typeof window === 'undefined' ? '' : window.location.origin);
  const pathname = input.location?.pathname ?? (typeof window === 'undefined' ? '/' : window.location.pathname);
  return `${origin}${pathname}?${params.toString()}`;
}

/** Copy text to the clipboard. Returns false when the API is unavailable. */
export async function copyText(text: string): Promise<boolean> {
  if (typeof navigator === 'undefined' || !navigator.clipboard?.writeText) return false;
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
