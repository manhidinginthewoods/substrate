import { describe, expect, it, vi } from 'vitest';
import {
  arpNotes,
  createSynthEngine,
  droneFrequencies,
  eraFilterCutoff,
  heatFilterSwell,
  isWebAudioSupported,
  midiToFreq,
  tensionGain,
} from '../../src/audio/synthEngine';
import type { SynthTelemetry } from '../../src/audio/synthEngine';

function telemetry(overrides: Partial<SynthTelemetry> = {}): SynthTelemetry {
  return {
    fleetMW: 0,
    era: 'era-1',
    heat: 0,
    drift: 0,
    ingesting: false,
    tokensIngested: 0,
    ...overrides,
  };
}

/** Records every setTargetAtTime call so tests can assert the smoothed value. */
class FakeParam {
  value = 0;
  events: Array<{ method: string; value: number; time: number; constant?: number }> = [];

  setValueAtTime(value: number, time: number): FakeParam {
    this.value = value;
    this.events.push({ method: 'setValueAtTime', value, time });
    return this;
  }

  linearRampToValueAtTime(value: number, time: number): FakeParam {
    this.value = value;
    this.events.push({ method: 'linearRampToValueAtTime', value, time });
    return this;
  }

  exponentialRampToValueAtTime(value: number, time: number): FakeParam {
    this.value = value;
    this.events.push({ method: 'exponentialRampToValueAtTime', value, time });
    return this;
  }

  setTargetAtTime(value: number, time: number, constant: number): FakeParam {
    this.value = value;
    this.events.push({ method: 'setTargetAtTime', value, time, constant });
    return this;
  }

  cancelScheduledValues(time: number): FakeParam {
    this.events.push({ method: 'cancelScheduledValues', value: this.value, time });
    return this;
  }

  lastTarget(): number | null {
    for (let index = this.events.length - 1; index >= 0; index -= 1) {
      if (this.events[index].method === 'setTargetAtTime') return this.events[index].value;
    }
    return null;
  }
}

class FakeNode {
  readonly connections: unknown[] = [];

  connect<T>(target: T): T {
    this.connections.push(target);
    return target;
  }

  disconnect(): void {
    this.connections.length = 0;
  }
}

class FakeGain extends FakeNode {
  readonly gain = new FakeParam();
}

class FakeOscillator extends FakeNode {
  readonly frequency = new FakeParam();
  readonly detune = new FakeParam();
  type: OscillatorType = 'sine';
  readonly start = vi.fn();
  readonly stop = vi.fn();
}

class FakeFilter extends FakeNode {
  readonly frequency = new FakeParam();
  readonly Q = new FakeParam();
  type: BiquadFilterType = 'lowpass';
}

class FakeBufferSource extends FakeNode {
  buffer: AudioBuffer | null = null;
  readonly start = vi.fn();
  readonly stop = vi.fn();
}

class FakeContext {
  currentTime = 0;
  state: AudioContextState = 'suspended';
  readonly sampleRate = 44100;
  readonly destination = {};
  readonly gains: FakeGain[] = [];
  readonly oscillators: FakeOscillator[] = [];
  readonly filters: FakeFilter[] = [];
  readonly bufferSources: FakeBufferSource[] = [];
  readonly resume = vi.fn(async (): Promise<void> => {
    this.state = 'running';
  });
  readonly close = vi.fn(async (): Promise<void> => {
    this.state = 'closed';
  });

  createGain(): FakeGain {
    const node = new FakeGain();
    this.gains.push(node);
    return node;
  }

  createOscillator(): FakeOscillator {
    const node = new FakeOscillator();
    this.oscillators.push(node);
    return node;
  }

  createBiquadFilter(): FakeFilter {
    const node = new FakeFilter();
    this.filters.push(node);
    return node;
  }

  createBufferSource(): FakeBufferSource {
    const node = new FakeBufferSource();
    this.bufferSources.push(node);
    return node;
  }

  createBuffer(channels: number, length: number, sampleRate: number): AudioBuffer {
    const data = Array.from({ length: channels }, () => new Float32Array(length));
    return {
      numberOfChannels: channels,
      length,
      sampleRate,
      duration: length / sampleRate,
      getChannelData: (channel: number): Float32Array => data[channel] ?? data[0],
    } as unknown as AudioBuffer;
  }
}

function asAudioContext(fake: FakeContext): AudioContext {
  return fake as unknown as AudioContext;
}

