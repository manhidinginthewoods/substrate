// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { AudioMeter } from '../../src/ui/AudioMeter';
import { useSubstrate } from '../../src/ui/store';

afterEach(() => {
  cleanup();
  useSubstrate.getState().setSettings({ reducedMotion: false, muted: true });
});

describe('AudioMeter', () => {
  it('renders twelve muted bars headlessly without crashing', () => {
    render(<AudioMeter />);
    const meter = screen.getByTestId('audio-meter');
    expect(meter.children).toHaveLength(12);
    for (const bar of Array.from(meter.children)) {
      expect((bar as HTMLElement).style.height).toBe('8%');
    }
  });

  it('stays static under reduced motion', () => {
    useSubstrate.getState().setSettings({ reducedMotion: true });
    render(<AudioMeter bins={8} />);
    expect(screen.getByTestId('audio-meter').children).toHaveLength(8);
  });
});
