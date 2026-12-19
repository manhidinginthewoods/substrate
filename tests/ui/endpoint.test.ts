import { describe, expect, it } from 'vitest';
import { SAME_ORIGIN_PROXY, endpointConfigFor, endpointModeLabel } from '../../src/ui/endpoint';
import { SUBQ_GATEWAY_ENDPOINT, SUBQ_GATEWAY_MODEL } from '../../src/architect/subqClient';

describe('endpoint selection', () => {
  it('maps the same-origin proxy', () => {
    expect(endpointConfigFor({ endpointMode: 'proxy', baseUrl: '' })).toEqual({ baseUrl: SAME_ORIGIN_PROXY });
    expect(SAME_ORIGIN_PROXY).toBe('/api/subq');
  });

  it('maps the Vercel AI Gateway', () => {
    expect(endpointConfigFor({ endpointMode: 'gateway', baseUrl: '' })).toEqual({
      baseUrl: SUBQ_GATEWAY_ENDPOINT,
      model: SUBQ_GATEWAY_MODEL,
    });
  });

  it('maps direct and custom URLs', () => {
    expect(endpointConfigFor({ endpointMode: 'direct', baseUrl: '' })).toEqual({});
    expect(endpointConfigFor({ endpointMode: 'direct', baseUrl: ' https://proxy.test/v1 ' })).toEqual({
      baseUrl: 'https://proxy.test/v1',
    });
  });

  it('labels every mode', () => {
    expect(endpointModeLabel('proxy')).toContain('/api/subq');
    expect(endpointModeLabel('gateway')).toContain('Gateway');
    expect(endpointModeLabel('direct')).toContain('Direct');
  });
});
