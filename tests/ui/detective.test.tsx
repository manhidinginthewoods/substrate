// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { DetectiveControls, DetectiveScoreboard, SAVANT_REFERENCE } from '../../src/ui/DetectiveMode';
import { useSubstrate } from '../../src/ui/store';

afterEach(() => {
  cleanup();
  useSubstrate.getState().dismissDetective();
});

describe('Detective Mode', () => {
  it('locks in with a stopwatch and finishes via CALL SAVANT', () => {
    render(<DetectiveControls />);
    fireEvent.click(screen.getByText('SOLVE IT YOURSELF'));
    expect(useSubstrate.getState().detective.active).toBe(true);
    expect(screen.getByText(/DETECTIVE/)).toBeTruthy();

    fireEvent.click(screen.getByText('CALL SAVANT'));
    expect(useSubstrate.getState().detective.active).toBe(false);
    expect(useSubstrate.getState().detective.outcome).toBe('savant');
  });

  it('renders the debrief against the Savant reference and dismisses', () => {
    useSubstrate.getState().startDetective();
    useSubstrate.getState().finishDetective('solved', 1234);
    render(<DetectiveScoreboard />);

    expect(screen.getByText('DETECTIVE DEBRIEF')).toBeTruthy();
    expect(screen.getByText(`${SAVANT_REFERENCE.seconds}s`)).toBeTruthy();
    expect(screen.getByText('+$1,234')).toBeTruthy();
    expect(screen.getByText('EXPORT DOSSIER PNG')).toBeTruthy();

    fireEvent.click(screen.getByText('CLOSE'));
    expect(useSubstrate.getState().detective.outcome).toBeNull();
  });
});
