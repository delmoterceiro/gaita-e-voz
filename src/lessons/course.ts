// Caminho do curso: lições, teoria curta e canções.
import { LESSONS, type Lesson } from './lessons';

/** Acertos para concluir uma lição. */
export const HITS_TO_PASS = 3;

export interface Theory {
  id: string;
  title: string;
  text: string;
  seq: string[];
}

export interface SongNote {
  hole: string;
  beats: number;
}

export interface Song {
  id: string;
  title: string;
  /** Compassos de 4 batidas. */
  bars: SongNote[][];
}

export const THEORY: Theory[] = [
  { id: 't1', title: 'Grave e agudo', seq: ['4', '-4'],
    text: 'Sons podem ser graves (grossos) ou agudos (finos). O -4 (Ré) é um pouco mais agudo que o 4 (Dó). Toque os dois e ouça a diferença.' },
  { id: 't2', title: 'O nome das notas', seq: ['4', '-4', '5', '-5', '6'],
    text: 'Cada furo tem sua nota. 4, -4, 5, -5 e 6 são Dó, Ré, Mi, Fá e Sol. Toque pensando no nome de cada uma.' },
  { id: 't3', title: 'Pulso e duração', seq: ['5', '5', '-5', '6'],
    text: 'A música tem uma batida regular, o pulso. Algumas notas duram uma batida; outras duram mais. Bata o pé e toque uma nota por batida.' },
  { id: 't4', title: 'Escala, oitava e salto', seq: ['4', '7', '4', '6'],
    text: 'O 4 e o 7 são Dó: um grave e um agudo, a uma oitava de distância. A melodia pode andar nota a nota ou saltar. Toque 4 e 7; depois, o salto do 4 ao 6.' },
];

/** "5 5 -5:2" → notas; sem ":", a nota dura uma batida. */
const bar = (s: string): SongNote[] =>
  s.split(' ').map((x) => {
    const [hole, beats] = x.split(':');
    return { hole, beats: beats ? Number(beats) : 1 };
  });

// Melodias tradicionais ou em domínio público.
export const SONGS: Song[] = [
  { id: 's1', title: 'Ode à Alegria (Beethoven)', bars: ['5 5 -5 6', '6 -5 5 -4', '4 4 -4 5', '5:1.5 -4:0.5 -4:2'].map(bar) },
  { id: 's2', title: 'Maria Tinha um Carneirinho', bars: ['5 -4 4 -4', '5 5 5:2', '-4 -4 -4:2', '5 6 6:2'].map(bar) },
  { id: 's3', title: 'Brilha, Brilha, Estrelinha', bars: ['4 4 6 6', '-6 -6 6:2', '-5 -5 5 5', '-4 -4 4:2'].map(bar) },
];

export const songHoles = (s: Song): string[] => s.bars.flat().map((n) => n.hole);

export type CourseItem =
  | { kind: 'lesson'; id: string; label: string; seq: string[]; lesson: Lesson }
  | { kind: 'theory'; id: string; label: string; seq: string[]; theory: Theory }
  | { kind: 'song'; id: string; label: string; seq: string[]; song: Song };

const lesson = (i: number): CourseItem => ({ kind: 'lesson', id: LESSONS[i].id, label: LESSONS[i].t, seq: LESSONS[i].seq, lesson: LESSONS[i] });
const theory = (i: number): CourseItem => ({ kind: 'theory', id: THEORY[i].id, label: 'Teoria · ' + THEORY[i].title, seq: THEORY[i].seq, theory: THEORY[i] });
const song = (i: number): CourseItem => ({ kind: 'song', id: SONGS[i].id, label: 'Canção · ' + SONGS[i].title, seq: songHoles(SONGS[i]), song: SONGS[i] });

export const COURSE: CourseItem[] = [
  lesson(0), theory(0),
  lesson(1), theory(1),
  lesson(2), theory(2), song(0), song(1),
  lesson(3), theory(3), song(2),
];

/** Confere notas repetidas em gravação: a análise junta "5 5" em um 5 só. */
export function collapseRepeats(seq: string[]): { seq: string[]; index: number[] } {
  const out: string[] = [];
  const index = seq.map((h) => {
    if (out[out.length - 1] !== h) out.push(h);
    return out.length - 1;
  });
  return { seq: out, index };
}

export const COUNT_IN = 4;
export const BEATS_PER_BAR = 4;

export interface SongPosition {
  /** Batida do compasso, 1 a 4. */
  beat: number;
  /** Ainda na contagem inicial. */
  counting: boolean;
  /** Índice da nota atual. */
  note: number;
}

/** Onde a canção está `beats` batidas após o início (a contagem vem antes), ou null se acabou. */
export function positionAt(song: Song, beats: number, countIn = COUNT_IN): SongPosition | null {
  const beat = (Math.floor(beats) % BEATS_PER_BAR) + 1;
  if (beats < countIn) return { beat, counting: true, note: 0 };
  let end = countIn;
  const notes = song.bars.flat();
  for (let i = 0; i < notes.length; i++) {
    end += notes[i].beats;
    if (beats < end) return { beat, counting: false, note: i };
  }
  return null;
}
