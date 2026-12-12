// Caminho do curso: lições, teoria curta e canções.
import { LESSONS, type Lesson } from './lessons';

/** Acertos para concluir uma lição. */
export const HITS_TO_PASS = 3;

export interface Theory {
  id: string;
  title: string;
  text: string;
  seq: string[];
  /** Prática guiada pelo pulso, no lugar do exemplo conferido pelo microfone. */
  practice?: PracticeStep[];
}

export interface PracticeStep {
  text: string;
  /** Mensagem enquanto o passo toca. */
  cue: string;
  /** false: começa direto, sem "espere". */
  countIn: boolean;
  bars: SongNote[][];
}

export interface SongNote {
  /** Vazio: batida sem nota (só ouvir). */
  hole: string;
  beats: number;
  /** Sílaba cantada nesta nota. */
  syllable?: string;
}

export interface Song {
  id: string;
  title: string;
  /** Passagens a treinar, se escolhidas à mão (senão, são achadas por regra). */
  passages?: string[][];
  /** Compassos de 4 batidas. */
  bars: SongNote[][];
}

/** "5 5 -5:2" → notas; sem ":", a nota dura uma batida. Sílabas separadas por espaço; "_" vira espaço. */
export const bar = (s: string, lyric = ''): SongNote[] => {
  const syl = lyric ? lyric.split(' ') : [];
  return s.split(' ').map((x, i) => {
    const [hole, beats] = x.split(':');
    return { hole, beats: beats ? Number(beats) : 1, ...(syl[i] ? { syllable: syl[i].replace(/_/g, ' ') } : {}) };
  });
};
const silentBar: SongNote[] = Array.from({ length: 4 }, () => ({ hole: '', beats: 1 }));

export const THEORY: Theory[] = [
  { id: 't1', title: 'Grave e agudo', seq: ['4', '-4'],
    text: 'Sons podem ser graves (grossos) ou agudos (finos). O -4 (Ré) é um pouco mais agudo que o 4 (Dó). Toque os dois e ouça a diferença.' },
  { id: 'tr', title: 'Como respirar na gaita', seq: ['4', '-4', '4', '-4'],
    text: 'Sopre com ar quente, como quem embaça um vidro. Aspire com a garganta aberta, como num "A", sem sugar. Toque devagar, deixando o ar vir da barriga.' },
  { id: 't2', title: 'O nome das notas', seq: ['4', '-4', '5', '-5', '6'],
    text: 'Cada furo tem sua nota. 4, -4, 5, -5 e 6 são Dó, Ré, Mi, Fá e Sol. Toque pensando no nome de cada uma.' },
  { id: 't3', title: 'Pulso e duração', seq: ['5', '5', '-5', '6'],
    text: 'A música tem uma batida regular, o pulso. Algumas notas duram uma batida; outras duram mais. Bata o pé e toque uma nota por batida.' },
  { id: 'tm', title: 'Como usar o metrônomo', seq: [],
    text: 'O metrônomo marca batidas iguais: 1, 2, 3, 4, e de novo. Os quatro primeiros números são só para esperar. Comece a tocar no 1 seguinte.',
    practice: [
      { text: 'Passo 1 de 3: só ouça e bata o pé a cada número.', cue: 'Bata o pé: 1, 2, 3, 4.', countIn: false, bars: [silentBar, silentBar] },
      { text: 'Passo 2 de 3: espere a contagem e toque o 4 uma vez por batida.', cue: 'Toque! Uma vez por batida.', countIn: true, bars: [bar('4 4 4 4'), bar('4 4 4 4')] },
      { text: 'Passo 3 de 3: espere a contagem e segure cada 4 por duas batidas.', cue: 'Toque! Segure por duas batidas.', countIn: true, bars: [bar('4:2 4:2'), bar('4:2 4:2')] },
    ] },
  { id: 't4', title: 'Escala, oitava e salto', seq: ['4', '7', '4', '6'],
    text: 'O 4 e o 7 são Dó: um grave e um agudo, a uma oitava de distância. A melodia pode andar nota a nota ou saltar. Toque 4 e 7; depois, o salto do 4 ao 6.' },
];

// Melodias tradicionais ou em domínio público; versos escritos para este app.
export const SONGS: Song[] = [
  { id: 's1', title: 'Ode à Alegria (Beethoven)', bars: [
    bar('5 5 -5 6', 'Vem to- car co-'), bar('6 -5 5 -4', 'mi- go_a- go- ra,'),
    bar('4 4 -4 5', 'so- pra le- ve,'), bar('5:1.5 -4:0.5 -4:2', 'sem cor- rer.'),
  ] },
  { id: 's2', title: 'Maria Tinha um Carneirinho', bars: [
    bar('5 -4 4 -4', 'Mi- nha gai- ta'), bar('5 5 5:2', 'vai can- tar,'),
    bar('-4 -4 -4:2', 'de- va- gar'), bar('5 6 6:2', 'vai so- ar.'),
  ] },
  { id: 's3', title: 'Brilha, Brilha, Estrelinha', bars: [
    bar('4 4 6 6', 'Lá no al- to,'), bar('-6 -6 6:2', 've- jo_a luz,'),
    bar('-5 -5 5 5', 'cla- ra, man- sa,'), bar('-4 -4 4:2', 'que con- duz.'),
  ] },
  // Frase final do verso, sem as duas notas de entrada
  { id: 's4', title: 'Oh! Susanna (Stephen Foster)', bars: [
    bar('5 6 6:1.5 -6:0.5', 'Vou sa- in- do'), bar('6 5 4:1.5 -4:0.5', 'pe- la_es- tra- da,'),
    bar('5 5 -4 -4', 'com a gai- ta_na'), bar('4:4', 'mão.'),
  ] },
];

export const songHoles = (s: Song): string[] => s.bars.flat().map((n) => n.hole);

export type CourseItem =
  | { kind: 'lesson'; id: string; label: string; seq: string[]; lesson: Lesson }
  | { kind: 'theory'; id: string; label: string; seq: string[]; theory: Theory }
  | { kind: 'song'; id: string; label: string; seq: string[]; song: Song }
  | {
      kind: 'drill'; id: string; label: string; seq: string[];
      /** Etapa do treino da música, 1 a 4. */
      stage: number;
      title: string;
      tip: string;
      bars: SongNote[][];
    };

const lesson = (i: number): CourseItem => ({ kind: 'lesson', id: LESSONS[i].id, label: LESSONS[i].t, seq: LESSONS[i].seq, lesson: LESSONS[i] });
const theory = (id: string): CourseItem => {
  const t = THEORY.find((x) => x.id === id)!;
  return { kind: 'theory', id, label: 'Teoria · ' + t.title, seq: t.seq, theory: t };
};
const song = (id: string): CourseItem => {
  const s = SONGS.find((x) => x.id === id)!;
  return { kind: 'song', id, label: 'Canção · ' + s.title, seq: songHoles(s), song: s };
};

export const COURSE: CourseItem[] = [
  lesson(0), theory('t1'), theory('tr'),
  lesson(1), theory('t2'),
  lesson(2), theory('t3'), theory('tm'), song('s1'), song('s2'),
  lesson(3), theory('t4'), song('s3'), song('s4'),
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
export function positionAt(song: Pick<Song, 'bars'>, beats: number, countIn = COUNT_IN): SongPosition | null {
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
