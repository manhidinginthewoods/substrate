/**
 * Four-layer procedural Web Audio synthesizer for the cyberdeck UI.
 *
 * Every sound is synthesized at runtime - no MP3/WAV assets ship with the app.
 * The engine only touches standard Web Audio node factories, so tests inject a
 * fake AudioContext and run under Node/jsdom. Unsupported environments degrade
 * to no-ops: nothing here ever throws because audio is unavailable.
 *
 * Layers:
 *  - ambient:    detuned sine + sawtooth drone through a lowpass, driven by era and fleet load
 *  - percussion: short enveloped noise/blip bursts fired by trigger()
 *  - tension:    detuned subharmonic pair whose gain tracks heat and drift, with a slow LFO
 *  - arpeggio:   lookahead scheduler that plucks arpNotes() while tokens are ingesting
 */

export type SynthChannel = 'master' | 'ambient' | 'percussion' | 'tension' | 'arpeggio';

/** One-shot cues fired by game events. */
export type SynthCue = 'fill' | 'tap' | 'deploy' | 'breach' | 'hop' | 'green' | 'red' | 'heat' | 'click';

export interface SynthMix {
  master: number;
  ambient: number;
  percussion: number;
  tension: number;
  arpeggio: number;
}

export interface SynthTelemetry {
  fleetMW: number;
  era: string;
  heat: number;
  drift: number;
  ingesting: boolean;
  tokensIngested: number;
}

export interface SynthEngine {
  readonly started: boolean;
  start(): Promise<boolean>;
  stop(): void;
  setMuted(muted: boolean): void;
  setChannel(channel: SynthChannel, value: number): void;
  setMix(mix: SynthMix): void;
  update(telemetry: SynthTelemetry): void;
  trigger(kind: SynthCue): void;
  /** Normalized frequency bins (0..1). Zeros when muted, unsupported or headless. */
  sampleSpectrum(bins?: number): number[];
  resolveGreen(): void;
  dispose(): void;
  contextState(): string;
}

export interface SynthOptions {
  contextFactory?: () => AudioContext;
  mix?: Partial<SynthMix>;
}

const DEFAULT_MIX: SynthMix = { master: 0.6, ambient: 0.7, percussion: 0.8, tension: 0.6, arpeggio: 0.5 };

const DEFAULT_TELEMETRY: SynthTelemetry = {
  fleetMW: 0,
  era: 'era-1',
  heat: 0,
  drift: 0,
  ingesting: false,
  tokensIngested: 0,
};

const CHANNELS: readonly SynthChannel[] = ['master', 'ambient', 'percussion', 'tension', 'arpeggio'];

/** Era base notes in MIDI: A2, C3, D#3, F#3, A3. */
const ERA_BASE_MIDI: Readonly<Record<number, number>> = { 1: 45, 2: 48, 3: 51, 4: 54, 5: 57 };

const ARP_SHAPE: readonly number[] = [0, 3, 7, 10, 12, 15, 19, 22];
const ARP_ROOT_MIDI = 57;
const ARP_INTERVAL_MS = 50;
const ARP_LOOKAHEAD = 0.12;
const ARP_STEP_SECONDS = 0.16;

/** E major - the emerald resolution chord (E4, G#4, B4, E5). */
const EMERALD_CHORD: readonly number[] = [64, 68, 71, 76];

const EPSILON = 0.0001;

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
}

function eraBaseMidi(era: string): number {
  const match = /(\d+)/.exec(era);
  const level = match ? Number(match[1]) : 1;
  return ERA_BASE_MIDI[Math.min(5, Math.max(1, level))];
}

function normalizeMix(partial: Partial<SynthMix>): SynthMix {
  return {
    master: clamp01(partial.master ?? DEFAULT_MIX.master),
    ambient: clamp01(partial.ambient ?? DEFAULT_MIX.ambient),
    percussion: clamp01(partial.percussion ?? DEFAULT_MIX.percussion),
    tension: clamp01(partial.tension ?? DEFAULT_MIX.tension),
    arpeggio: clamp01(partial.arpeggio ?? DEFAULT_MIX.arpeggio),
  };
}

/** Ambient bed level rises with fleet load and stays clamped. */
function ambientLevelFor(fleetMW: number): number {
  const load = Number.isFinite(fleetMW) ? Math.max(fleetMW, 0) : 0;
  return Math.min(0.5, 0.08 + load / 5000);
}

