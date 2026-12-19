import { describe, expect, it } from 'vitest';
import { SNIPPETS } from '../../src/runtime/snippets';
import { compileScript } from '../../src/runtime/compiler';
import { createSandbox } from '../../src/runtime/sandbox';
import { createWorld } from '../../src/engine/world';

describe('starter snippets', () => {
  it('ships four unique, well-formed snippets', () => {
    expect(SNIPPETS).toHaveLength(4);
    expect(new Set(SNIPPETS.map((s) => s.id)).size).toBe(4);
    expect(new Set(SNIPPETS.map((s) => s.path)).size).toBe(4);
    for (const snippet of SNIPPETS) {
      expect(snippet.path.startsWith('/scripts/')).toBe(true);
      expect(snippet.path.endsWith('.ts')).toBe(true);
      expect(snippet.source.length).toBeGreaterThan(100);
      expect(snippet.name.length).toBeGreaterThan(0);
    }
  });

  for (const snippet of SNIPPETS) {
    it(`compiles and runs ${snippet.name} without error`, async () => {
      const compiled = compileScript(snippet.source, snippet.path);
      expect(compiled.diagnostics).toEqual([]);
      expect(compiled.ok).toBe(true);

      const world = createWorld(31, 'mature');
      const sandbox = createSandbox({ world, scripts: { [snippet.path]: snippet.source } });
      const result = await sandbox.runScripts();
      expect(result.errors).toEqual([]);
      for (let i = 0; i < 3; i += 1) await sandbox.step();
      expect(sandbox.errors()).toEqual([]);
    });
  }
});
