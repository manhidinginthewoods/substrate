/**
 * Deterministic seeded PRNG - xoshiro128** (Blackman & Vigna, 2018).
 *
 * Every stochastic decision in the SUBSTRATE engine flows through this
 * module. Streams are derived from (world seed, stream label, tick) so that
 * replaying the same seed with the same scripts yields bit-identical
 * trajectories, regardless of call order between systems.
 *
 * The generator state is four uint32 words held in plain numbers, which makes
 * it trivially structured-cloneable across Web Worker boundaries.
 */

export interface RngState {
  readonly s0: number;
  readonly s1: number;
  readonly s2: number;
  readonly s3: number;
}

/** FNV-1a 32-bit string hash. */
export function hashString(input: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** SplitMix32 - used only to expand a single seed into xoshiro state words. */
export function splitmix32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x9e3779b9) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 16), 0x21f0aaad);
    t = Math.imul(t ^ (t >>> 15), 0x735a2d97);
    return (t ^ (t >>> 15)) >>> 0;
  };
}

export function seedRng(seed: number): RngState {
  const sm = splitmix32(seed);
  return { s0: sm(), s1: sm(), s2: sm(), s3: sm() };
}

/**
 * Derive an independent seed from a root seed and a list of labels.
 * Labels are hashed with FNV-1a and folded in with a 32-bit avalanche step.
 */
export function deriveSeed(rootSeed: number, ...labels: Array<string | number>): number {
  let h = rootSeed >>> 0;
  for (const label of labels) {
    const part = typeof label === 'number' ? label >>> 0 : hashString(label);
    h = (Math.imul(h ^ part, 0x9e3779b1) + 0x85ebca6b) >>> 0;
    h = (h ^ (h >>> 13)) >>> 0;
  }
  return h >>> 0;
}

const rotl = (x: number, k: number): number => ((x << k) | (x >>> (32 - k))) >>> 0;

export class Rng {
  private s0: number;
  private s1: number;
  private s2: number;
  private s3: number;

  constructor(source: number | RngState) {
    if (typeof source === 'number') {
      const st = seedRng(source);
      this.s0 = st.s0;
      this.s1 = st.s1;
      this.s2 = st.s2;
      this.s3 = st.s3;
    } else {
      this.s0 = source.s0 >>> 0;
      this.s1 = source.s1 >>> 0;
      this.s2 = source.s2 >>> 0;
      this.s3 = source.s3 >>> 0;
    }
  }

  getState(): RngState {
    return { s0: this.s0, s1: this.s1, s2: this.s2, s3: this.s3 };
  }

  /** Core xoshiro128** step. Returns a uint32. */
  nextUint32(): number {
    const result = Math.imul(rotl(Math.imul(this.s1, 5), 7), 9) >>> 0;
    const t = (this.s1 << 9) >>> 0;
    this.s2 = (this.s2 ^ this.s0) >>> 0;
    this.s3 = (this.s3 ^ this.s1) >>> 0;
    this.s1 = (this.s1 ^ this.s2) >>> 0;
    this.s0 = (this.s0 ^ this.s3) >>> 0;
    this.s2 = (this.s2 ^ t) >>> 0;
    this.s3 = rotl(this.s3, 11);
    return result;
  }

  /** Uniform float in [0, 1). */
  next(): number {
    return this.nextUint32() / 0x1_0000_0000;
  }

  /** Uniform float in [min, max). */
  float(min: number, max: number): number {
    return min + this.next() * (max - min);
  }

  /** Uniform integer in [0, maxExclusive). */
  int(maxExclusive: number): number {
    if (!Number.isFinite(maxExclusive) || maxExclusive <= 0) {
      throw new Error(`Rng.int requires a positive bound, received ${maxExclusive}`);
    }
    return Math.floor(this.next() * maxExclusive);
  }

  /** Uniform integer in [minInclusive, maxInclusive]. */
  intBetween(minInclusive: number, maxInclusive: number): number {
    return minInclusive + this.int(maxInclusive - minInclusive + 1);
  }

  chance(probability: number): boolean {
    return this.next() < probability;
  }

  pick<T>(items: readonly T[]): T {
    if (items.length === 0) throw new Error('Rng.pick received an empty collection');
    return items[this.int(items.length)] as T;
  }

  /** Box-Muller normal sample. */
  gauss(mean = 0, sd = 1): number {
    let u = 0;
    while (u === 0) u = this.next();
    const v = this.next();
    return mean + sd * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  }

  /** Fisher-Yates shuffle, in place, returning the same array. */
  shuffle<T>(items: T[]): T[] {
    for (let i = items.length - 1; i > 0; i -= 1) {
      const j = this.int(i + 1);
      const tmp = items[i] as T;
      items[i] = items[j] as T;
      items[j] = tmp;
    }
    return items;
  }

  /** Derive a child stream; does not mutate the parent state semantics beyond one draw. */
  fork(label: string): Rng {
    return new Rng(deriveSeed(this.nextUint32(), label));
  }
}

/**
 * Canonical stream accessor: the same (seed, tick, stream) always yields the
 * same sequence. Systems must not share a stream across ticks.
 */
export function rngFor(seed: number, tick: number, stream: string): Rng {
  return new Rng(deriveSeed(seed, stream, tick));
}
