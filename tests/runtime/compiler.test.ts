import { describe, expect, it } from 'vitest';
import { compileScript } from '../../src/runtime/compiler';

describe('compileScript', () => {
  it('strips type annotations and interfaces', () => {
    const source = [
      'interface User { name: string; age: number }',
      'type Id = string | number;',
      "const user: User = { name: 'Ada', age: 36 };",
      'function greet(u: User): string { return `hi ${u.name}`; }',
    ].join('\n');

    const result = compileScript(source, 'player.ts');

    expect(result.ok).toBe(true);
    expect(result.diagnostics).toEqual([]);
    expect(result.js).not.toContain('interface User');
    expect(result.js).not.toContain('type Id');
    expect(result.js).toContain("const user = { name: 'Ada', age: 36 };");
    expect(result.js).toContain('function greet(u) {');
  });

  it('keeps async/await and runtime generic code intact', () => {
    const source = [
      'async function load<T>(items: T[]): Promise<T[]> {',
      '  const results = await Promise.resolve(items);',
      '  return results.map((item: T) => item);',
      '}',
      'const cache = new Map<string, number>();',
    ].join('\n');

    const result = compileScript(source, 'player.ts');

    expect(result.ok).toBe(true);
    expect(result.js).toContain('async function load(items)');
    expect(result.js).toContain('await Promise.resolve(items)');
    expect(result.js).toContain('new Map()');
    expect(result.js).not.toContain('<T>');
    expect(result.js).not.toContain('<string, number>');
  });

  it('leaves template literals containing colons untouched', () => {
    const source = 'const label: string = `status: ${ok ? "yes:no" : "no:yes"}`;';

    const result = compileScript(source, 'player.ts');

    expect(result.ok).toBe(true);
    expect(result.js).toBe('const label = `status: ${ok ? "yes:no" : "no:yes"}`;');
  });

  it('reports a syntax error with a source position and no location suffix', () => {
    const source = 'const fine = 1;\nconst broken: = ;';

    const result = compileScript(source, 'player.ts');

    expect(result.ok).toBe(false);
    expect(result.js).toBe('');
    expect(result.diagnostics).toHaveLength(1);
    const diagnostic = result.diagnostics[0];
    expect(diagnostic.severity).toBe('error');
    expect(diagnostic.message.length).toBeGreaterThan(0);
    expect(diagnostic.message).not.toMatch(/\(\d+:\d+\)\s*$/);
    expect(diagnostic.line).toBeGreaterThanOrEqual(1);
    expect(diagnostic.line).toBe(2);
  });

  it('compiles empty and whitespace-only sources to empty js', () => {
    for (const source of ['', '   ', '\n\t\n']) {
      const result = compileScript(source);
      expect(result).toEqual({ ok: true, js: '', diagnostics: [] });
    }
  });
});
