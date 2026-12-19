import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const engineDir = join(process.cwd(), 'src', 'engine');
const files = readdirSync(engineDir).filter((f) => f.endsWith('.ts'));

describe('engine purity', () => {
  it('has no React or DOM dependencies', () => {
    expect(files.length).toBeGreaterThan(5);
    for (const file of files) {
      const source = readFileSync(join(engineDir, file), 'utf8');
      for (const banned of ["from 'react'", 'from "react"', 'document.', 'window.', 'localStorage', 'navigator.']) {
        expect(source, `${file} must not contain ${banned}`).not.toContain(banned);
      }
    }
  });

  it('uses no unseeded randomness', () => {
    for (const file of files) {
      const source = readFileSync(join(engineDir, file), 'utf8');
      expect(source, `${file} must not call Math.random`).not.toContain('Math.random');
    }
  });

  it('contains no any escapes in engine contracts', () => {
    for (const file of files) {
      const source = readFileSync(join(engineDir, file), 'utf8');
      expect(source, `${file} must not use : any`).not.toMatch(/:\s*any\b/);
      expect(source, `${file} must not use as any`).not.toMatch(/as\s+any\b/);
    }
  });
});
