// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MarketOrderBook, estimateSlippageBps } from '../../src/ui/MarketOrderBook';
import { useSubstrate } from '../../src/ui/store';

beforeEach(async () => {
  await useSubstrate.getState().boot('scratch');
});

afterEach(() => {
  cleanup();
  useSubstrate.getState().sandboxClient?.stop();
});

describe('order ticket', () => {
  it('estimates ladder slippage', () => {
    const bps = estimateSlippageBps(
      [
        { price: 100, size: 1 },
        { price: 101, size: 10 },
      ],
      2,
      99.5,
    );
    expect(bps).toBeCloseTo(100.5, 1);
  });

  it('previews slippage and executes a real trade', async () => {
    render(<MarketOrderBook />);
    fireEvent.change(screen.getByLabelText('Order quantity'), { target: { value: '1' } });
    expect(screen.getByText(/~[\d.]+bps/)).toBeTruthy();

    fireEvent.click(screen.getByText('EXECUTE'));
    await waitFor(() => expect(useSubstrate.getState().world.player.tradeTicks.length).toBe(1));
    expect(screen.getByText(/BUY 1 PRED:/)).toBeTruthy();
  });
});
