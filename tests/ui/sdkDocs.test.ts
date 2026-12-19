import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { filterNamespaces, parseSdkNamespaces, snippetFor } from '../../src/ui/sdkDocs';

const source = readFileSync('src/runtime/sdk.d.ts', 'utf8');
const namespaces = parseSdkNamespaces(source);

describe('sdk docs parser', () => {
  it('extracts every documented ctx namespace', () => {
    const names = namespaces.map((namespace) => namespace.name);
    for (const expected of [
      'ctx.grid',
      'ctx.sla',
      'ctx.agents',
      'ctx.market',
      'ctx.risk',
      'ctx.data',
      'ctx.tap',
      'ctx.exploit',
      'ctx.osint',
      'ctx.audit',
      'ctx.net',
      'ctx.comms',
      'ctx.db',
      'ctx.events',
      'ctx.hud',
      'ctx.repo',
      'ctx.log',
    ]) {
      expect(names).toContain(expected);
    }
    expect(new Set(names).size).toBe(names.length);
    for (const namespace of namespaces) expect(namespace.members.length).toBeGreaterThan(0);
  });

  it('filters by member name and keeps the namespace', () => {
    const filtered = filterNamespaces(namespaces, 'trade');
    const market = filtered.find((namespace) => namespace.name === 'ctx.market');
    expect(market).toBeDefined();
    expect(market?.members.some((member) => member.name === 'trade')).toBe(true);
    expect(filterNamespaces(namespaces, 'zzz-nothing').length).toBe(0);
    expect(filterNamespaces(namespaces, 'grid').some((namespace) => namespace.name === 'ctx.grid')).toBe(true);
  });

  it('generates insertable snippets', () => {
    const market = namespaces.find((namespace) => namespace.name === 'ctx.market');
    const trade = market?.members.find((member) => member.name === 'trade');
    if (!trade) throw new Error('missing trade member');
    expect(snippetFor('ctx.market', trade)).toBe('await ctx.market.trade();');
    expect(
      snippetFor('ctx.grid', { name: 'regions', signature: 'regions(): SubstrateRegion[];', kind: 'method' }),
    ).toBe('await ctx.grid.regions();');
    expect(
      snippetFor('ctx.db', { name: 'keys', signature: 'keys(prefix?: string): string[];', kind: 'property' }),
    ).toBe('ctx.db.keys');
  });
});
