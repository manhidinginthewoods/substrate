/**
 * Binds the procedural synth to the live world.
 *
 * Audio only starts after the first user gesture (browser autoplay rules).
 * Telemetry is driven by observable state: fleet MW, era, audit heat and the
 * *reported* swarm calibration - never the hidden true calibration.
 */

import { useEffect, useRef } from 'react';
import { createSynthEngine, isWebAudioSupported } from './synthEngine';
import type { SynthEngine } from './synthEngine';
import { useSubstrate } from '../ui/store';
import { reportedCalibration } from '../engine/agents';

let activeSynth: SynthEngine | null = null;

/** The live synth (for meters), or null before the first user gesture. */
export function getActiveSynth(): SynthEngine | null {
  return activeSynth;
}

export function useSubstrateAudio(): void {
  const engineRef = useRef<SynthEngine | null>(null);
  const lastEventSeq = useRef(0);
  const lastSimlabGain = useRef<number | null>(null);
  const lastEra = useRef<string | null>(null);
  const heatLatch = useRef(false);
  const hopCount = useRef(0);

  const settings = useSubstrate((s) => s.settings);
  const booted = useSubstrate((s) => s.booted);
  const revision = useSubstrate((s) => s.revision);
  const streaming = useSubstrate((s) => s.architectMessages.some((m) => m.streaming === true));
  const hopMessages = useSubstrate(
    (s) => s.architectMessages.filter((m) => (m.hops?.length ?? 0) > 0).length,
  );
  const simlabGain = useSubstrate((s) => s.simlab.result?.equityGain ?? null);
  const world = useSubstrate((s) => s.world);

  useEffect(() => {
    if (!isWebAudioSupported()) return;
    const engine = createSynthEngine();
    engineRef.current = engine;
    activeSynth = engine;
    const unlock = (): void => {
      void engine.start();
    };
    window.addEventListener('pointerdown', unlock, { once: true });
    return () => {
      window.removeEventListener('pointerdown', unlock);
      engine.dispose();
      engineRef.current = null;
      activeSynth = null;
    };
  }, []);

  useEffect(() => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.setMix({
      master: settings.masterVolume,
      ambient: settings.ambient,
      percussion: settings.percussion,
      tension: settings.tension,
      arpeggio: settings.arpeggio,
    });
    engine.setMuted(settings.muted);
  }, [settings]);

  useEffect(() => {
    if (!booted) return;
    const engine = engineRef.current;
    if (!engine) return;

    const reported =
      world.agents.length === 0
        ? 1
        : world.agents.reduce((sum, agent) => sum + reportedCalibration(agent, world.tick), 0) /
          world.agents.length;

    engine.update({
      fleetMW: world.metrics.powerMW,
      era: world.era,
      heat: world.metrics.peakHeat,
      drift: Math.max(0, 1 - reported),
      ingesting: streaming,
      tokensIngested: world.ledger.generatedTokens,
    });

    const fresh = world.events.filter((event) => event.seq > lastEventSeq.current);
    if (fresh.length > 0) {
      lastEventSeq.current = Math.max(...fresh.map((event) => event.seq));
      for (const event of fresh.slice(-3)) {
        if (event.stream === 'L2_TAPE') engine.trigger('fill');
        else if (event.stream === 'DARK_FIBER') engine.trigger('tap');
        else if (event.stream === 'SLA_RECEIPTS' && event.severity !== 'info') engine.trigger('breach');
        else if (event.stream === 'ARCHITECT') engine.trigger('deploy');
      }
    }

    if (lastEra.current !== null && lastEra.current !== world.era) engine.trigger('click');
    lastEra.current = world.era;

    if (world.metrics.peakHeat > 80 && !heatLatch.current) {
      engine.trigger('heat');
      heatLatch.current = true;
    }
    if (world.metrics.peakHeat <= 80) heatLatch.current = false;

    if (hopMessages > hopCount.current) {
      engine.trigger('hop');
      hopCount.current = hopMessages;
    }

    if (simlabGain !== null && lastSimlabGain.current !== simlabGain) {
      if (simlabGain > 0) engine.resolveGreen();
      else if (simlabGain < 0) engine.trigger('red');
    }
    lastSimlabGain.current = simlabGain;
  }, [booted, revision, streaming, simlabGain, world, hopMessages]);
}
