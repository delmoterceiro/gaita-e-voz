// Mede notas tocadas (duração e força) para os exercícios de volume e duração.

/** Interrupção menor que isto não encerra a nota. */
const GAP_MS = 150;
/** Nota mais curta que isto é ruído. */
const MIN_MS = 120;
/** "Forte" precisa ser pelo menos isto mais intenso que "fraco". */
export const LOUDER = 1.5;
export const SHORT_MAX_MS = 1000;
export const LONG_MIN_MS = 2000;

export interface PlayedNote {
  ms: number;
  level: number;
}

export class NoteMeter {
  private ms = 0;
  private sum = 0;
  private gap = 0;

  /** `right`: a nota pedida está soando. Devolve a nota quando ela termina. */
  push(right: boolean, level: number, dt: number): PlayedNote | null {
    if (right) {
      this.ms += dt;
      this.sum += level * dt;
      this.gap = 0;
      return null;
    }
    if (!this.ms || (this.gap += dt) < GAP_MS) return null;
    const note = { ms: this.ms, level: this.sum / this.ms };
    this.ms = this.sum = this.gap = 0;
    return note.ms >= MIN_MS ? note : null;
  }
}

export interface Verdict {
  ok: boolean;
  text: string;
}

export function checkVolume(soft: PlayedNote, loud: PlayedNote): Verdict {
  const r = loud.level / soft.level;
  if (r >= LOUDER) return { ok: true, text: 'Isso! A mesma nota, agora mais forte.' };
  return {
    ok: false,
    text: r < 1 / LOUDER ? 'A segunda saiu mais fraca. Tente o contrário: fraco, depois forte.' : 'As duas saíram parecidas. Faça a primeira bem mais leve.',
  };
}

export function checkDuration(short: PlayedNote, long: PlayedNote): Verdict {
  const s = (n: PlayedNote): string => (n.ms / 1000).toFixed(1).replace('.', ',') + ' s';
  if (short.ms > SHORT_MAX_MS) return { ok: false, text: `A primeira durou ${s(short)}. Tente mais curta, menos de 1 segundo.` };
  if (long.ms < LONG_MIN_MS) return { ok: false, text: `A segunda durou ${s(long)}. Segure por mais de 2 segundos.` };
  return { ok: true, text: `Isso! Curta: ${s(short)}. Longa: ${s(long)}.` };
}