describe('synth pure helpers', () => {
  it('converts MIDI notes to frequencies', () => {
    expect(midiToFreq(69)).toBe(440);
    expect(midiToFreq(57)).toBeCloseTo(220, 6);
    expect(midiToFreq(81)).toBeCloseTo(880, 6);
  });

  it('shifts the drone pair by era and widens with fleet load', () => {
    const eras = ['era-1', 'era-2', 'era-3', 'era-4', 'era-5'];
    const lows = eras.map((era) => droneFrequencies(era, 0)[0]);
    for (let index = 1; index < lows.length; index += 1) {
      expect(lows[index]).toBeGreaterThan(lows[index - 1]);
    }

    const [quietLow, quietHigh] = droneFrequencies('era-1', 0);
    expect(quietLow).toBeLessThan(quietHigh);
    const [loudLow, loudHigh] = droneFrequencies('era-1', 5000);
    expect(loudHigh - loudLow).toBeGreaterThan(quietHigh - quietLow);

    const cutoffs = eras.map((era) => eraFilterCutoff(era));
    for (let index = 1; index < cutoffs.length; index += 1) {
      expect(cutoffs[index]).toBeGreaterThan(cutoffs[index - 1] ?? 0);
    }
    expect(heatFilterSwell(50)).toBe(0);
    expect(heatFilterSwell(85)).toBeGreaterThan(heatFilterSwell(70));

    const [fallbackLow] = droneFrequencies('unknown-era', Number.NaN);
    expect(fallbackLow).toBeGreaterThan(0);
  });

  it('keeps tension silent below heat 65 and rises toward 0.35', () => {
    expect(tensionGain(0, 50)).toBe(0);
    expect(tensionGain(64.9, 50)).toBe(0);
    expect(tensionGain(Number.NaN, 10)).toBe(0);
    expect(tensionGain(90, 0)).toBeGreaterThan(0);
    expect(tensionGain(100, 100)).toBeLessThanOrEqual(0.35);
    expect(tensionGain(100, 100)).toBeGreaterThan(tensionGain(70, 0));
  });

  it('builds deterministic arp notes inside a sane MIDI range', () => {
    expect(arpNotes(7)).toEqual(arpNotes(7));
    const notes = arpNotes(99);
    expect(notes.length).toBeGreaterThan(0);
    for (const note of notes) {
      expect(Number.isInteger(note)).toBe(true);
      expect(note).toBeGreaterThanOrEqual(24);
      expect(note).toBeLessThanOrEqual(96);
    }
  });

  it('reports Web Audio support without throwing', () => {
    expect(isWebAudioSupported()).toBe(false);
  });
});