function resolveContext(factory?: () => AudioContext): AudioContext | null {
  try {
    if (factory) return factory() ?? null;
    if (typeof globalThis.AudioContext !== 'function') return null;
    return new globalThis.AudioContext();
  } catch {
    return null;
  }
}

export function midiToFreq(midi: number): number {
  return 440 * 2 ** ((midi - 69) / 12);
}

/**
 * The two drone frequencies for an era, detuned further as the fleet load grows.
 * Era shifts the base note: era-1 A2, era-2 C3, era-3 D#3, era-4 F#3, era-5 A3.
 */
export function droneFrequencies(era: string, fleetMW: number): [number, number] {
  const base = midiToFreq(eraBaseMidi(era));
  const load = Number.isFinite(fleetMW) ? Math.min(Math.max(fleetMW, 0), 50000) : 0;
  const spread = 0.004 + (load / 50000) * 0.008;
  return [round3(base * (1 - spread)), round3(base * (1 + spread))];
}

/** Tension bed gain: silent below heat 65, rising toward 0.35 as heat and drift climb. */
export function tensionGain(heat: number, drift: number): number {
  const safeHeat = Number.isFinite(heat) ? heat : 0;
  if (safeHeat < 65) return 0;
  const heatFactor = Math.min((safeHeat - 65) / 35, 1);
  const safeDrift = Number.isFinite(drift) ? Math.min(Math.abs(drift), 100) / 100 : 0;
  return round3(Math.min(0.35, 0.35 * heatFactor * (0.7 + 0.3 * safeDrift)));
}

/** Harmonic voicing: the low-pass opens as the era advances (Era I -> V). */
export function eraFilterCutoff(era: string): number {
  const index = Math.max(1, Math.min(5, Number.parseInt(era.slice(-1), 10) || 1));
  return 420 + index * 160;
}

/** Smooth low-pass swell as audit heat climbs from 60 to 85. */
export function heatFilterSwell(heat: number): number {
  const t = Math.max(0, Math.min(1, (heat - 60) / 25));
  return round3(t * t * 900);
}

/** Deterministic eight-note arpeggio inside a sane MIDI range (24..96). */
export function arpNotes(seed: number): number[] {
  const normalized = Number.isFinite(seed) ? Math.abs(Math.floor(seed)) : 0;
  let state = (normalized % 2147483646) + 1;
  const rand = (): number => {
    state = (state * 48271) % 2147483647;
    return state / 2147483647;
  };
  const notes: number[] = [];
  for (let index = 0; index < 8; index += 1) {
    const step = ARP_SHAPE[Math.floor(rand() * ARP_SHAPE.length)];
    const octave = index >= 4 ? 12 : 0;
    const lift = rand() > 0.78 ? 12 : 0;
    notes.push(Math.min(96, Math.max(24, ARP_ROOT_MIDI + step + octave + lift)));
  }
  return notes;
}

export function isWebAudioSupported(): boolean {
  try {
    if (typeof window === 'undefined') return false;
    return typeof globalThis.AudioContext === 'function';
  } catch {
    return false;
  }
}

interface LayerGraph {
  master: GainNode;
  ambient: GainNode;
  percussion: GainNode;
  tension: GainNode;
  arpeggio: GainNode;
  ambientLevel: GainNode;
  ambientFilter: BiquadFilterNode;
  ambientOscA: OscillatorNode;
  ambientOscB: OscillatorNode;
  tensionLevel: GainNode;
  tensionOscA: OscillatorNode;
  tensionOscB: OscillatorNode;
  tensionLfo: OscillatorNode;
  tensionLfoDepth: GainNode;
  analyser: AnalyserNode | null;
}

interface EngineState {
  ctx: AudioContext | null;
  graph: LayerGraph | null;
  started: boolean;
  disposed: boolean;
  muted: boolean;
  mix: SynthMix;
  telemetry: SynthTelemetry;
  oscillators: OscillatorNode[];
  arpTimer: ReturnType<typeof setInterval> | null;
  arpStep: number;
  nextArpTime: number;
}

