// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { ScriptProfilerTab } from '../../src/ui/ScriptProfilerTab';
import { useSubstrate } from '../../src/ui/store';

const profiles = [
  { script: '/scripts/trader.ts', spans: 4, flops: 120, peakVramGB: 22, durationMs: 8, roiPerHour: 12 },
  { script: '/scripts/verifier.ts', spans: 2, flops: 60, peakVramGB: 6, durationMs: 2, roiPerHour: -3 },
];

const logs = [
  { script: '/scripts/trader.ts', level: 'info' as const, message: 'slice filled', tick: 3 },
  { script: '/scripts/verifier.ts', level: 'warn' as const, message: 'consensus gap 0.12', tick: 3 },
  { script: '/scripts/verifier.ts', level: 'error' as const, message: 'boom', tick: 4 },
  { script: '/scripts/grid.ts', level: 'crit' as const, message: 'thermal cap', tick: 4 },
];

afterEach(() => {
  cleanup();
  useSubstrate.setState({ scriptProfiles: [], scriptLogs: [] });
});

describe('ScriptProfilerTab', () => {
  it('renders latency bars, spans and ROI rows', () => {
    useSubstrate.setState({ scriptProfiles: profiles });
    render(<ScriptProfilerTab />);
    expect(screen.getByText('/scripts/trader.ts')).toBeTruthy();
    expect(screen.getByText('8.00ms')).toBeTruthy();
    expect(screen.getByText(/4 spans/)).toBeTruthy();
    expect(screen.getAllByText(/\$\/hr per MW/).length).toBeGreaterThan(0);
  });

  it('filters the console by level and script path', () => {
    useSubstrate.setState({ scriptLogs: logs });
    render(<ScriptProfilerTab />);
    expect(screen.getByText('slice filled')).toBeTruthy();

    fireEvent.click(screen.getByText('WARN'));
    expect(screen.queryByText('slice filled')).toBeNull();
    expect(screen.getByText('consensus gap 0.12')).toBeTruthy();

    fireEvent.change(screen.getByLabelText('Filter logs by script path'), {
      target: { value: 'grid' },
    });
    expect(screen.queryByText('consensus gap 0.12')).toBeNull();
    expect(screen.queryByText('thermal cap')).toBeNull(); // filtered out by WARN level

    fireEvent.click(screen.getByText('ALL'));
    expect(screen.getByText('thermal cap')).toBeTruthy();
  });

  it('clears the console', () => {
    useSubstrate.setState({ scriptLogs: logs });
    render(<ScriptProfilerTab />);
    fireEvent.click(screen.getByText('CLEAR'));
    expect(useSubstrate.getState().scriptLogs).toHaveLength(0);
    expect(screen.getByText('no matching log lines')).toBeTruthy();
  });
});
