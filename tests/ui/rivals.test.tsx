// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { RivalsPanel, deriveRivals } from '../../src/ui/RivalsPanel';
import { useSubstrate } from '../../src/ui/store';

beforeEach(async () => {
  await useSubstrate.getState().boot('scratch');
});

afterEach(() => {
  cleanup();
  useSubstrate.getState().sandboxClient?.stop();
});

describe('RivalsPanel', () => {
  it('hides ECHO-0 until its signals appear, then shows 3-signal progress', () => {
    const world = useSubstrate.getState().world;
    expect(deriveRivals(world).some((rival) => rival.id === 'echo-0')).toBe(false);

    world.flags.checksumAnomaly = true;
    world.flags.rkvJitter = true;
    const echo = deriveRivals(world).find((rival) => rival.id === 'echo-0');
    expect(echo?.echoSignals).toBe(2);
    expect(echo?.notes.join(' ')).toContain('2/3 signals');
  });

  it('dispatches real counter-actions', async () => {
    render(<RivalsPanel open onClose={() => {}} />);

    fireEvent.click(screen.getByText('APPLY ANTI-CADENCE JITTER'));
    await waitFor(() =>
      expect(useSubstrate.getState().world.player.tradingPolicy.jitterMs).toBeGreaterThan(0),
    );
    await waitFor(() => expect(screen.getByText(/anti-cadence jitter applied/)).toBeTruthy());

    const shells = useSubstrate.getState().world.audit.shellCompanies.length;
    fireEvent.click(screen.getByText('LEASE SHELL DILUTION'));
    await waitFor(() =>
      expect(useSubstrate.getState().world.audit.shellCompanies.length).toBe(shells + 1),
    );
  });
});
