// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ScratchQuickstart, quickstartSteps } from '../../src/ui/ScratchQuickstart';
import { useSubstrate } from '../../src/ui/store';

describe('quickstartSteps', () => {
  const base = {
    pods: 5,
    baselinePods: 5,
    activeSlas: 0,
    scriptCount: 4,
    simSpeed: 1,
    bountiesCompleted: 0,
  };

  it('checks each step from live signals', () => {
    expect(quickstartSteps(base).map((step) => step.done)).toEqual([false, false, false, false]);
    const all = quickstartSteps({
      pods: 6,
      baselinePods: 5,
      activeSlas: 1,
      scriptCount: 5,
      simSpeed: 5,
      bountiesCompleted: 1,
    });
    expect(all.every((step) => step.done)).toBe(true);
  });

  it('does not credit capacity without a baseline', () => {
    expect(quickstartSteps({ ...base, baselinePods: null })[0]?.done).toBe(false);
  });
});

describe('ScratchQuickstart', () => {
  beforeEach(async () => {
    await useSubstrate.getState().boot('scratch');
  });

  afterEach(() => {
    cleanup();
    useSubstrate.getState().sandboxClient?.stop();
  });

  it('renders in Scratch and auto-checks provisioning', async () => {
    render(<ScratchQuickstart />);
    expect(screen.getByText(/ERA I QUICKSTART/)).toBeTruthy();
    expect(screen.getByText(/0\/4/)).toBeTruthy();

    await useSubstrate.getState().provisionPod('us-east-va', 'rtx-5090-dual');
    await waitFor(() => expect(screen.getByText(/1\/4/)).toBeTruthy());
  });

  it('is dismissible', () => {
    render(<ScratchQuickstart />);
    fireEvent.click(screen.getByLabelText('Dismiss quickstart'));
    expect(screen.queryByText(/ERA I QUICKSTART/)).toBeNull();
  });
});
