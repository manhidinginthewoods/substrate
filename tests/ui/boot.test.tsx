// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { BootOverlay } from '../../src/ui/BootOverlay';
import { SettingsModal } from '../../src/ui/SettingsModal';
import { useSubstrate } from '../../src/ui/store';
import type { UiSettings } from '../../src/ui/store';

const FACTORY_SETTINGS: UiSettings = {
  apiKey: '',
  baseUrl: '',
  endpointMode: 'direct',
  snapEnabled: false,
  maxDrawdown: 0.35,
  maxAuditHeat: 80,
  masterVolume: 0.6,
  ambient: 0.7,
  percussion: 0.8,
  tension: 0.6,
  arpeggio: 0.5,
  muted: false,
  theme: 'obsidian',
  scanlines: true,
  reducedMotion: false,
};

beforeEach(() => {
  localStorage.clear();
  useSubstrate.setState({ booted: false, preset: 'crisis', settings: { ...FACTORY_SETTINGS } });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('BootOverlay', () => {
  it('eases the token counter to 1,842,610 and shows both doors', () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
    render(<BootOverlay />);

    expect(screen.getByText('1,200,000')).toBeTruthy();
    expect(screen.getByText('TOKENS PRE-LOADED · ZERO RAG')).toBeTruthy();

    act(() => {
      vi.advanceTimersByTime(2600);
    });

    expect(screen.getByText('1,842,610')).toBeTruthy();
    expect(
      screen.getByRole('button', {
        name: 'ENTER LIVE CRISIS - 1.84M TOKENS PRE-LOADED (ZERO API KEY NEEDED)',
      }),
    ).toBeTruthy();
    expect(screen.getByRole('button', { name: 'START FROM SCRATCH - ERA I (2027)' })).toBeTruthy();
  });

  it('boots the scratch door into Era I', async () => {
    const user = userEvent.setup();
    render(<BootOverlay />);

    await user.click(screen.getByRole('button', { name: 'START FROM SCRATCH - ERA I (2027)' }));

    await waitFor(() => expect(useSubstrate.getState().booted).toBe(true), { timeout: 5000 });
    expect(useSubstrate.getState().preset).toBe('scratch');
    expect(useSubstrate.getState().world.era).toBe('era-1');
  });
});

describe('SettingsModal', () => {
  it('renders nothing when closed', () => {
    render(<SettingsModal open={false} onClose={() => {}} />);
    expect(screen.queryByText('SETTINGS')).toBeNull();
  });

  it('writes the API key and endpoint mode straight into the store', async () => {
    const user = userEvent.setup();
    render(<SettingsModal open onClose={() => {}} />);

    await user.type(screen.getByLabelText('API key'), 'sk-live-test');
    expect(useSubstrate.getState().settings.apiKey).toBe('sk-live-test');

    fireEvent.change(screen.getByLabelText('Endpoint mode'), { target: { value: 'gateway' } });
    expect(useSubstrate.getState().settings.endpointMode).toBe('gateway');
  });

  it('applies doctrine guardrails on SAVE and closes', () => {
    const onClose = vi.fn();
    render(<SettingsModal open onClose={onClose} />);

    fireEvent.change(screen.getByLabelText('Max drawdown'), { target: { value: '0.5' } });
    fireEvent.change(screen.getByLabelText('Max audit heat'), { target: { value: '70' } });
    expect(useSubstrate.getState().settings.maxDrawdown).toBe(0.5);
    expect(useSubstrate.getState().settings.maxAuditHeat).toBe(70);

    fireEvent.click(screen.getByRole('button', { name: 'SAVE' }));

    expect(onClose).toHaveBeenCalledTimes(1);
    expect(useSubstrate.getState().world.player.doctrineGuardrails).toEqual({
      maxDrawdown: 0.5,
      maxAuditHeat: 70,
    });
  });
});
