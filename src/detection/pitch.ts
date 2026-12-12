// Conversões entre frequência e nota, e suavização ao vivo.

export const freqToMidiFloat = (f: number): number => 69 + 12 * Math.log2(f / 440);
export const midiToFreq = (m: number): number => 440 * 2 ** ((m - 69) / 12);

export interface NoteReading {
  /** Nota MIDI mais próxima. */
  midi: number;
  /** Desvio em cents (-50..+50), arredondado. */
  cents: number;
}

export function toNote(f: number): NoteReading {
  const mm = freqToMidiFloat(f);
  const midi = Math.round(mm);
  return { midi, cents: Math.round((mm - midi) * 100) };
}

/**
 * Mediana das últimas leituras: só devolve uma frequência quando
 * pelo menos `minVoiced` das últimas `size` leituras tinham som.
 */
export class MedianSmoother {
  private hist: number[] = [];
  constructor(private size = 5, private minVoiced = 3) {}

  push(f: number): number {
    this.hist.push(f);
    if (this.hist.length > this.size) this.hist.shift();
    const v = this.hist.filter((x) => x > 0).sort((a, b) => a - b);
    return v.length >= this.minVoiced ? v[v.length >> 1] : 0;
  }

  reset(): void {
    this.hist = [];
  }
}
