// Confere as notas com a música andando ("No tempo"). Sem DOM nem áudio.
import { HOLE_TO_MIDI } from '../harmonica/harmonica';
import type { SongNote } from './course';

/** Quanto a entrada pode atrasar (e a nota curta, adiantar), em batidas. */
export const SLACK_BEATS = 1 / 3;
/** Parte da nota que precisa soar certa. */
export const MIN_SOUNDING = 1 / 3;
/** Atraso do microfone e da detecção, em segundos (estimado; ajustar com gaita real). */
export const DETECTION_LAG = 0.1;
/** Intervalo maior entre quadros = microfone parado. */
const MAX_GAP = 0.25;

export type Mark = boolean | null;

interface Slot {
  midi: number | null;
  beats: number;
  at: number;
  from: number;
  to: number;
  right: number;
  listened: number;
  onTime: boolean;
}

export class TimingJudge {
  /** true = acertou, false = errou, null = não conferida (pausa, microfone desligado ou ainda não passou). */
  readonly marks: Mark[];
  private slots: Slot[];
  private settled = 0;
  private last: number | null = null;
  private lag: number;

  constructor(notes: SongNote[], private bpm: number) {
    this.lag = (DETECTION_LAG * bpm) / 60;
    this.marks = notes.map(() => null);
    let at = 0;
    this.slots = notes.map((n, i) => {
      // nota curta: sem folga nas pontas, um pequeno atraso já a engoliria
      const slack = n.beats < 1 ? SLACK_BEATS : 0;
      const tied = i > 0 && notes[i - 1].hole === n.hole; // a sobra da nota igual anterior não conta
      const s = {
        midi: n.hole ? HOLE_TO_MIDI[n.hole] : null, beats: n.beats, at,
        from: at - (tied ? 0 : slack), to: at + n.beats + slack, right: 0, listened: 0, onTime: false,
      };
      at += n.beats;
      return s;
    });
  }

  /** Quadro do microfone; `midi` null = silêncio. */
  hear(beats: number, midi: number | null, cents: number, tol: number): void {
    const t = beats - this.lag;
    const dt = this.last === null ? 0 : t - this.last;
    this.last = t;
    if (dt <= 0 || (dt * 60) / this.bpm > MAX_GAP) return;
    for (let i = this.settled; i < this.slots.length && this.slots[i].from <= t; i++) {
      const s = this.slots[i];
      if (t >= s.to) continue;
      s.listened += dt;
      if (s.midi === null || midi !== s.midi || Math.abs(cents) > tol) continue;
      s.right += dt;
      if (t <= s.at + SLACK_BEATS) s.onTime = true;
    }
  }

  /** Fecha as notas que já passaram e devolve os índices delas. */
  settle(beats: number): number[] {
    const out: number[] = [];
    while (this.settled < this.slots.length && beats - this.lag >= this.slots[this.settled].to) {
      const s = this.slots[this.settled];
      // microfone ligado no meio da nota: não dá para julgar
      if (s.midi !== null && s.listened >= s.beats / 2) this.marks[this.settled] = s.onTime && s.right >= s.beats * MIN_SOUNDING;
      out.push(this.settled++);
    }
    return out;
  }

  score(): { right: number; total: number } {
    const judged = this.marks.filter((m) => m !== null);
    return { right: judged.filter(Boolean).length, total: judged.length };
  }
}
