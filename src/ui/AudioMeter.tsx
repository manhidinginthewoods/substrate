/**
 * AudioMeter - a tiny 12-bar spectrum readout for the shell header.
 *
 * Reads the live synth's AnalyserNode tap. Renders static muted bars when
 * audio is muted, reduced motion is on, or nothing is playing (jsdom/headless).
 */

import { useEffect, useRef, useState } from 'react';
import { useSubstrate } from './store';
import { getActiveSynth } from '../audio/useSubstrateAudio';

export function AudioMeter({ bins = 12 }: { bins?: number }) {
  const reducedMotion = useSubstrate((s) => s.settings.reducedMotion);
  const muted = useSubstrate((s) => s.settings.muted);
  const [levels, setLevels] = useState<number[]>(() => new Array<number>(bins).fill(0));
  const frame = useRef<number | null>(null);

  useEffect(() => {
    if (reducedMotion || muted || !getActiveSynth()) {
      setLevels(new Array<number>(bins).fill(0));
      return;
    }
    const tick = (): void => {
      const synth = getActiveSynth();
      setLevels(synth ? synth.sampleSpectrum(bins) : new Array<number>(bins).fill(0));
      frame.current = requestAnimationFrame(tick);
    };
    frame.current = requestAnimationFrame(tick);
    return () => {
      if (frame.current !== null) cancelAnimationFrame(frame.current);
    };
  }, [bins, reducedMotion, muted]);

  return (
    <div
      aria-label="audio spectrum"
      data-testid="audio-meter"
      className="flex h-4 items-end gap-[2px]"
    >
      {levels.map((level, index) => (
        <span
          key={index}
          className="w-[3px] rounded-sm bg-phosphor/80"
          style={{ height: `${Math.max(8, Math.round(level * 100))}%` }}
        />
      ))}
    </div>
  );
}
