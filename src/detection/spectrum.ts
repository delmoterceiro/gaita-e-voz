// Intensidade de uma frequência específica no bloco (DFT de um ponto, janela de Hann).

export function amplitudeAt(b: ArrayLike<number>, sr: number, freq: number): number {
  const n = b.length;
  const w = (2 * Math.PI * freq) / sr;
  let re = 0;
  let im = 0;
  for (let i = 0; i < n; i++) {
    const x = b[i] * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (n - 1)));
    re += x * Math.cos(w * i);
    im -= x * Math.sin(w * i);
  }
  return (4 * Math.hypot(re, im)) / n;
}

/** Maior intensidade perto da nota, tolerando até 40 cents de desafinação. */
export function amplitudeNear(b: ArrayLike<number>, sr: number, freq: number): number {
  return Math.max(...[-40, 0, 40].map((c) => amplitudeAt(b, sr, freq * 2 ** (c / 1200))));
}
