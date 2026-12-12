// Lições de gaita: dados e lógica de progresso (sem DOM).
import { HOLE_TO_MIDI } from '../harmonica/harmonica';
import type { DetectedNote } from '../detection/analyze';

export interface Lesson {
  id: string;
  t: string;
  seq: string[];
}

export const LESSONS: Lesson[] = [
  { id: 'l1', t: '1 · Primeiro par: 4 e -4', seq: ['4', '-4', '4', '-4'] },
  { id: 'l2', t: '2 · Subindo: do 4 ao 6', seq: ['4', '-4', '5', '-5', '6'] },
  { id: 'l3', t: '3 · Sobe e desce', seq: ['4', '-4', '5', '-5', '6', '-5', '5', '-4', '4'] },
  { id: 'l4', t: '4 · Escala de Dó (4 ao 7)', seq: ['4', '-4', '5', '-5', '6', '-6', '-7', '7'] },
];

/** Tempo (ms) que a nota precisa ficar certa para avançar. */
export const LESSON_HOLD_MS = 350;

export interface LessonState {
  seq: string[];
  step: number;
  hold: number;
  t0: number;
  done: boolean;
  /** Próxima nota igual à anterior: é preciso soltar o ar antes de ela valer. */
  needRelease: boolean;
}

export const newSequence = (seq: string[]): LessonState => ({ seq, step: 0, hold: 0, t0: 0, done: false, needRelease: false });
export const newLessonState = (i = 0): LessonState => newSequence(LESSONS[i].seq);

/** Nota MIDI do furo atual, ou null se a lição acabou. */
export function lessonTarget(s: LessonState): number | null {
  return s.done ? null : HOLE_TO_MIDI[s.seq[s.step]];
}

export type LessonEvent =
  | { type: 'hold' }
  | { type: 'step'; next: string }
  | { type: 'done'; seconds: number };

/** Atualiza o estado com uma leitura ao vivo. Muta `s`. */
export function lessonFrame(
  s: LessonState, midi: number, cents: number, dt: number, tol: number, now: number, dip = false,
): LessonEvent | null {
  if (s.done) return null;
  const t = HOLE_TO_MIDI[s.seq[s.step]];
  if (dip) s.needRelease = false;
  if (s.needRelease && midi === t) return { type: 'hold' };
  if (midi === t && Math.abs(cents) <= tol) {
    if (!s.t0) s.t0 = now;
    s.hold += dt;
  } else s.hold = Math.max(0, s.hold - dt * 2);
  if (s.hold < LESSON_HOLD_MS) return { type: 'hold' };
  s.step++;
  s.hold = 0;
  if (s.step >= s.seq.length) {
    s.done = true;
    return { type: 'done', seconds: (now - s.t0) / 1000 };
  }
  s.needRelease = HOLE_TO_MIDI[s.seq[s.step]] === t;
  return { type: 'step', next: s.seq[s.step] };
}

/** Sem som: a barra de progresso esvazia. */
export function lessonSilence(s: LessonState, dt: number): void {
  s.hold = Math.max(0, s.hold - dt * 2);
  s.needRelease = false;
}

/** Confere uma gravação: quais furos da sequência aparecem, em ordem. */
export function matchLessonRecording(seq: string[], notes: DetectedNote[]): boolean[] {
  let j = 0;
  return seq.map((h) => {
    const t = HOLE_TO_MIDI[h];
    while (j < notes.length && notes[j].m !== t) j++;
    if (j < notes.length) {
      j++;
      return true;
    }
    return false;
  });
}
