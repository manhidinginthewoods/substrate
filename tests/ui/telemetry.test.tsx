// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MultiSeriesChart, TelemetryCharts } from '../../src/ui/TelemetryCharts';
import { useSubstrate } from '../../src/ui/store';
import type { TelemetrySample } from '../../src/ui/store';

function sample(tick: number, capital: number): TelemetrySample {
  return {
    tick,
    capital,
    netPerHour: capital / 10,
    gridTelemetry: 20 + tick,
    regulatoryKyc: 10,
    corporateThreat: 5,
    trueCalibration: 0.8,
    selfConfidence: 0.95,
    verifiedCalibration: tick % 2 === 0 ? 0.7 : null,
  };
}

beforeEach(async () => {
  await useSubstrate.getState().boot('scratch');
});

afterEach(() => {
  cleanup();
  useSubstrate.getState().sandboxClient?.stop();
});

describe('MultiSeriesChart', () => {
  it('draws deterministic polylines', () => {
    const { container } = render(
      <MultiSeriesChart
        series={[
          { label: 'a', color: '#22d3ee', values: [0, 10, 5] },
          { label: 'b', color: '#f59e0b', values: [1, 2, 3] },
        ]}
        width={100}
        height={50}
        domain={[0, 10]}
      />,
    );
    const lines = container.querySelectorAll('polyline');
    expect(lines).toHaveLength(2);
    expect(lines[0]?.getAttribute('points')).toBe('0.0,50.0 50.0,0.0 100.0,25.0');
  });

  it('reports empty series honestly', () => {
    render(<MultiSeriesChart series={[{ label: 'a', color: '#fff', values: [1] }]} />);
    expect(screen.getByText('no samples')).toBeTruthy();
  });
});

describe('TelemetryCharts', () => {
  it('renders the injected rolling history', () => {
    useSubstrate.setState({ history: [sample(1, 1000), sample(2, 1200), sample(3, 1100)] });
    render(<TelemetryCharts />);
    expect(screen.getByText(/LAST 3 TICKS/)).toBeTruthy();
    expect(screen.getByText('CAPITAL')).toBeTruthy();
    expect(screen.getByText('AUDIT HEAT')).toBeTruthy();
    expect(screen.getByText('CALIBRATION')).toBeTruthy();
  });

  it('gates the ground-truth line behind FORENSIC X-RAY', () => {
    useSubstrate.setState({ history: [sample(1, 1000), sample(2, 1200)], forensicXray: false });
    render(<TelemetryCharts />);
    expect(screen.queryByText('TRUE · X-RAY')).toBeNull();
    fireEvent.click(screen.getByText(/FORENSIC X-RAY/));
    expect(useSubstrate.getState().forensicXray).toBe(true);
    expect(screen.getByText('TRUE · X-RAY')).toBeTruthy();
  });

  it('is fed by real ticks and cleared on boot', async () => {
    expect(useSubstrate.getState().history).toHaveLength(0);
    await useSubstrate.getState().tick();
    await useSubstrate.getState().tick();
    const history = useSubstrate.getState().history;
    expect(history).toHaveLength(2);
    expect(history[1]?.tick).toBeGreaterThan(history[0]?.tick ?? 0);

    await useSubstrate.getState().boot('scratch');
    expect(useSubstrate.getState().history).toHaveLength(0);
  });
});
