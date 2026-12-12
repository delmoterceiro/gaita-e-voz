// Gaita diatônica em Dó (C): notas de cada furo, bends e nomes de notas.

export const NOTE_NAMES = ['Dó', 'Dó#', 'Ré', 'Ré#', 'Mi', 'Fá', 'Fá#', 'Sol', 'Sol#', 'Lá', 'Lá#', 'Si'];
export const NOTE_LETTERS = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

/** Notas MIDI de sopro, furos 1 a 10. */
export const BLOW: readonly number[] = [60, 64, 67, 72, 76, 79, 84, 88, 91, 96];
/** Notas MIDI aspiradas, furos -1 a -10. */
export const DRAW: readonly number[] = [62, 67, 71, 74, 77, 81, 83, 86, 89, 93];

/** Notas alcançadas só com bend (' = meio tom abaixo). */
export const BENDS: Readonly<Record<number, string>> = {
  61: "-1'", 65: "-2''", 66: "-2'", 68: "-3'''", 69: "-3''", 70: "-3'", 73: "-4'",
  80: "-6'", 87: "8'", 90: "9'", 94: "10''", 95: "10'",
};

/** Furo ("4", "-4"...) → nota MIDI. */
export const HOLE_TO_MIDI: Readonly<Record<string, number>> = (() => {
  const map: Record<string, number> = {};
  BLOW.forEach((m, i) => (map[String(i + 1)] = m));
  DRAW.forEach((m, i) => (map['-' + (i + 1)] = m));
  return map;
})();

/** Classe de altura 0..11 (funciona com números negativos). */
export const pitchClass = (m: number): number => ((m % 12) + 12) % 12;

/** "Dó", "Ré#"... */
export const noteName = (m: number): string => NOTE_NAMES[pitchClass(m)];

/** "Dó (C4)" */
export const fullName = (m: number): string =>
  `${NOTE_NAMES[pitchClass(m)]} (${NOTE_LETTERS[pitchClass(m)]}${Math.floor(m / 12) - 1})`;

/** Furo da gaita que produz a nota, ou bend, ou "—". */
export function holeOf(m: number): string {
  const b = BLOW.indexOf(m);
  const d = DRAW.indexOf(m);
  if (m === 67) return '-2 ou 3';
  if (b >= 0) return String(b + 1);
  if (d >= 0) return '-' + (d + 1);
  return BENDS[m] ? BENDS[m] + ' bend' : '—';
}
