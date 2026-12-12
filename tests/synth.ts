// Gerador de áudio sintético para os testes.
import { midiToFreq } from '../src/detection/pitch';

/** PRNG determinístico (mulberry32) para ruído reproduzível. */
export function rng(seed = 1): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface ToneOpts {
  sr?: number;
  seconds?: number;
  amp?: number;
  /** Amplitudes relativas dos harmônicos (1 = fundamental). */
  harmonics?: number[];
  /** Ruído branco (amplitude). */
  noise?: number;
  /** Vibrato em cents (pico) a 5,5 Hz. */
  vibratoCents?: number;
  seed?: number;
  phase?: number;
}

/** Timbre aproximado de gaita: muitos harmônicos fortes. */
export const HARMONICA = [1, 0.8, 0.6, 0.45, 0.3, 0.2, 0.12];
/** Timbre aproximado de voz em "u": fundamental forte, poucos harmônicos. */
export const VOICE_U = [1, 0.5, 0.25, 0.1];

export function tone(freq: number, o: ToneOpts = {}): Float32Array {
  const sr = o.sr ?? 44100;
  const n = Math.round(sr * (o.seconds ?? 0.1));
  const amp = o.amp ?? 0.5;
  const h = o.harmonics ?? [1];
  const norm = h.reduce((a, b) => a + b, 0);
  const rand = rng(o.seed ?? 7);
  const out = new Float32Array(n);
  let ph = o.phase ?? 0;
  for (let i = 0; i < n; i++) {
    const vib = o.vibratoCents ? 2 ** ((o.vibratoCents * Math.sin((2 * Math.PI * 5.5 * i) / sr)) / 1200) : 1;
    ph += (2 * Math.PI * freq * vib) / sr;
    let s = 0;
    for (let k = 0; k < h.length; k++) if (freq * (k + 1) < sr / 2) s += h[k] * Math.sin(ph * (k + 1));
    out[i] = (amp * s) / norm + (o.noise ? o.noise * (rand() * 2 - 1) : 0);
  }
  return out;
}

export const noteTone = (midi: number, o: ToneOpts = {}): Float32Array => tone(midiToFreq(midi), o);

/** Junta trechos em sequência. */
export function concat(parts: Float32Array[]): Float32Array {
  const out = new Float32Array(parts.reduce((a, p) => a + p.length, 0));
  let off = 0;
  for (const p of parts) {
    out.set(p, off);
    off += p.length;
  }
  return out;
}

export const silence = (seconds: number, sr = 44100): Float32Array => new Float32Array(Math.round(seconds * sr));

/** Desvio em cents entre a frequência medida e a esperada. */
export const centsOff = (measured: number, expected: number): number => 1200 * Math.log2(measured / expected);
