import { describe, expect, it } from 'vitest';
import {
  applyPatches,
  parseArchitectResponse,
  repairAndApply,
  validateArchitectResponse,
  verifyInSimlab,
} from '../../src/architect/patchEngine';
import { CRISIS_SCRIPTS, createVfs } from '../../src/runtime/vfs';
import { createWorld } from '../../src/engine/world';
import type { RepairContext, RepairFn } from '../../src/architect/patchEngine';
import type { ArchitectResponse } from '../../src/architect/types';
import type { WorldState } from '../../src/engine/types';

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

interface RawHop {
  hop: unknown;
  log_id: unknown;
  token_offset_approx: unknown;
  source_stream: unknown;
  finding: unknown;
}

interface RawPatch {
  path: unknown;
  action: unknown;
  rationale: unknown;
  content?: unknown;
}

interface RawResponse {
  executive_summary: unknown;
  forensic_trace: RawHop[];
  root_cause: unknown;
  patches: RawPatch[];
  expected_simlab_impact: {
    pnl_direction: unknown;
    heat_direction: unknown;
    risk_notes: unknown;
  };
}

/** Mutable, loosely typed twin of a valid response for violation tests. */
function validRaw(): RawResponse {
  return {
    executive_summary: 'Kestrel is front-running the fixed 800ms TWAP cadence.',
    forensic_trace: [
      {
        hop: 1,
        log_id: 'L2_TAPE:8841',
        token_offset_approx: 1200,
        source_stream: 'L2_TAPE',
        finding: 'six identical 800ms inter-trade intervals',
      },
    ],
    root_cause: 'Zero-jitter slice clock is trivially fingerprintable.',
    patches: [
      {
        path: '/scripts/trader.ts',
        action: 'replace',
        rationale: 'Randomize the slice clock.',
        content: 'const jitterMs = 250;\n',
      },
    ],
    expected_simlab_impact: {
      pnl_direction: 'up',
      heat_direction: 'flat',
      risk_notes: 'slightly fewer fills, much lower slippage',
    },
  };
}

function responseWith(patch: RawPatch): ArchitectResponse {
  const raw = validRaw();
  raw.patches = [patch];
  return parseArchitectResponse(JSON.stringify(raw));
}

function brokenResponse(): ArchitectResponse {
  return responseWith({
    path: '/scripts/trader.ts',
    action: 'replace',
    rationale: 'introduce a syntax error',
    content: 'const fine = 1;\nconst broken: = ;\n',
  });
}

function fixedResponse(): ArchitectResponse {
  return responseWith({
    path: '/scripts/trader.ts',
    action: 'replace',
    rationale: 'fix the syntax error',
    content: 'const fixed = 1;\n',
  });
}

// ---------------------------------------------------------------------------
// Validation and parsing
// ---------------------------------------------------------------------------

describe('validateArchitectResponse', () => {
  it('accepts a well-formed response', () => {
    expect(validateArchitectResponse(validRaw())).toEqual({ ok: true, errors: [] });
  });

  it('rejects non-objects', () => {
    for (const value of [null, undefined, 42, 'nope', []]) {
      const result = validateArchitectResponse(value);
      expect(result.ok).toBe(false);
      expect(result.errors[0]).toMatch(/JSON object/);
    }
  });

  it('reports every structural violation, not just the first', () => {
    const raw = validRaw();
    raw.executive_summary = 7;
    raw.root_cause = null;
    raw.forensic_trace[0].hop = 1.5;
    raw.patches[0].path = 'scripts/trader.ts';
    raw.patches[0].action = 'update';
    raw.expected_simlab_impact.risk_notes = ['nope'];

    const result = validateArchitectResponse(raw);

    expect(result.ok).toBe(false);
    expect(result.errors).toEqual(
      expect.arrayContaining([
        expect.stringMatching(/^executive_summary must be a string/),
        expect.stringMatching(/^root_cause must be a string/),
        expect.stringMatching(/^forensic_trace\[0\]\.hop must be an integer/),
        expect.stringMatching(/^patches\[0\]\.path must start with "\/scripts\/" and end with "\.ts"/),
        expect.stringMatching(/^patches\[0\]\.action must be one of create, replace, delete/),
        expect.stringMatching(/^expected_simlab_impact\.risk_notes must be a string/),
      ]),
    );
    expect(result.errors.length).toBeGreaterThanOrEqual(6);
  });

  it('validates every field of every forensic hop', () => {
    const raw = validRaw();
    raw.forensic_trace.push({
      hop: 'two',
      log_id: 2,
      token_offset_approx: 'later',
      source_stream: null,
      finding: [],
    });

    const result = validateArchitectResponse(raw);

    expect(result.ok).toBe(false);
    for (const field of ['hop', 'log_id', 'token_offset_approx', 'source_stream', 'finding']) {
      expect(result.errors.some((error) => error.startsWith(`forensic_trace[1].${field}`))).toBe(true);
    }
  });

  it('requires content for create and replace but not delete', () => {
    const raw = validRaw();
    raw.patches = [
      { path: '/scripts/a.ts', action: 'create', rationale: 'add' },
      { path: '/scripts/b.ts', action: 'replace', rationale: 'swap' },
      { path: '/scripts/c.ts', action: 'delete', rationale: 'drop' },
    ];

    const result = validateArchitectResponse(raw);

    expect(result.ok).toBe(false);
    expect(result.errors).toEqual([
      'patches[0].content is required for create patches',
      'patches[1].content is required for replace patches',
    ]);
  });

  it('rejects a non-array forensic trace and a non-object impact block', () => {
    const result = validateArchitectResponse({
      forensic_trace: 'hops',
      expected_simlab_impact: ['up'],
    });

    expect(result.ok).toBe(false);
    expect(result.errors).toEqual(
      expect.arrayContaining([
        expect.stringMatching(/^forensic_trace must be an array/),
        expect.stringMatching(/^expected_simlab_impact must be an object/),
      ]),
    );
  });
});

