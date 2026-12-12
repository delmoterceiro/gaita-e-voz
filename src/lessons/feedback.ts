// Explica por que a nota tocada na lição não foi aceita (sem DOM).
import { HOLE_TO_MIDI, holeOf, noteName } from '../harmonica/harmonica';
import { amplitudeAt, amplitudeNear } from '../detection/spectrum';
import { freqToMidiFloat, midiToFreq, toNote } from '../detection/pitch';

/** Som mínimo (amplitude) para considerar que um furo está soando. */
const MIN_AMP = 0.01;
/** Um furo conta como "soando junto" a partir desta fração do mais forte. */
const JOINT_RATIO = 0.25;
/** O motivo precisa se manter por este tempo (ms) antes de aparecer. */
export const HINT_DELAY_MS = 500;

/** Furos vizinhos na mesma direção do ar: "6" → "5" e "7"; "-4" → "-3" e "-5". */
export function neighborHoles(hole: string): string[] {
  const sign = hole.startsWith('-') ? '-' : '';
  const n = Math.abs(Number(hole));
  return [n - 1, n + 1].filter((k) => k >= 1 && k <= 10).map((k) => sign + k);
}

/** Vizinhos que soam junto com o furo-alvo. `f` é a frequência do YIN (0 = indefinida). */
export function jointHoles(b: ArrayLike<number>, sr: number, hole: string, f: number): string[] {
  const target = amplitudeNear(b, sr, midiToFreq(HOLE_TO_MIDI[hole]));
  if (target < MIN_AMP) return [];
  const joint = neighborHoles(hole).filter((h) => {
    const a = amplitudeNear(b, sr, midiToFreq(HOLE_TO_MIDI[h]));
    return a >= MIN_AMP && a >= target * JOINT_RATIO && target >= a * JOINT_RATIO;
  });
  // Um som grave único (voz, por exemplo) tem harmônicos que imitam o acorde.
  // Nele a fundamental existe de verdade; em dois furos juntos, ela é só aparente.
  if (joint.length && f) {
    const known = [hole, ...joint].some((h) => Math.abs(freqToMidiFloat(f) - HOLE_TO_MIDI[h]) < 0.6);
    if (!known && Math.max(amplitudeAt(b, sr, f), amplitudeAt(b, sr, 2 * f)) >= target * JOINT_RATIO) return [];
  }
  return joint;
}

/** Motivo de a nota não valer para o furo-alvo, ou null se está certa ou sem som claro. */
export function lessonHint(b: ArrayLike<number>, sr: number, hole: string, f: number, tol: number): string | null {
  const target = HOLE_TO_MIDI[hole];
  const note = f ? toNote(f) : null;
  if (note && note.midi === target && Math.abs(note.cents) <= tol) return null;

  const joint = jointHoles(b, sr, hole, f);
  if (joint.length) {
    const all = [hole, ...joint].sort((x, y) => Math.abs(Number(x)) - Math.abs(Number(y)));
    const list = all.slice(0, -1).join(', ') + ' e ' + all[all.length - 1];
    return `Parece que você pegou ${all.length === 2 ? 'dois' : 'três'} furos: ${list}. Faça um bico menor e mire só o ${hole}.`;
  }
  if (!note) return null;
  if (note.midi === target) {
    const low = note.cents < 0;
    return `Nota certa, mas ${Math.abs(note.cents)} cents ${low ? 'abaixo' : 'acima'}. ` +
      (low ? 'Use menos força e relaxe a boca.' : 'Mantenha o ar leve e constante.');
  }
  const played = holeOf(note.midi);
  return `Saiu ${noteName(note.midi)}${played === '—' ? '' : ` (furo ${played})`}. O alvo é o ${hole} (${noteName(target)}).`;
}

/** Evita que a mensagem pisque: só libera um motivo que persiste. */
export class HintFilter {
  private key = '';
  private time = 0;

  push(hint: string | null, dt: number): string | null {
    // números mudam a cada quadro (cents): não contam como motivo novo
    const key = hint?.replace(/\d+ cents/, 'cents') ?? '';
    this.time = key && key === this.key ? this.time + dt : 0;
    this.key = key;
    if (!key || this.time < HINT_DELAY_MS) return null;
    this.time = 0; // reapresenta no máximo a cada HINT_DELAY_MS
    return hint;
  }

  reset(): void {
    this.key = '';
    this.time = 0;
  }
}