describe('createSynthEngine', () => {
  it('builds the four-layer graph and resumes the context', async () => {
    const fake = new FakeContext();
    const engine = createSynthEngine({ contextFactory: () => asAudioContext(fake) });

    await expect(engine.start()).resolves.toBe(true);
    expect(engine.started).toBe(true);
    expect(fake.resume).toHaveBeenCalledTimes(1);
    expect(engine.contextState()).toBe('running');

    // master + four channel gains + layer gains
    expect(fake.gains.length).toBeGreaterThanOrEqual(5);
    // two ambient oscillators, two tension oscillators, one LFO
    expect(fake.oscillators.length).toBeGreaterThanOrEqual(5);
    expect(fake.filters.length).toBeGreaterThanOrEqual(1);

    const master = fake.gains[0];
    expect(master.connections).toContain(fake.destination);
    for (const index of [1, 2, 3, 4]) {
      expect(fake.gains[index].connections).toContain(master);
    }

    engine.dispose();
  });

  it('returns false and degrades to no-ops without Web Audio', async () => {
    const engine = createSynthEngine();
    await expect(engine.start()).resolves.toBe(false);
    expect(engine.started).toBe(false);
    expect(engine.contextState()).toBe('unavailable');

    expect(() => {
      engine.setMuted(true);
      engine.setChannel('ambient', 0.5);
      engine.setMix({ master: 1, ambient: 1, percussion: 1, tension: 1, arpeggio: 1 });
      engine.update(telemetry({ heat: 80, ingesting: true, tokensIngested: 5 }));
      engine.trigger('fill');
      engine.trigger('breach');
      engine.resolveGreen();
      engine.stop();
      engine.setMuted(false);
      engine.dispose();
    }).not.toThrow();

    const throwing = createSynthEngine({
      contextFactory: () => {
        throw new Error('no audio');
      },
    });
    await expect(throwing.start()).resolves.toBe(false);
    expect(throwing.started).toBe(false);

    const broken = createSynthEngine({ contextFactory: () => ({}) as unknown as AudioContext });
    await expect(broken.start()).resolves.toBe(false);
    expect(broken.started).toBe(false);
  });

  it('clamps channel values and applies the full mix', async () => {
    const fake = new FakeContext();
    const engine = createSynthEngine({ contextFactory: () => asAudioContext(fake), mix: { master: 0.5 } });
    await engine.start();
    expect(fake.gains[0].gain.lastTarget()).toBe(0.5);

    engine.setChannel('ambient', 5);
    expect(fake.gains[1].gain.lastTarget()).toBe(1);
    engine.setChannel('ambient', -5);
    expect(fake.gains[1].gain.lastTarget()).toBe(0);

    engine.setMix({ master: 0.9, ambient: 0.1, percussion: 0.2, tension: 0.3, arpeggio: 0.4 });
    expect([0, 1, 2, 3, 4].map((index) => fake.gains[index].gain.lastTarget())).toEqual([0.9, 0.1, 0.2, 0.3, 0.4]);

    engine.dispose();
  });

  it('mutes the master bus', async () => {
    const fake = new FakeContext();
    const engine = createSynthEngine({ contextFactory: () => asAudioContext(fake) });
    await engine.start();

    engine.setMuted(true);
    expect(fake.gains[0].gain.lastTarget()).toBe(0);
    engine.setMuted(false);
    expect(fake.gains[0].gain.lastTarget()).toBe(0.6);

    engine.dispose();
  });

  it('smooths telemetry into the drone and tension layers', async () => {
    const fake = new FakeContext();
    const engine = createSynthEngine({ contextFactory: () => asAudioContext(fake) });

    engine.update(telemetry({ era: 'era-4', fleetMW: 900, heat: 91, drift: 40 }));
    await engine.start();

    const [droneA, droneB] = droneFrequencies('era-4', 900);
    expect(fake.oscillators[0].frequency.lastTarget()).toBe(droneA);
    expect(fake.oscillators[1].frequency.lastTarget()).toBe(droneB);
    expect(fake.gains[6].gain.lastTarget()).toBe(tensionGain(91, 40));
    expect(fake.filters[0].frequency.lastTarget()).toBeCloseTo(
      eraFilterCutoff('era-4') + heatFilterSwell(91),
      5,
    );

    engine.update(telemetry({ era: 'era-2', fleetMW: 0, heat: 40, drift: 0 }));
    expect(fake.oscillators[0].frequency.lastTarget()).toBe(droneFrequencies('era-2', 0)[0]);
    expect(fake.gains[6].gain.lastTarget()).toBe(0);
    expect(fake.filters[0].frequency.lastTarget()).toBeCloseTo(eraFilterCutoff('era-2'), 5);

    engine.dispose();
  });

  it('triggers enveloped percussion bursts', async () => {
    const fake = new FakeContext();
    const engine = createSynthEngine({ contextFactory: () => asAudioContext(fake) });
    await engine.start();

    const filtersBefore = fake.filters.length;
    engine.trigger('fill');
    expect(fake.bufferSources).toHaveLength(1);
    expect(fake.bufferSources[0].start).toHaveBeenCalled();
    expect(fake.filters.length).toBe(filtersBefore + 1);

    engine.trigger('tap');
    expect(fake.bufferSources).toHaveLength(2);

    const beforeDeploy = fake.oscillators.length;
    engine.trigger('deploy');
    expect(fake.oscillators.length).toBe(beforeDeploy + 1);
    expect(fake.oscillators[beforeDeploy].start).toHaveBeenCalled();

    const beforeBreach = fake.oscillators.length;
    engine.trigger('breach');
    expect(fake.oscillators.length).toBe(beforeBreach + 1);

    const beforeHop = fake.oscillators.length;
    engine.trigger('hop');
    expect(fake.oscillators.length).toBe(beforeHop + 1);

    const beforeGreen = fake.oscillators.length;
    engine.trigger('green');
    expect(fake.oscillators.length).toBe(beforeGreen + 2);
    const beforeRed = fake.oscillators.length;
    engine.trigger('red');
    expect(fake.oscillators.length).toBe(beforeRed + 2);

    const beforeHeat = fake.oscillators.length;
    engine.trigger('heat');
    expect(fake.oscillators.length).toBe(beforeHeat + 1);

    const beforeClick = fake.oscillators.length;
    engine.trigger('click');
    expect(fake.oscillators.length).toBe(beforeClick + 1);

    engine.dispose();
  });

  it('schedules arpeggios while ingesting and resolves into an emerald chord', async () => {
    vi.useFakeTimers();
    try {
      const fake = new FakeContext();
      const engine = createSynthEngine({ contextFactory: () => asAudioContext(fake) });
      await engine.start();

      const beforeArp = fake.oscillators.length;
      engine.update(telemetry({ ingesting: true, tokensIngested: 42 }));
      expect(vi.getTimerCount()).toBe(1);
      expect(fake.oscillators.length).toBeGreaterThan(beforeArp);

      const beforeChord = fake.oscillators.length;
      engine.resolveGreen();
      expect(vi.getTimerCount()).toBe(0);
      expect(fake.oscillators.length - beforeChord).toBe(4);
    } finally {
      vi.useRealTimers();
    }
  });

  it('disposes oscillators, timers and the context', async () => {
    vi.useFakeTimers();
    try {
      const fake = new FakeContext();
      const engine = createSynthEngine({ contextFactory: () => asAudioContext(fake) });
      await engine.start();
      engine.update(telemetry({ ingesting: true }));
      expect(vi.getTimerCount()).toBe(1);

      const ambient = fake.oscillators[0];
      engine.dispose();
      expect(vi.getTimerCount()).toBe(0);
      expect(ambient.stop).toHaveBeenCalled();
      expect(fake.close).toHaveBeenCalledTimes(1);
      expect(engine.started).toBe(false);

      engine.dispose();
      expect(fake.close).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });
});
