// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { SettingsModal } from '../../src/ui/SettingsModal';
import { useSubstrate } from '../../src/ui/store';

afterEach(() => {
  cleanup();
  useSubstrate.getState().setSettings({ theme: 'obsidian', scanlines: true, reducedMotion: false });
  localStorage.clear();
});

describe('appearance settings', () => {
  it('applies and persists theme and accessibility toggles', () => {
    render(<SettingsModal open onClose={() => {}} />);

    fireEvent.change(screen.getByLabelText('Theme'), { target: { value: 'amber' } });
    expect(useSubstrate.getState().settings.theme).toBe('amber');

    fireEvent.click(screen.getByLabelText('Reduced motion'));
    expect(useSubstrate.getState().settings.reducedMotion).toBe(true);

    const persisted = JSON.parse(localStorage.getItem('substrate.ui.prefs') ?? '{}') as Record<string, unknown>;
    expect(persisted['theme']).toBe('amber');
    expect(persisted['reducedMotion']).toBe(true);
    expect(persisted['scanlines']).toBe(true);
  });
});
