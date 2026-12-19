// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ShadowOpsPanel } from '../../src/ui/ShadowOpsPanel';
import { useSubstrate } from '../../src/ui/store';

beforeEach(async () => {
  await useSubstrate.getState().boot('scratch');
});

afterEach(() => {
  cleanup();
  useSubstrate.getState().sandboxClient?.stop();
});

describe('ShadowOpsPanel', () => {
  it('renders the lineage DAG, relays and triangulation state', () => {
    render(<ShadowOpsPanel open onClose={() => {}} />);
    expect(screen.getByText(/SUPPLY-CHAIN LINEAGE DAG/)).toBeTruthy();
    expect(screen.getAllByText(/VektorFeed-Tier2/).length).toBeGreaterThan(0);
    expect(screen.getByText(/FIBER TAPS/)).toBeTruthy();
    expect(screen.getByText(/DARK CLUSTERS 0\/2/)).toBeTruthy();
    expect(screen.getByText(/ZERO-DAY FUZZER/)).toBeTruthy();
    expect(screen.getByText(/CORPORATE OSINT/)).toBeTruthy();
  });

  it('audits a vendor through a real engine action', async () => {
    render(<ShadowOpsPanel open onClose={() => {}} />);
    const audits = screen.getAllByText('AUDIT');
    const first = audits[0];
    if (!first) throw new Error('missing audit button');
    fireEvent.click(first);
    await waitFor(() =>
      expect(useSubstrate.getState().world.lineage.nodes.some((node) => node.detected)).toBe(true),
    );
  });
});
