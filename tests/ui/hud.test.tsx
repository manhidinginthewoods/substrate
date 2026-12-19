// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { ContextGaugeBar } from '../../src/ui/ContextGaugeBar';
import { MarketOrderBook } from '../../src/ui/MarketOrderBook';
import { HudWidgets, Sparkline } from '../../src/ui/HudWidgets';
import { useSubstrate } from '../../src/ui/store';
import { fmtMoney, fmtPct, fmtSignedMoney, fmtTokens } from '../../src/ui/format';
import { reportedCalibration } from '../../src/engine/agents';

const DEFAULT_BOOK = 'PRED:AETHERIS_Q3_RELEASE';

afterEach(() => {
  cleanup();
  useSubstrate.setState({
    hudPanels: {},
    contextTelemetry: null,
    ledger: { open: false, tokenOffset: 0, highlightLogId: null },
  });
});

describe('ContextGaugeBar', () => {
  it('renders capital, net $/hr and the context token readout', () => {
    const world = useSubstrate.getState().world;
    const { container } = render(<ContextGaugeBar />);
    const text = container.textContent ?? '';
    expect(text).toContain('CAPITAL');
    expect(text).toContain(fmtMoney(world.player.capital));
    expect(text).toContain('NET $/HR');
    expect(text).toContain(fmtSignedMoney(world.player.netPerHour));
    expect(text).toContain(`${fmtTokens(world.ledger.targetTokens)} / 4,194,304 TOKENS`);
    expect(text).toContain('CACHE HIT ·');
    expect(text).toContain('·/TURN');
    expect(text).toContain('ZERO RAG');
    expect(text).toContain('ERA 3');
  });

  it('opens the ledger at offset 0 when the gauge is clicked', () => {
    render(<ContextGaugeBar />);
    expect(useSubstrate.getState().ledger.open).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Open context ledger' }));
    expect(useSubstrate.getState().ledger.open).toBe(true);
    expect(useSubstrate.getState().ledger.tokenOffset).toBe(0);
  });
});

describe('MarketOrderBook', () => {
  it('renders the best bid, best ask and spread for the default instrument', () => {
    const world = useSubstrate.getState().world;
    const book = world.books[DEFAULT_BOOK];
    const { container } = render(<MarketOrderBook />);
    const text = container.textContent ?? '';
    expect((screen.getByRole('combobox') as HTMLSelectElement).value).toBe(DEFAULT_BOOK);
    expect(text).toContain(book.bids[0].price.toFixed(2));
    expect(text).toContain(book.asks[0].price.toFixed(2));
    expect(text).toContain(`${book.spreadBps.toFixed(1)}bps`);
    expect(text).toContain('KESTREL FRONT-RUN');
  });
});

describe('Sparkline', () => {
  it('draws a deterministic polyline for known values', () => {
    const { container } = render(<Sparkline values={[0, 5, 10]} width={100} height={20} />);
    const line = container.querySelector('polyline');
    expect(line).toBeTruthy();
    expect(line?.getAttribute('points')).toBe('0,20 50,10 100,0');
  });

  it('renders nothing for fewer than two values', () => {
    const { container } = render(<Sparkline values={[]} />);
    expect(container.querySelector('polyline')).toBe(null);
  });
});

describe('HudWidgets', () => {
  it('renders the audit heat vectors plus SLA and reported swarm calibration', () => {
    const world = useSubstrate.getState().world;
    const expectedCalibration =
      world.agents.reduce((sum, agent) => sum + reportedCalibration(agent, world.tick), 0) / world.agents.length;
    const { container } = render(<HudWidgets />);
    const text = container.textContent ?? '';
    expect(text).toContain('GRID TELEMETRY');
    expect(text).toContain('REGULATORY KYC');
    expect(text).toContain('CORPORATE THREAT');
    expect(text).toContain('SLA UPTIME');
    expect(text).toContain('SWARM CAL');
    expect(text).toContain(fmtPct(expectedCalibration, 1));
  });

  it('renders scripted hudPanels, including an injected gauge', () => {
    useSubstrate.setState({
      hudPanels: {
        'panel-gauge': { type: 'gauge', title: 'Injected Gauge', data: { value: 42, max: 100, unit: 'MW' } },
        'panel-alert': { type: 'alert', title: 'Injected Alert', data: 'COOLING MARGIN LOW' },
        'panel-table': { type: 'table', title: 'Injected Table', data: [['tick', 12]] },
        'panel-spark': { type: 'sparkline', title: 'Injected Spark', data: [0, 5, 10] },
      },
    });
    const { container } = render(<HudWidgets />);
    const text = container.textContent ?? '';
    expect(text).toContain('Injected Gauge');
    expect(text).toContain('42 / 100 MW');
    expect(text).toContain('COOLING MARGIN LOW');
    expect(text).toContain('Injected Table');
    expect(text).toContain('tick');
    expect(container.querySelector('svg polyline')).toBeTruthy();
  });
});
