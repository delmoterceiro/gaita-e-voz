// Percebe a pausa (ou queda forte de volume) entre duas notas iguais.

const DIP_RATIO = 0.45;
const DECAY = 0.995;

export function rms(b: ArrayLike<number>): number {
  let e = 0;
  for (let i = 0; i < b.length; i++) e += b[i] * b[i];
  return Math.sqrt(e / b.length);
}

export class DipDetector {
  private peak = 0;

  /** true no quadro em que o som caiu bem abaixo do volume recente. */
  push(level: number): boolean {
    this.peak = Math.max(this.peak * DECAY, level);
    return level < this.peak * DIP_RATIO;
  }
}
