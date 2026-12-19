import { describe, expect, it } from 'vitest';
import {
  CRISIS_SCRIPTS,
  STARTER_SCRIPTS,
  createVfs,
  vfsForPreset,
} from '../../src/runtime/vfs';
import { compileScript } from '../../src/runtime/compiler';

describe('vfs path normalization', () => {
  it('resolves relative paths under /scripts', () => {
    const vfs = createVfs();
    vfs.write('trader.ts', 'const slice = 1;');
    expect(vfs.read('/scripts/trader.ts')).toBe('const slice = 1;');
    expect(vfs.read('trader.ts')).toBe('const slice = 1;');
    expect(vfs.read('./trader.ts')).toBe('const slice = 1;');
    expect(vfs.list()).toEqual(['/scripts/trader.ts']);
  });

  it('collapses duplicate slashes and dot segments', () => {
    const vfs = createVfs();
    vfs.write('/scripts//grid///./sub//file.ts', 'x');
    expect(vfs.list()).toEqual(['/scripts/grid/sub/file.ts']);
    expect(vfs.read('scripts/grid/sub/file.ts')).toBe('x');
  });

  it('rejects parent traversal on every operation', () => {
    const vfs = createVfs({ '/scripts/trader.ts': 'x' });
    expect(() => vfs.read('../secrets')).toThrow();
    expect(() => vfs.write('/scripts/../escape.ts', 'x')).toThrow();
    expect(() => vfs.delete('a/../b.ts')).toThrow();
    expect(() => vfs.list('../')).toThrow();
  });
});

describe('vfs operations', () => {
  it('reads missing paths as null', () => {
    expect(createVfs().read('/scripts/nope.ts')).toBeNull();
  });

  it('overwrites content on write', () => {
    const vfs = createVfs();
    vfs.write('/scripts/risk.ts', 'v1', 3);
    vfs.write('/scripts/risk.ts', 'v2', 9);
    expect(vfs.read('/scripts/risk.ts')).toBe('v2');
  });

  it('lists sorted absolute paths, optionally filtered by prefix', () => {
    const vfs = createVfs();
    vfs.write('b.ts', 'b');
    vfs.write('a.ts', 'a');
    vfs.write('dir/c.ts', 'c');
    expect(vfs.list()).toEqual(['/scripts/a.ts', '/scripts/b.ts', '/scripts/dir/c.ts']);
    expect(vfs.list('/scripts/')).toEqual(['/scripts/a.ts', '/scripts/b.ts', '/scripts/dir/c.ts']);
    expect(vfs.list('/scripts/dir')).toEqual(['/scripts/dir/c.ts']);
  });

  it('deletes files and reports whether they existed', () => {
    const vfs = createVfs({ '/scripts/trader.ts': 'x' });
    expect(vfs.delete('trader.ts')).toBe(true);
    expect(vfs.delete('trader.ts')).toBe(false);
    expect(vfs.read('/scripts/trader.ts')).toBeNull();
  });

  it('snapshots content keyed by sorted path', () => {
    const vfs = createVfs();
    vfs.write('z.ts', 'z');
    vfs.write('a.ts', 'a');
    const snap = vfs.snapshot();
    expect(snap).toEqual({ '/scripts/a.ts': 'a', '/scripts/z.ts': 'z' });
    expect(Object.keys(snap)).toEqual(['/scripts/a.ts', '/scripts/z.ts']);
  });

  it('merges loaded files without dropping existing ones', () => {
    const vfs = createVfs({ '/scripts/a.ts': 'old' });
    vfs.load({ '/scripts/a.ts': 'new', 'b.ts': 'b' }, 7);
    expect(vfs.snapshot()).toEqual({ '/scripts/a.ts': 'new', '/scripts/b.ts': 'b' });
  });

  it('seeds new files and writes from the initial map', () => {
    const vfs = createVfs({ 'x.ts': 'x', '/scripts/y.ts': 'y' }, 4);
    expect(vfs.snapshot()).toEqual({ '/scripts/x.ts': 'x', '/scripts/y.ts': 'y' });
  });
});

describe('preset script bundles', () => {
  const expectedPaths = [
    '/scripts/grid.ts',
    '/scripts/risk.ts',
    '/scripts/trader.ts',
    '/scripts/verifier.ts',
  ];

  it('ships the same four script paths in both presets', () => {
    expect(Object.keys(STARTER_SCRIPTS).sort()).toEqual(expectedPaths);
    expect(Object.keys(CRISIS_SCRIPTS).sort()).toEqual(expectedPaths);
  });

  it('builds a vfs for each preset', () => {
    const scratch = vfsForPreset('scratch');
    const crisis = vfsForPreset('crisis');
    expect(scratch.list()).toEqual(expectedPaths);
    expect(crisis.list()).toEqual(expectedPaths);
    expect(scratch.read('/scripts/trader.ts')).toBe(STARTER_SCRIPTS['/scripts/trader.ts']);
    expect(crisis.read('/scripts/trader.ts')).toBe(CRISIS_SCRIPTS['/scripts/trader.ts']);
  });

  const bundles: Array<[string, Record<string, string>]> = [
    ['starter', STARTER_SCRIPTS],
    ['crisis', CRISIS_SCRIPTS],
  ];

  for (const [label, scripts] of bundles) {
    for (const [path, source] of Object.entries(scripts)) {
      it(`${label} ${path} compiles`, () => {
        const result = compileScript(source);
        expect(result.ok, JSON.stringify(result.diagnostics)).toBe(true);
        expect(result.js.length).toBeGreaterThan(0);
        expect(result.js).toContain("ctx.events.on('tick'");
      });
    }
  }
});
