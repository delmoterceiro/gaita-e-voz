// Posição das notas na pauta: altura (linhas e espaços) e distância no tempo. Sem DOM.
import type { SongNote } from './course';

/** Largura de uma batida, em unidades da pauta. */
export const BEAT_W = 42;
/** Nota curta não fica mais estreita que isto: o número e a sílaba precisam caber. */
const MIN_W = 34;

const DIATONIC = [0, 0.5, 1, 1.5, 2, 3, 3.5, 4, 4.5, 5, 5.5, 6];
/** Mi da primeira linha (clave de Sol). */
const BOTTOM_LINE = 4 * 7 + 2;

/** Degrau na pauta: 0 = primeira linha, 1 = espaço acima… Sustenido fica entre dois degraus. */
export const staffStep = (midi: number): number =>
  (Math.floor(midi / 12) - 1) * 7 + DIATONIC[midi % 12] - BOTTOM_LINE;

export interface PlacedNote extends SongNote {
  x: number;
  w: number;
  /** Batida em que a nota começa. */
  at: number;
  /** Primeira nota de um compasso (menos a primeira de todas). */
  barStart: boolean;
}

export function placeNotes(bars: SongNote[][]): PlacedNote[] {
  let x = 0;
  let at = 0;
  return bars.flatMap((b, i) =>
    b.map((n, k) => {
      const w = Math.max(MIN_W, n.beats * BEAT_W);
      const placed = { ...n, x, w, at, barStart: i > 0 && k === 0 };
      x += w;
      at += n.beats;
      return placed;
    }),
  );
}

/** Onde a música está na pauta após `beats` batidas; negativo = ainda na contagem. */
export function xAt(notes: PlacedNote[], beats: number): number {
  if (beats < 0 || !notes.length) return beats * BEAT_W;
  const n = notes.find((p) => beats < p.at + p.beats) ?? notes[notes.length - 1];
  return n.x + Math.min(1, (beats - n.at) / n.beats) * n.w;
}
