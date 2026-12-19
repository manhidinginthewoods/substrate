// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { useSubstrate } from '../../src/ui/store';

beforeEach(async () => {
  await useSubstrate.getState().boot('scratch');
});

afterEach(() => {
  useSubstrate.getState().sandboxClient?.stop();
});

describe('deploy history', () => {
  it('records deploys, caps at 10 and rolls back', async () => {
    useSubstrate.getState().writeScript('/scripts/alpha.ts', 'const a = 1;');
    await useSubstrate.getState().reloadScripts('manual', 'alpha v1');
    expect(useSubstrate.getState().deployHistory).toHaveLength(1);
    const firstId = useSubstrate.getState().deployHistory[0]?.id ?? 0;

    useSubstrate.getState().writeScript('/scripts/alpha.ts', 'const a = 2;');
    await useSubstrate.getState().reloadScripts('manual', 'alpha v2');
    expect(useSubstrate.getState().deployHistory).toHaveLength(2);
    expect(useSubstrate.getState().vfs.read('/scripts/alpha.ts')).toContain('2');

    await useSubstrate.getState().rollbackTo(firstId);
    expect(useSubstrate.getState().vfs.read('/scripts/alpha.ts')).toContain('1');
    expect(useSubstrate.getState().deployHistory[0]?.source).toBe('rollback');

    for (let i = 0; i < 12; i += 1) useSubstrate.getState().recordDeploy('manual', `bulk ${i}`);
    expect(useSubstrate.getState().deployHistory).toHaveLength(10);
  });
});
