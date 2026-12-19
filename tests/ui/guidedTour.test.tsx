// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

vi.mock('../../src/ui/tourActions', () => ({
  runTourStep: vi.fn(async () => {}),
  openPdfHop: vi.fn(),
  openEvidenceWall: vi.fn(),
  flipDecoys: vi.fn(),
  runScalpel: vi.fn(),
  exportDossier: vi.fn(() => true),
}));

import { GuidedTour } from '../../src/ui/GuidedTour';
import { useSubstrate } from '../../src/ui/store';
import { exportDossier, openEvidenceWall, openPdfHop, runTourStep } from '../../src/ui/tourActions';

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  useSubstrate.setState({ tour: { open: false, step: 1, auto: false } });
});

describe('GuidedTour', () => {
  it('walks five steps and dismisses on SKIP', async () => {
    useSubstrate.setState({ tour: { open: true, step: 1, auto: false } });
    render(<GuidedTour />);

    expect(screen.getByText('THE SILENT BLEED')).toBeTruthy();
    expect(screen.getByText('GUIDED DEMO · 1/5')).toBeTruthy();
    await waitFor(() => expect(runTourStep).toHaveBeenCalledWith(1));

    const steps = [
      [2, '1.84M FORENSICS & EVIDENCE WALL'],
      [3, 'CONTEXT SCALPEL & 90% DECOYS'],
      [4, 'WIRE-LEVEL SAVANT 1.4 PROOF'],
      [5, 'HOT-DEPLOY & RECOVERY'],
    ] as const;
    for (const [step, title] of steps) {
      fireEvent.click(screen.getByText('NEXT'));
      expect(useSubstrate.getState().tour.step).toBe(step);
      expect(screen.getByText(title)).toBeTruthy();
      await waitFor(() => expect(runTourStep).toHaveBeenCalledWith(step));
    }

    fireEvent.click(screen.getByText('SKIP'));
    expect(useSubstrate.getState().tour.open).toBe(false);
  });

  it('opens evidence targets from step 2', () => {
    useSubstrate.setState({ tour: { open: true, step: 2, auto: false } });
    render(<GuidedTour />);
    fireEvent.click(screen.getByText('OPEN EVIDENCE WALL'));
    expect(openEvidenceWall).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByText('OPEN EVIDENCE PDF'));
    expect(openPdfHop).toHaveBeenCalledTimes(1);
  });

  it('exports the dossier from step 5', () => {
    useSubstrate.setState({ tour: { open: true, step: 5, auto: false } });
    render(<GuidedTour />);
    fireEvent.click(screen.getByText('EXPORT DOSSIER PNG'));
    expect(exportDossier).toHaveBeenCalledTimes(1);
    expect(screen.getByText('dossier exported')).toBeTruthy();
  });

  it('toggles AUTO mode', () => {
    useSubstrate.setState({ tour: { open: true, step: 1, auto: false } });
    render(<GuidedTour />);
    fireEvent.click(screen.getByText('AUTO'));
    expect(useSubstrate.getState().tour.auto).toBe(true);
    fireEvent.click(screen.getByText('AUTO'));
    expect(useSubstrate.getState().tour.auto).toBe(false);
  });
});
