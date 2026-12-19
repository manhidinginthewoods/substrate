// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { CrisisForge } from '../../src/ui/CrisisForge';
import { useSubstrate } from '../../src/ui/store';

afterEach(() => {
  cleanup();
  useSubstrate.getState().sandboxClient?.stop();
});

describe('CrisisForge', () => {
  it('renders nothing when closed', () => {
    const { container } = render(<CrisisForge open={false} onClose={() => {}} />);
    expect(container.textContent).toBe('');
  });

  it('requires 2-4 vectors and forges a fresh world', async () => {
    const onClose = vi.fn();
    render(<CrisisForge open onClose={onClose} />);

    expect((screen.getByText('FORGE') as HTMLButtonElement).disabled).toBe(false);

    // Down to one vector -> disabled.
    fireEvent.click(screen.getByLabelText('Vendor Poison'));
    expect((screen.getByText('FORGE') as HTMLButtonElement).disabled).toBe(true);

    // Up to three -> enabled again.
    fireEvent.click(screen.getByLabelText('Honeypot Trap'));
    fireEvent.click(screen.getByLabelText('ECHO-0 Signal'));
    expect((screen.getByText('FORGE') as HTMLButtonElement).disabled).toBe(false);

    fireEvent.change(screen.getByLabelText('Forge seed'), { target: { value: '99' } });
    fireEvent.click(screen.getByText('FORGE'));

    await waitFor(() => expect(useSubstrate.getState().booted).toBe(true));
    expect(useSubstrate.getState().world.ledger.targetTokens).toBe(1_842_610);
    expect(useSubstrate.getState().activeCrisis).toBe('crisis-3-honeypot-checkpoint');
    expect(onClose).toHaveBeenCalled();
  });
});
