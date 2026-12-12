// Gera o treino de uma música: notas, passagens, frases, emendas e música inteira.
import { SONGS, songHoles, type CourseItem, type Song, type SongNote, bar } from './course';

/** Músicas da aba "Músicas". */
export const TRAINING_SONGS: Song[] = [
  {
    id: 'brilha', title: 'Brilha, Brilha, Estrelinha (inteira)',
    // ordem revista à mão: do mais fácil ao salto
    passages: ['6 6', '6 -6 -6 6', '5 5 -4', '4 6', '-4 6'].map((p) => p.split(' ')),
    bars: [
      bar('4 4 6 6', 'Lá no al- to,'), bar('-6 -6 6:2', 've- jo_a luz,'),
      bar('-5 -5 5 5', 'cla- ra, man- sa,'), bar('-4 -4 4:2', 'que con- duz.'),
      bar('6 6 -5 -5', 'Dor- me, dor- me,'), bar('5 5 -4:2', 'meu a- mor,'),
      bar('6 6 -5 -5', 'so- nha so- nhos'), bar('5 5 -4:2', 'cor de flor.'),
      bar('4 4 6 6', 'Lá no al- to,'), bar('-6 -6 6:2', 've- jo_a luz,'),
      bar('-5 -5 5 5', 'cla- ra, man- sa,'), bar('-4 -4 4:2', 'que con- duz.'),
    ],
  },
  ...SONGS.filter((s) => s.id !== 's3'),
];

const BARS_PER_PHRASE = 2;
const MAX_PASSAGES = 4;
const holeNumber = (h: string): number => Math.abs(Number(h));
const isDraw = (h: string): boolean => h.startsWith('-');
const holes = (notes: SongNote[]): string[] => notes.map((n) => n.hole);

/** Quanto maior, mais difícil: salto > mudar de furo e de ar > só um dos dois. */
export function passageDifficulty(a: string, b: string): number {
  const jump = Math.abs(holeNumber(a) - holeNumber(b));
  if (jump >= 2) return 2 + jump;
  return jump && isDraw(a) !== isDraw(b) ? 2 : 1;
}

/** Notas repetidas (se houver) e as passagens mais difíceis, da mais fácil à mais difícil. */
export function hardPassages(seq: string[]): string[][] {
  const seen = new Map<string, string[]>();
  let repeated: string[] | null = null;
  for (let i = 1; i < seq.length; i++) {
    const p = [seq[i - 1], seq[i]];
    if (p[0] === p[1]) repeated ??= p;
    else seen.set(p.join(' '), p);
  }
  const hard = [...seen.values()]
    .sort((x, y) => passageDifficulty(y[0], y[1]) - passageDifficulty(x[0], x[1]))
    .slice(0, MAX_PASSAGES - (repeated ? 1 : 0))
    .reverse();
  return repeated ? [repeated, ...hard] : hard;
}

/** Monta as etapas de treino da música. */
export function buildTraining(song: Song): CourseItem[] {
  const out: CourseItem[] = [];
  const drill = (stage: number, title: string, tip: string, bars: SongNote[][]): void => {
    out.push({
      kind: 'drill', id: `m:${song.id}:${out.length}`, stage, title, tip, bars,
      label: `${stage} · ${title}`, seq: holes(bars.flat()),
    });
  };
  const plain = (seq: string[]): SongNote[][] => [seq.map((hole) => ({ hole, beats: 1 }))];
  const seq = songHoles(song);

  // 1. notas, da mais grave à mais aguda
  const order = ['1', '-1', '2', '-2', '3', '-3', '4', '-4', '5', '-5', '6', '-6', '-7', '7', '-8', '8', '-9', '9', '-10', '10'];
  const notes = order.filter((h) => seq.includes(h));
  drill(1, 'Notas da música', 'Um furo de cada vez, com som limpo.', plain(notes));

  // 2. passagens
  for (const p of song.passages ?? hardPassages(seq))
    drill(2, `Passagem ${p.join(' → ')}`, new Set(p).size === 1 ? 'Separe as duas notas com a língua, como em "tá, tá".' : 'Devagar, sem tirar a boca da gaita.', plain(p));

  // 3. frases diferentes entre si
  const phrases: SongNote[][][] = [];
  for (let i = 0; i < song.bars.length; i += BARS_PER_PHRASE) phrases.push(song.bars.slice(i, i + BARS_PER_PHRASE));
  const used = new Set<string>();
  /** Só acrescenta trechos com notas ainda não treinadas. */
  const fresh = (bars: SongNote[][]): boolean => {
    const key = holes(bars.flat()).join(' ');
    if (used.has(key)) return false;
    used.add(key);
    return true;
  };
  let n = 0;
  for (const p of phrases) if (fresh(p)) drill(3, `Frase ${++n}`, 'Toque a frase inteira, sem pressa.', p);

  // 4. emendas: de duas em duas frases, depois acumulando até quase a música toda
  if (phrases.length > 2) {
    const join = (from: number, to: number): void => {
      const bars = phrases.slice(from, to).flat();
      if (fresh(bars)) drill(4, `Emendar: trecho ${from + 1} a ${to}`, 'Junte as frases sem parar entre elas.', bars);
    };
    for (let i = 0; i + 2 <= phrases.length; i += 2) join(i, i + 2);
    for (let to = 4; to < phrases.length; to += 2) join(0, to);
  }

  // 5 e 6. música inteira, sem pressa e depois no tempo
  out.push({ kind: 'song', id: `m:${song.id}:inteira`, label: '5 e 6 · Música inteira e no tempo', seq, song });
  return out;
}

export const stageOf = (c: CourseItem): number => (c.kind === 'drill' ? c.stage : 5);