describe('parseArchitectResponse', () => {
  it('parses a valid response', () => {
    const parsed = parseArchitectResponse(JSON.stringify(validRaw()));

    expect(parsed.executive_summary).toContain('Kestrel');
    expect(parsed.forensic_trace).toHaveLength(1);
    expect(parsed.forensic_trace[0].hop).toBe(1);
    expect(parsed.patches[0].path).toBe('/scripts/trader.ts');
    expect(parsed.patches[0].action).toBe('replace');
    expect(parsed.expected_simlab_impact.pnl_direction).toBe('up');
  });

  it('throws on malformed JSON', () => {
    expect(() => parseArchitectResponse('{"executive_summary": ')).toThrow(/JSON/i);
  });

  it('throws with the joined validation errors on a bad shape', () => {
    expect(() => parseArchitectResponse(JSON.stringify({ executive_summary: 3 }))).toThrow(
      /invalid architect response: executive_summary must be a string/,
    );
  });
});

// ---------------------------------------------------------------------------
// Applying patches
// ---------------------------------------------------------------------------

describe('applyPatches', () => {
  it('applies create, replace and delete to a clone of the crisis repo', () => {
    const vfs = createVfs(CRISIS_SCRIPTS);
    const before = vfs.snapshot();

    const result = applyPatches(vfs, [
      { path: '/scripts/hedge.ts', action: 'create', rationale: 'new hedge', content: 'const hedge = 1;\n' },
      { path: '/scripts/trader.ts', action: 'replace', rationale: 'jitter the clock', content: 'const jitterMs = 250;\n' },
      { path: '/scripts/grid.ts', action: 'delete', rationale: 'retired' },
    ]);

    expect(result.ok).toBe(true);
    expect(result.errors).toEqual([]);
    expect(result.applied).toHaveLength(3);
    expect(result.vfs.read('/scripts/hedge.ts')).toBe('const hedge = 1;\n');
    expect(result.vfs.read('/scripts/trader.ts')).toBe('const jitterMs = 250;\n');
    expect(result.vfs.read('/scripts/grid.ts')).toBeNull();
    // The caller's VFS is never mutated.
    expect(vfs.snapshot()).toEqual(before);
  });

  it('reports a compile error with path and line and still returns the patched vfs', () => {
    const broken = 'const fine = 1;\nconst broken: = ;\n';

    const result = applyPatches(createVfs(CRISIS_SCRIPTS), [
      { path: '/scripts/trader.ts', action: 'replace', rationale: 'break it', content: broken },
    ]);

    expect(result.ok).toBe(false);
    expect(result.errors.length).toBeGreaterThan(0);
    expect(result.errors[0]).toMatch(/^\/scripts\/trader\.ts:2:\d+ /);
    expect(result.vfs.read('/scripts/trader.ts')).toBe(broken);
  });

  it('treats deleting a missing file as an error', () => {
    const result = applyPatches(createVfs(CRISIS_SCRIPTS), [
      { path: '/scripts/ghost.ts', action: 'delete', rationale: 'already gone' },
    ]);

    expect(result.ok).toBe(false);
    expect(result.errors.join(' ')).toMatch(/cannot delete a file that does not exist/);
    expect(result.applied).toHaveLength(0);
  });

  it('rejects create and replace patches without content', () => {
    const result = applyPatches(createVfs(CRISIS_SCRIPTS), [
      { path: '/scripts/trader.ts', action: 'replace', rationale: 'no content' },
    ]);

    expect(result.ok).toBe(false);
    expect(result.errors[0]).toMatch(/content is required for replace/);
    expect(result.applied).toHaveLength(0);
  });
});

