// Detecção de frequência fundamental pelo algoritmo YIN
// (de Cheveigné & Kawahara, 2002), com limiar de silêncio por RMS.

export const SILENCE_RMS = 0.012;
const THRESHOLD = 0.15;
const FALLBACK_MAX = 0.3;

/**
 * Estima a frequência fundamental (Hz) do bloco de áudio.
 * Retorna 0 quando há silêncio ou nenhuma altura clara.
 */
export function yin(b: ArrayLike<number>, sr: number, fmin: number, fmax: number): number {
  const n = b.length;
  let e = 0;
  for (let i = 0; i < n; i++) e += b[i] * b[i];
  if (Math.sqrt(e / n) < SILENCE_RMS) return 0;

  const tmin = Math.floor(sr / fmax);
  const tmax = Math.min(Math.floor(sr / fmin), n >> 1);
  const w = n - tmax;
  // diferença normalizada pela média acumulada (CMNDF)
  const c = new Float32Array(tmax + 2);
  let sum = 0;
  c[0] = 1;
  for (let t = 1; t <= tmax + 1 && t < n - w; t++) {
    let s = 0;
    for (let i = 0; i < w; i++) {
      const x = b[i] - b[i + t];
      s += x * x;
    }
    sum += s;
    c[t] = sum ? (s * t) / sum : 1;
  }

  // primeiro mínimo abaixo do limiar
  let t = -1;
  for (let k = tmin; k < tmax; k++) {
    if (c[k] < THRESHOLD) {
      while (k + 1 < tmax && c[k + 1] < c[k]) k++;
      t = k;
      break;
    }
  }
  // sem mínimo abaixo do limiar: usa o mínimo global, se for razoável
  if (t < 0) {
    let mi = tmin;
    for (let k = tmin; k < tmax; k++) if (c[k] < c[mi]) mi = k;
    if (c[mi] > FALLBACK_MAX) return 0;
    t = mi;
  }

  // interpolação parabólica para precisão abaixo de uma amostra
  const a = c[t - 1], m = c[t], z = c[t + 1];
  const d = a - 2 * m + z;
  const sh = d ? (a - z) / (2 * d) : 0;
  return sr / (t + sh);
}
