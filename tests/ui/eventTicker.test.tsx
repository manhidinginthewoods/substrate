// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { EventTicker, deriveAlerts } from '../../src/ui/EventTicker';
import { useSubstrate } from '../../src/ui/store';
import type { LedgerEvent } from '../../src/engine/types';

function withEvent(event: LedgerEvent): void {
  const world = structuredClone(useSubstrate.getState().world);
  world.events.push(event);
  useSubstrate.setState({
    world,
    revision: useSubstrate.getState().revision + 1,
    selectedRegionId: null,
    ledger: { open: false, tokenOffset: 0, highlightLogId: null },
  });
}

afterEach(() => {
  cleanup();
});

describe('EventTicker', () => {
  it('focuses the referenced region on click', () => {
    withEvent({
      seq: 90001,
      tick: 12,
      stream: 'GRID_TELEMETRY',
      severity: 'warn',
      message: 'Ashburn cooling capped',
      refs: ['us-east-va'],
    });
    render(<EventTicker />);
    fireEvent.click(screen.getByText('Ashburn cooling capped'));
    expect(useSubstrate.getState().selectedRegionId).toBe('us-east-va');
  });

  it('opens the ledger for alerts without a region', () => {
    withEvent({
      seq: 90002,
      tick: 20,
      stream: 'L2_TAPE',
      severity: 'warn',
      message: 'Kestrel cadence fingerprint matched',
      refs: [],
    });
    render(<EventTicker />);
    fireEvent.click(screen.getByText('Kestrel cadence fingerprint matched'));
    expect(useSubstrate.getState().ledger.open).toBe(true);
  });

  it('derives newest-first, deduped, bounded alerts', () => {
    const world = structuredClone(useSubstrate.getState().world);
    world.events.push(
      { seq: 1, tick: 1, stream: 'GRID_TELEMETRY', severity: 'warn', message: 'duplicate cooling warning', refs: [] },
      { seq: 2, tick: 2, stream: 'GRID_TELEMETRY', severity: 'warn', message: 'duplicate cooling warning', refs: [] },
    );
    const alerts = deriveAlerts(world);
    expect(alerts.filter((alert) => alert.message === 'duplicate cooling warning')).toHaveLength(1);
    expect(alerts.length).toBeLessThanOrEqual(8);
  });
});
