// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { InterceptsInbox, deriveIntercepts } from '../../src/ui/InterceptsInbox';
import { useSubstrate } from '../../src/ui/store';

beforeEach(async () => {
  await useSubstrate.getState().boot('scratch');
});

afterEach(() => {
  cleanup();
  useSubstrate.getState().sandboxClient?.stop();
});

function armRivals(): void {
  const state = useSubstrate.getState();
  const kestrel = state.world.rivals.kestrel;
  kestrel.revealed = true;
  kestrel.intel.regularity = 0.8;
  kestrel.intel.frontRunBps = 6;
  state.world.audit.regulatoryKyc = 80;
  useSubstrate.setState({ revision: state.revision + 1 });
}

describe('deriveIntercepts', () => {
  it('is state-triggered and deterministic', () => {
    armRivals();
    const world = useSubstrate.getState().world;
    const first = deriveIntercepts(world);
    const second = deriveIntercepts(world);
    expect(first.map((m) => m.id)).toEqual(second.map((m) => m.id));
    expect(first.map((m) => m.id)).toContain('kestrel-cadence');
    expect(first.map((m) => m.id)).toContain('sga-subpoena');
    expect(first.length).toBeLessThanOrEqual(5);
  });

  it('stays quiet when nothing is triggering', () => {
    const world = useSubstrate.getState().world;
    for (const rival of Object.values(world.rivals)) rival.revealed = false;
    world.audit.regulatoryKyc = 0;
    world.audit.corporateThreat = 0;
    expect(deriveIntercepts(world)).toHaveLength(0);
  });
});

describe('InterceptsInbox', () => {
  it('renders rival messages and dispatches a real response', async () => {
    armRivals();
    render(<InterceptsInbox />);
    expect(screen.getByText('KESTREL QUANT')).toBeTruthy();
    expect(screen.getByText('SOVEREIGN GRID AUTHORITY')).toBeTruthy();

    const accepts = screen.getAllByText('ACCEPT');
    const first = accepts[0];
    if (!first) throw new Error('missing ACCEPT');
    fireEvent.click(first);

    await waitFor(() =>
      expect(useSubstrate.getState().world.rivals.kestrel.intel['handled:kestrel-cadence']).toBe(1),
    );
    expect(screen.getAllByText('HANDLED').length).toBeGreaterThan(0);
  });
});
