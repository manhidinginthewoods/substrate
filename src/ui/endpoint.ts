/**
 * Endpoint selection for live SubQ calls.
 *
 *   proxy   - same-origin /api/subq (Vercel Edge Function: no browser CORS)
 *   gateway - Vercel AI Gateway
 *   direct  - the SubQ API directly, or a custom CORS-safe URL
 */

import { SUBQ_GATEWAY_ENDPOINT, SUBQ_GATEWAY_MODEL } from '../architect/subqClient';

export type EndpointMode = 'proxy' | 'gateway' | 'direct';

export interface EndpointSettings {
  endpointMode: EndpointMode;
  baseUrl: string;
}

export interface EndpointConfig {
  baseUrl?: string;
  model?: string;
}

export const SAME_ORIGIN_PROXY = '/api/subq';

export function endpointConfigFor(settings: EndpointSettings): EndpointConfig {
  if (settings.endpointMode === 'proxy') return { baseUrl: SAME_ORIGIN_PROXY };
  if (settings.endpointMode === 'gateway') {
    return { baseUrl: SUBQ_GATEWAY_ENDPOINT, model: SUBQ_GATEWAY_MODEL };
  }
  const custom = settings.baseUrl.trim();
  return custom.length > 0 ? { baseUrl: custom } : {};
}

export function endpointModeLabel(mode: EndpointMode): string {
  if (mode === 'proxy') return 'Same-Origin Proxy (/api/subq)';
  if (mode === 'gateway') return 'Vercel AI Gateway';
  return 'Direct / Custom URL';
}