// ---------------------------------------------------------------------------
// Repair loop
// ---------------------------------------------------------------------------

describe('repairAndApply', () => {
  it('repairs a compile failure and reports two attempts', async () => {
    const contexts: RepairContext[] = [];
    const repair: RepairFn = async (context) => {
      contexts.push(context);
      return fixedResponse();
    };

    const outcome = await repairAndApply(createVfs(CRISIS_SCRIPTS), brokenResponse(), repair, 3);

    expect(outcome.repaired).toBe(true);
    expect(outcome.attempts).toBe(2);
    expect(outcome.result.ok).toBe(true);
    expect(outcome.result.vfs.read('/scripts/trader.ts')).toBe('const fixed = 1;\n');
    expect(contexts).toHaveLength(1);
    expect(contexts[0].attempt).toBe(1);
    expect(contexts[0].errors.join(' ')).toMatch(/\/scripts\/trader\.ts:\d+:\d+/);
    expect(contexts[0].previous.patches[0].content).toBe('const fine = 1;\nconst broken: = ;\n');
  });

  it('gives up when every repair attempt is still broken', async () => {
    const outcome = await repairAndApply(
      createVfs(CRISIS_SCRIPTS),
      brokenResponse(),
      async () => brokenResponse(),
      2,
    );

    expect(outcome.repaired).toBe(false);
    expect(outcome.attempts).toBe(2);
    expect(outcome.result.ok).toBe(false);
    expect(outcome.result.errors.join(' ')).toMatch(/\/scripts\/trader\.ts:\d+:\d+/);
  });

  it('treats an invalid repaired response as another failed attempt', async () => {
    const invalid = { ...validRaw(), patches: 'not-an-array' } as unknown as ArchitectResponse;

    const outcome = await repairAndApply(createVfs(CRISIS_SCRIPTS), brokenResponse(), async () => invalid, 2);

    expect(outcome.repaired).toBe(false);
    expect(outcome.attempts).toBe(2);
    expect(outcome.result.ok).toBe(false);
    expect(outcome.result.errors.join(' ')).toMatch(/patches must be an array/);
  });
});

// ---------------------------------------------------------------------------
// Sim-Lab gate
// ---------------------------------------------------------------------------

function tradingScript(jitterMs: number): string {
  return [
    "ctx.events.on('tick', async () => {",
    '  if (ctx.tick % 10 !== 0) return;',
    `  await ctx.market.trade('EQ:AETH', 'buy', 2, { orderKind: 'market', jitterMs: ${jitterMs} });`,
    '});',
  ].join('\n');
}

function kestrelFrontRunWorld(): WorldState {
  const world = createWorld(42, 'mature');
  const kestrel = world.rivals.kestrel;
  kestrel.revealed = true;
  kestrel.intel.frontRunBps = 8;
  return world;
}

describe('verifyInSimlab', () => {
  it('passes a jittered candidate against a fixed-cadence baseline', async () => {
    const gate = await verifyInSimlab(
      kestrelFrontRunWorld(),
      { '/scripts/trader.ts': tradingScript(0) },
      { '/scripts/trader.ts': tradingScript(300) },
      60,
    );

    expect(gate.pass).toBe(true);
    expect(gate.candidate.scriptErrors).toEqual([]);
    expect(gate.equityGain).toBeGreaterThan(0);
    expect(gate.reason).toMatch(/beat baseline/);
  });

  it('fails the same comparison when the scripts are swapped', async () => {
    const gate = await verifyInSimlab(
      kestrelFrontRunWorld(),
      { '/scripts/trader.ts': tradingScript(300) },
      { '/scripts/trader.ts': tradingScript(0) },
      60,
    );

    expect(gate.pass).toBe(false);
    expect(gate.equityGain).toBeLessThan(0);
    expect(gate.reason).toMatch(/did not beat baseline/);
  });

  it('fails a candidate that has script errors', async () => {
    const gate = await verifyInSimlab(
      kestrelFrontRunWorld(),
      {},
      { '/scripts/broken.ts': 'const broken: = ;\n' },
      10,
    );

    expect(gate.pass).toBe(false);
    expect(gate.candidate.scriptErrors.length).toBeGreaterThan(0);
    expect(gate.reason).toMatch(/error/);
  });

  it('rejects a neutral patch with no material equity gain', async () => {
    const world = createWorld(1, 'crisis');
    const gate = await verifyInSimlab(world, CRISIS_SCRIPTS, CRISIS_SCRIPTS, 60);
    expect(gate.equityGain).toBe(0);
    expect(gate.pass).toBe(false);
    expect(gate.reason).toMatch(/did not beat baseline/);
  });
});