export function createSynthEngine(options: SynthOptions = {}): SynthEngine {
  const state: EngineState = {
    ctx: null,
    graph: null,
    started: false,
    disposed: false,
    muted: false,
    mix: normalizeMix(options.mix ?? {}),
    telemetry: { ...DEFAULT_TELEMETRY },
    oscillators: [],
    arpTimer: null,
    arpStep: 0,
    nextArpTime: 0,
  };

  const channelNode = (channel: SynthChannel): GainNode | null => {
    const graph = state.graph;
    if (!graph) return null;
    const nodes: Record<SynthChannel, GainNode> = {
      master: graph.master,
      ambient: graph.ambient,
      percussion: graph.percussion,
      tension: graph.tension,
      arpeggio: graph.arpeggio,
    };
    return nodes[channel];
  };

  const applyChannel = (channel: SynthChannel): void => {
    const node = channelNode(channel);
    const ctx = state.ctx;
    if (!node || !ctx) return;
    const target = channel === 'master' ? (state.muted ? 0 : state.mix.master) : state.mix[channel];
    node.gain.setTargetAtTime(target, ctx.currentTime, 0.03);
  };

  const applyMix = (): void => {
    for (const channel of CHANNELS) applyChannel(channel);
  };

  const pluck = (midi: number, at: number): void => {
    const ctx = state.ctx;
    const graph = state.graph;
    if (!ctx || !graph) return;
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(midiToFreq(midi), at);
    const env = ctx.createGain();
    env.gain.setValueAtTime(EPSILON, at);
    env.gain.exponentialRampToValueAtTime(0.18, at + 0.01);
    env.gain.exponentialRampToValueAtTime(EPSILON, at + 0.22);
    osc.connect(env);
    env.connect(graph.arpeggio);
    osc.start(at);
    osc.stop(at + 0.24);
  };

  const scheduleArp = (): void => {
    const ctx = state.ctx;
    if (!ctx) return;
    const horizon = ctx.currentTime + ARP_LOOKAHEAD;
    const notes = arpNotes(Math.floor(state.telemetry.tokensIngested));
    let guard = 0;
    while (state.nextArpTime < horizon && guard < 16) {
      pluck(notes[state.arpStep % notes.length], state.nextArpTime);
      state.arpStep += 1;
      state.nextArpTime += ARP_STEP_SECONDS;
      guard += 1;
    }
  };

  const startArp = (): void => {
    const ctx = state.ctx;
    if (!ctx || state.arpTimer !== null) return;
    state.nextArpTime = ctx.currentTime + 0.05;
    state.arpStep = 0;
    state.arpTimer = setInterval(scheduleArp, ARP_INTERVAL_MS);
    scheduleArp();
  };

  const stopArp = (): void => {
    if (state.arpTimer === null) return;
    clearInterval(state.arpTimer);
    state.arpTimer = null;
  };

  const applyTelemetry = (): void => {
    const graph = state.graph;
    const ctx = state.ctx;
    if (!graph || !ctx) return;
    const at = ctx.currentTime;
    const { era, fleetMW, heat, drift } = state.telemetry;
    const [droneA, droneB] = droneFrequencies(era, fleetMW);
    graph.ambientOscA.frequency.setTargetAtTime(droneA, at, 0.08);
    graph.ambientOscB.frequency.setTargetAtTime(droneB, at, 0.08);
    graph.ambientFilter.frequency.setTargetAtTime(
      eraFilterCutoff(era) + heatFilterSwell(heat),
      at,
      0.25,
    );
    graph.ambientLevel.gain.setTargetAtTime(ambientLevelFor(fleetMW), at, 0.12);
    graph.tensionLevel.gain.setTargetAtTime(tensionGain(heat, drift), at, 0.15);
    graph.tensionLfoDepth.gain.setTargetAtTime(4 + clamp01(Math.abs(drift) / 100) * 8, at, 0.2);
    if (state.telemetry.ingesting) startArp();
    else stopArp();
  };

  const buildGraph = (ctx: AudioContext): LayerGraph => {
    const at = ctx.currentTime;
    // Mix bus first: tests rely on master=0, ambient=1, percussion=2, tension=3, arpeggio=4.
    const master = ctx.createGain();
    const ambient = ctx.createGain();
    const percussion = ctx.createGain();
    const tension = ctx.createGain();
    const arpeggio = ctx.createGain();

    // Ease the master bus in: a hard gain step on the first user gesture pops.
    master.gain.setValueAtTime(0, at);
    master.gain.setTargetAtTime(clamp01(state.muted ? 0 : state.mix.master), at, 0.4);
    ambient.gain.setValueAtTime(clamp01(state.mix.ambient), at);
    percussion.gain.setValueAtTime(clamp01(state.mix.percussion), at);
    tension.gain.setValueAtTime(clamp01(state.mix.tension), at);
    arpeggio.gain.setValueAtTime(clamp01(state.mix.arpeggio), at);

    ambient.connect(master);
    percussion.connect(master);
    tension.connect(master);
    arpeggio.connect(master);
    master.connect(ctx.destination);

    // Post-master analyser for the header spectrum meter (never in the signal path).
    const analyser = typeof ctx.createAnalyser === 'function' ? ctx.createAnalyser() : null;
    if (analyser) {
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.8;
      master.connect(analyser);
    }

    // Ambient layer: detuned sine + saw drone through a lowpass.
    const ambientLevel = ctx.createGain();
    ambientLevel.gain.setValueAtTime(ambientLevelFor(state.telemetry.fleetMW), at);
    const ambientFilter = ctx.createBiquadFilter();
    ambientFilter.type = 'lowpass';
    ambientFilter.frequency.setValueAtTime(1200, at);
    ambientFilter.Q.setValueAtTime(0.8, at);
    const ambientOscA = ctx.createOscillator();
    ambientOscA.type = 'sine';
    ambientOscA.detune.setValueAtTime(-5, at);
    const ambientOscB = ctx.createOscillator();
    ambientOscB.type = 'sawtooth';
    ambientOscB.detune.setValueAtTime(7, at);
    const [droneA, droneB] = droneFrequencies(state.telemetry.era, state.telemetry.fleetMW);
    ambientOscA.frequency.setValueAtTime(droneA, at);
    ambientOscB.frequency.setValueAtTime(droneB, at);
    ambientOscA.connect(ambientFilter);
    ambientOscB.connect(ambientFilter);
    ambientFilter.connect(ambientLevel);
    ambientLevel.connect(ambient);

    // Tension layer: subharmonic pair with a slow detune LFO.
    const tensionLevel = ctx.createGain();
    tensionLevel.gain.setValueAtTime(tensionGain(state.telemetry.heat, state.telemetry.drift), at);
    const subharmonic = midiToFreq(33);
    const tensionOscA = ctx.createOscillator();
    tensionOscA.type = 'sine';
    tensionOscA.frequency.setValueAtTime(subharmonic, at);
    const tensionOscB = ctx.createOscillator();
    tensionOscB.type = 'triangle';
    tensionOscB.frequency.setValueAtTime(subharmonic * 1.005, at);
    tensionOscA.connect(tensionLevel);
    tensionOscB.connect(tensionLevel);
    tensionLevel.connect(tension);
    const tensionLfo = ctx.createOscillator();
    tensionLfo.type = 'sine';
    tensionLfo.frequency.setValueAtTime(0.12, at);
    const tensionLfoDepth = ctx.createGain();
    tensionLfoDepth.gain.setValueAtTime(6, at);
    tensionLfo.connect(tensionLfoDepth);
    tensionLfoDepth.connect(tensionOscA.detune);
    tensionLfoDepth.connect(tensionOscB.detune);

    ambientOscA.start(at);
    ambientOscB.start(at);
    tensionOscA.start(at);
    tensionOscB.start(at);
    tensionLfo.start(at);
    state.oscillators = [ambientOscA, ambientOscB, tensionOscA, tensionOscB, tensionLfo];

    return {
      master,
      ambient,
      percussion,
      tension,
      arpeggio,
      ambientLevel,
      ambientFilter,
      ambientOscA,
      ambientOscB,
      tensionLevel,
      tensionOscA,
      tensionOscB,
      tensionLfo,
      tensionLfoDepth,
      analyser,
    };
  };

  const trigger = (kind: SynthCue): void => {
    const ctx = state.ctx;
    const graph = state.graph;
    if (!ctx || !graph) return;
    const at = ctx.currentTime;

    if (kind === 'fill' || kind === 'tap') {
      const duration = kind === 'fill' ? 0.28 : 0.09;
      const buffer = ctx.createBuffer(1, Math.max(1, Math.floor(ctx.sampleRate * duration)), ctx.sampleRate);
      const data = buffer.getChannelData(0);
      let seed = kind === 'fill' ? 48271 : 16807;
      for (let index = 0; index < data.length; index += 1) {
        seed = (seed * 16807) % 2147483647;
        data[index] = seed / 1073741823.5 - 1;
      }
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      const band = ctx.createBiquadFilter();
      band.type = 'bandpass';
      band.frequency.setValueAtTime(kind === 'fill' ? 1800 : 900, at);
      band.Q.setValueAtTime(kind === 'fill' ? 1.2 : 2, at);
      const env = ctx.createGain();
      env.gain.setValueAtTime(EPSILON, at);
      env.gain.exponentialRampToValueAtTime(kind === 'fill' ? 0.3 : 0.2, at + 0.005);
      env.gain.exponentialRampToValueAtTime(EPSILON, at + duration);
      source.connect(band);
      band.connect(env);
      env.connect(graph.percussion);
      source.start(at);
      source.stop(at + duration + 0.02);
      return;
    }

    if (kind === 'green' || kind === 'red') {
      // Two-note resolution: rising triangle for a greenlight, falling saw for red.
      const notes = kind === 'green' ? [659.25, 987.77] : [329.63, 164.81];
      notes.forEach((frequency, index) => {
        const noteAt = at + index * 0.09;
        const noteOsc = ctx.createOscillator();
        const noteEnv = ctx.createGain();
        noteOsc.type = kind === 'green' ? 'triangle' : 'sawtooth';
        noteOsc.frequency.setValueAtTime(frequency, noteAt);
        noteEnv.gain.setValueAtTime(EPSILON, noteAt);
        noteEnv.gain.exponentialRampToValueAtTime(kind === 'green' ? 0.12 : 0.08, noteAt + 0.01);
        noteEnv.gain.exponentialRampToValueAtTime(EPSILON, noteAt + 0.18);
        noteOsc.connect(noteEnv);
        noteEnv.connect(graph.percussion);
        noteOsc.start(noteAt);
        noteOsc.stop(noteAt + 0.2);
      });
      return;
    }

    const osc = ctx.createOscillator();
    const env = ctx.createGain();

    if (kind === 'deploy') {
      osc.type = 'square';
      osc.frequency.setValueAtTime(660, at);
      osc.frequency.exponentialRampToValueAtTime(1320, at + 0.04);
      env.gain.setValueAtTime(EPSILON, at);
      env.gain.exponentialRampToValueAtTime(0.16, at + 0.005);
      env.gain.exponentialRampToValueAtTime(EPSILON, at + 0.12);
      osc.connect(env);
      env.connect(graph.percussion);
      osc.start(at);
      osc.stop(at + 0.14);
      return;
    }

    if (kind === 'hop') {
      // Discovered hop: a bright, brief sonar ping.
      osc.type = 'sine';
      osc.frequency.setValueAtTime(1760, at);
      osc.frequency.exponentialRampToValueAtTime(2340, at + 0.03);
      env.gain.setValueAtTime(EPSILON, at);
      env.gain.exponentialRampToValueAtTime(0.1, at + 0.004);
      env.gain.exponentialRampToValueAtTime(EPSILON, at + 0.16);
      osc.connect(env);
      env.connect(graph.percussion);
      osc.start(at);
      osc.stop(at + 0.18);
      return;
    }

    if (kind === 'heat') {
      // Audit heat warning: a low, longer square pulse on the tension bus.
      osc.type = 'square';
      osc.frequency.setValueAtTime(110, at);
      osc.frequency.exponentialRampToValueAtTime(96, at + 0.5);
      env.gain.setValueAtTime(EPSILON, at);
      env.gain.exponentialRampToValueAtTime(0.18, at + 0.03);
      env.gain.exponentialRampToValueAtTime(EPSILON, at + 0.55);
      osc.connect(env);
      env.connect(graph.tension);
      osc.start(at);
      osc.stop(at + 0.58);
      return;
    }

    if (kind === 'click') {
      // Mechanical ratchet: an ultra-short high tick for era shifts / UI relays.
      osc.type = 'square';
      osc.frequency.setValueAtTime(1400, at);
      env.gain.setValueAtTime(EPSILON, at);
      env.gain.exponentialRampToValueAtTime(0.06, at + 0.002);
      env.gain.exponentialRampToValueAtTime(EPSILON, at + 0.03);
      osc.connect(env);
      env.connect(graph.percussion);
      osc.start(at);
      osc.stop(at + 0.04);
      return;
    }

    // Breach: low saw thud.
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(90, at);
    osc.frequency.exponentialRampToValueAtTime(38, at + 0.35);
    env.gain.setValueAtTime(EPSILON, at);
    env.gain.exponentialRampToValueAtTime(0.32, at + 0.01);
    env.gain.exponentialRampToValueAtTime(EPSILON, at + 0.4);
    osc.connect(env);
    env.connect(graph.percussion);
    osc.start(at);
    osc.stop(at + 0.42);
  };

  const resolveGreen = (): void => {
    stopArp();
    const ctx = state.ctx;
    const graph = state.graph;
    if (!ctx || !graph) return;
    const at = ctx.currentTime + 0.01;
    for (const midi of EMERALD_CHORD) {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(midiToFreq(midi), at);
      const env = ctx.createGain();
      env.gain.setValueAtTime(EPSILON, at);
      env.gain.exponentialRampToValueAtTime(0.12, at + 0.04);
      env.gain.exponentialRampToValueAtTime(EPSILON, at + 1.6);
      osc.connect(env);
      env.connect(graph.arpeggio);
      osc.start(at);
      osc.stop(at + 1.7);
    }
  };

  const start = async (): Promise<boolean> => {
    if (state.disposed) return false;
    if (state.started) return true;
    let ctx = state.ctx;
    if (!ctx) {
      ctx = resolveContext(options.contextFactory);
      if (!ctx) return false;
      state.ctx = ctx;
    }
    try {
      // Browsers only allow audio after a gesture; resume before scheduling.
      if (ctx.state !== 'running' && typeof ctx.resume === 'function') await ctx.resume();
      state.graph = buildGraph(ctx);
      state.started = true;
      applyMix();
      applyTelemetry();
      return true;
    } catch {
      state.ctx = null;
      state.graph = null;
      state.started = false;
      state.oscillators = [];
      return false;
    }
  };

  const stop = (): void => {
    stopArp();
    for (const osc of state.oscillators) {
      try {
        osc.stop();
      } catch {
        // Oscillators may already be stopped by the context.
      }
    }
    state.oscillators = [];
    state.graph = null;
    state.started = false;
  };

  const setMuted = (muted: boolean): void => {
    state.muted = muted;
    applyChannel('master');
  };

  const setChannel = (channel: SynthChannel, value: number): void => {
    state.mix[channel] = clamp01(value);
    applyChannel(channel);
  };

  const setMix = (mix: SynthMix): void => {
    state.mix = normalizeMix(mix);
    applyMix();
  };

  const update = (telemetry: SynthTelemetry): void => {
    state.telemetry = {
      fleetMW: Number.isFinite(telemetry.fleetMW) ? telemetry.fleetMW : 0,
      era: telemetry.era,
      heat: Number.isFinite(telemetry.heat) ? telemetry.heat : 0,
      drift: Number.isFinite(telemetry.drift) ? telemetry.drift : 0,
      ingesting: telemetry.ingesting === true,
      tokensIngested: Number.isFinite(telemetry.tokensIngested) ? telemetry.tokensIngested : 0,
    };
    if (!state.started) return;
    applyTelemetry();
  };

  const dispose = (): void => {
    if (state.disposed) return;
    state.disposed = true;
    stop();
    const ctx = state.ctx;
    state.ctx = null;
    if (!ctx) return;
    try {
      void Promise.resolve(ctx.close()).catch(() => undefined);
    } catch {
      // The context may already be closed.
    }
  };

  return {
    get started(): boolean {
      return state.started;
    },
    start,
    stop,
    setMuted,
    setChannel,
    setMix,
    update,
    trigger,
    resolveGreen,
    dispose,
    sampleSpectrum: (bins = 12) => {
      const graph = state.graph;
      const count = Math.max(1, Math.min(64, Math.floor(bins)));
      if (!graph || !graph.analyser || state.muted) return new Array<number>(count).fill(0);
      const data = new Uint8Array(graph.analyser.frequencyBinCount);
      graph.analyser.getByteFrequencyData(data);
      const bucket = Math.max(1, Math.floor(data.length / count));
      const out: number[] = [];
      for (let i = 0; i < count; i += 1) {
        let sum = 0;
        let seen = 0;
        for (let j = i * bucket; j < Math.min(data.length, (i + 1) * bucket); j += 1) {
          sum += data[j] ?? 0;
          seen += 1;
        }
        out.push(seen > 0 ? sum / seen / 255 : 0);
      }
      return out;
    },
    contextState: () => (state.ctx ? state.ctx.state : 'unavailable'),
  };
}
