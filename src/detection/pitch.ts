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

/** Tempo mínimo para uma nota acender na gaita: ignora estalos e barulhos rápidos. */
export const STEADY_MS = 120;

/** Só troca a nota mostrada quando a nova se sustenta; o silêncio apaga na hora. */
export class SteadyNote {
  private candidate: number | null = null;
  private held = 0;
  private shown: number | null = null;

  push(midi: number | null, dt: number): number | null {
    if (midi === null) {
      this.candidate = this.shown = null;
      this.held = 0;
      return null;
    }
    this.held = midi === this.candidate ? this.held + dt : 0;
    this.candidate = midi;
    if (this.held >= STEADY_MS) this.shown = midi;
    return this.shown;
  }
}
