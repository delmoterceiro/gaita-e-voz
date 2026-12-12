// Modo canto: notas-alvo por tipo de voz e lógica de progresso (sem DOM).
import { pitchClass } from '../harmonica/harmonica';
import type { DetectedNote } from '../detection/analyze';

export type VoiceType = 'grave' | 'aguda';

export const VOICE: Record<VoiceType, number[]> = {
  grave: [48, 50, 52, 53, 55],
  aguda: [60, 62, 64, 65, 67],
};

/** Tempo (ms) sustentando a nota para avançar. */
export const SING_HOLD_MS = 1500;

export interface SingState {
  v: VoiceType;
  i: number;
  hold: number;
  done: boolean;
}

export const newSingState = (v: VoiceType = 'grave'): SingState => ({ v, i: 0, hold: 0, done: false });

export const singTarget = (s: SingState): number | null => (s.done ? null : VOICE[s.v][s.i]);

/** Mesma nota em qualquer oitava e dentro da margem. */
export const singMatches = (midi: number, cents: number, target: number, tol: number): boolean =>
  pitchClass(midi - target) === 0 && Math.abs(cents) <= tol;

export interface SingFrameResult {
  match: boolean;
  sameOctave: boolean;
  /** Para onde corrigir quando não está afinado. */
  direction: 'up' | 'down' | null;
  advanced: boolean;
  done: boolean;
}

/** Atualiza o estado com uma leitura ao vivo. Muta `s`. */
export function singFrame(s: SingState, midi: number, cents: number, dt: number, tol: number): SingFrameResult | null {
  if (s.done) return null;
  const t = VOICE[s.v][s.i];
  const match = singMatches(midi, cents, t, tol);
  if (match) s.hold += dt;
  else s.hold = Math.max(0, s.hold - dt);
  const direction = match || !midi ? null : midi < t || (midi === t && cents < 0) ? 'up' : 'down';
  let advanced = false;
  if (s.hold >= SING_HOLD_MS) {
    s.i++;
    s.hold = 0;
    advanced = true;
    if (s.i >= VOICE[s.v].length) s.done = true;
  }
  return { match, sameOctave: midi === t, direction, advanced, done: s.done };
}

/** Confere uma gravação: notas afinadas e sustentadas por pelo menos 0,5 s, em ordem. */
export function matchSingingRecording(seq: number[], notes: DetectedNote[], tol: number): boolean[] {
  let j = 0;
  return seq.map((t) => {
    while (j < notes.length && !(pitchClass(notes[j].m - t) === 0 && notes[j].d >= 0.5 && Math.abs(notes[j].c) <= tol)) j++;
    if (j < notes.length) {
      j++;
      return true;
    }
    return false;
  });
}
