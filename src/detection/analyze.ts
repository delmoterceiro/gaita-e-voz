// Análise de uma gravação inteira: quadros → notas.
import { yin } from './yin';
import { freqToMidiFloat } from './pitch';

export const HOP_SEC = 0.03;
export const MAX_SEC = 40;
export const FMAX = 2200;

export interface DetectedNote {
  /** Nota MIDI. */
  m: number;
  /** Duração em segundos. */
  d: number;
  /** Desvio médio em cents. */
  c: number;
}

/** Roda o YIN em quadros de 30 ms ao longo do áudio (até 40 s). */
export async function analyzeFrames(
  ch: Float32Array,
  sr: number,
  fmin: number,
  onProgress?: (pct: number) => void | Promise<void>,
): Promise<number[]> {
  const N = sr > 50000 ? 4096 : 2048;
  const hop = Math.round(sr * HOP_SEC);
  const end = Math.min(ch.length - N, sr * MAX_SEC);
  const frames: number[] = [];
  for (let p = 0, k = 0; p < end; p += hop, k++) {
    frames.push(yin(ch.subarray(p, p + N), sr, fmin, FMAX));
    if (onProgress && k % 60 === 0) await onProgress(Math.round((p / end) * 100));
  }
  return frames;
}

/** Agrupa quadros em notas, descarta notas curtas (< 120 ms) e junta repetições. */
export function framesToNotes(frames: number[]): DetectedNote[] {
  interface Seg { m: number; n: number; c: number }
  const segs: Seg[] = [];
  let cur: Seg | null = null;
  let gap = 0;
  for (const f of frames) {
    if (!f) {
      if (cur && ++gap > 2) {
        segs.push(cur);
        cur = null;
      }
      continue;
    }
    gap = 0;
    const mm = freqToMidiFloat(f);
    const r = Math.round(mm);
    if (cur && cur.m === r) {
      cur.n++;
      cur.c += (mm - r) * 100;
    } else {
      if (cur) segs.push(cur);
      cur = { m: r, n: 1, c: (mm - r) * 100 };
    }
  }
  if (cur) segs.push(cur);

  const notes = segs
    .filter((s) => s.n * HOP_SEC >= 0.12)
    .map((s) => ({ m: s.m, d: s.n * HOP_SEC, c: Math.round(s.c / s.n) }));
  const col: DetectedNote[] = [];
  for (const s of notes) {
    const l = col[col.length - 1];
    if (l && l.m === s.m) l.d += s.d;
    else col.push({ ...s });
  }
  return col;
}
