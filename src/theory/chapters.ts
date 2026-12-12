// Capítulos da aba Teoria: leitura curta, exemplo em som e exercício opcional.
import { bar, type SongNote } from '../lessons/course';

export interface ExampleNote {
  /** null = pausa. */
  midi: number | null;
  beats: number;
  /** 0 a 1 (padrão 0,3). */
  vol?: number;
  wave?: OscillatorType;
}

export interface Example {
  label: string;
  notes: ExampleNote[];
  bpm?: number;
  /** Marca a batida junto. */
  click?: boolean;
}

export type Exercise =
  /** O app confere a sequência. */
  | { kind: 'seq'; task: string; seq: string[]; done: string }
  /** A mesma nota, fraca e depois forte. */
  | { kind: 'volume'; task: string; hole: string }
  /** A mesma nota, curta e depois longa. */
  | { kind: 'duration'; task: string; hole: string }
  /** Guiado pelo pulso, sem conferência. */
  | { kind: 'pulse'; task: string; bars: SongNote[][] }
  /** Comparação de ouvido, sem conferência. */
  | { kind: 'ear'; task: string };

export interface Chapter {
  /** Número fixo, citado nas lições. */
  id: string;
  title: string;
  text: string;
  examples: Example[];
  exercise: Exercise;
}

/** Notas seguidas, todas com a mesma duração. */
const run = (midis: number[], beats = 1): ExampleNote[] => midis.map((midi) => ({ midi, beats }));
const SCALE = [72, 74, 76, 77, 79, 81, 83, 84];

export const GROUPS: { title: string; chapters: Chapter[] }[] = [
  {
    title: '1. O som',
    chapters: [
      {
        id: '1.1', title: 'Grave e agudo',
        text: 'Altura é o quanto um som é grave (grosso) ou agudo (fino). Na gaita, em geral, quanto maior o número do furo, mais agudo o som. Altura não é volume: um som agudo pode ser bem fraquinho.',
        examples: [
          { label: 'Grave', notes: run([60], 2) },
          { label: 'Agudo', notes: run([84], 2) },
        ],
        exercise: { kind: 'seq', task: 'Toque 4, 6 e 7 e ouça o som ficar mais agudo.', seq: ['4', '6', '7'], done: 'Isso! Cada nota foi mais aguda que a anterior.' },
      },
      {
        id: '1.2', title: 'Volume',
        text: 'Volume é a força do som: fraco ou forte. A nota continua a mesma, só muda a quantidade de ar. Na gaita, pouco ar já basta: forte não quer dizer soprar com toda a força.',
        examples: [
          { label: 'Fraco', notes: [{ midi: 72, beats: 2, vol: 0.07 }] },
          { label: 'Forte', notes: [{ midi: 72, beats: 2, vol: 0.45 }] },
        ],
        exercise: { kind: 'volume', task: 'Toque o 4 bem fraco, pare, e toque o 4 mais forte.', hole: '4' },
      },
      {
        id: '1.3', title: 'Timbre',
        text: 'Timbre é a "cor" do som. É ele que deixa você reconhecer a gaita, o violão ou uma voz, mesmo quando fazem a mesma nota. Na gaita, as mãos e a boca mudam o timbre.',
        examples: [
          { label: 'Som liso', notes: [{ midi: 72, beats: 2, wave: 'sine' }] },
          { label: 'Som áspero', notes: [{ midi: 72, beats: 2, wave: 'sawtooth', vol: 0.15 }] },
        ],
        exercise: { kind: 'ear', task: 'Segure o 4 e abra e feche a mão em concha atrás da gaita. A nota é a mesma; ouça a cor mudar.' },
      },
      {
        id: '1.4', title: 'Duração',
        text: 'Duração é quanto tempo a nota soa. Ela se conta em batidas: no compasso mais comum, a semínima vale 1, a mínima vale 2 e a semibreve vale 4.',
        examples: [
          { label: '1 batida', notes: run([72], 1) },
          { label: '2 batidas', notes: run([72], 2) },
          { label: '4 batidas', notes: run([72], 4) },
        ],
        exercise: { kind: 'duration', task: 'Toque o 4 bem curto, pare, e segure o 4 por uns 3 segundos.', hole: '4' },
      },
    ],
  },
  {
    title: '2. As notas',
    chapters: [
      {
        id: '2.1', title: 'Por que há mais de um Dó?',
        text: 'Os nomes são só sete: Dó, Ré, Mi, Fá, Sol, Lá e Si. Depois do Si, eles recomeçam, mais agudos. Na sua gaita, o Dó está no 1, 4, 7 e 10 soprados; de um Dó ao próximo há uma oitava. Já o -2 e o 3 são o mesmo Sol, na mesma altura.',
        examples: [
          { label: 'Os 4 Dós', notes: run([60, 72, 84, 96]) },
          { label: 'Do Dó ao Dó', notes: run(SCALE, 0.5) },
        ],
        exercise: { kind: 'seq', task: 'Toque o 4 e o 7: dois Dós, a uma oitava de distância.', seq: ['4', '7'], done: 'Isso! O mesmo nome, um mais grave e outro mais agudo.' },
      },
      {
        id: '2.2', title: 'Semitom',
        text: 'Semitom é a menor distância entre duas notas na nossa música. Entre Mi e Fá e entre Si e Dó há só um semitom: são notas "vizinhas de porta".',
        examples: [
          { label: 'Mi → Fá', notes: run([76, 77]) },
          { label: 'Si → Dó', notes: run([83, 84]) },
        ],
        exercise: { kind: 'seq', task: 'Toque 5 e -5; depois, -7 e 7. Ouça como são próximas.', seq: ['5', '-5', '-7', '7'], done: 'Isso! Você tocou dois semitons: Mi-Fá e Si-Dó.' },
      },
      {
        id: '2.3', title: 'Tom',
        text: 'Tom é a distância de dois semitons. De Dó a Ré há um tom, porque existe uma nota no meio: o Dó# (Dó sustenido). Compare com o semitom: o passo do tom é maior.',
        examples: [
          { label: 'Tom: Dó → Ré', notes: run([72, 74]) },
          { label: 'Semitom: Mi → Fá', notes: run([76, 77]) },
        ],
        exercise: { kind: 'seq', task: 'Toque 4, -4 e 5: de uma nota à outra, sempre um tom.', seq: ['4', '-4', '5'], done: 'Isso! Dó-Ré e Ré-Mi: dois tons.' },
      },
      {
        id: '2.4', title: 'Gaita em Dó: o outro "tom"',
        text: 'A palavra "tom" tem outro sentido: tonalidade, a nota que é a "casa" da música. Sua gaita é em Dó, então muitas melodias descansam no Dó. Parar em outra nota pode dar a sensação de que falta algo.',
        examples: [
          { label: 'Fica no ar', notes: run([72, 76, 79, 76, 74]) },
          { label: 'Chega em casa', notes: run([72, 76, 79, 76, 74, 72]) },
        ],
        exercise: { kind: 'seq', task: 'Toque 5 e -4 e sinta que falta algo. Termine no 4.', seq: ['5', '-4', '4'], done: 'Isso! No 4, a música chega em casa.' },
      },
      {
        id: '2.5', title: 'Escala de Dó',
        text: 'Escala é uma fila de notas em ordem. A escala maior segue sempre estes passos: tom, tom, semitom, tom, tom, tom, semitom. Do 4 ao 7, a gaita traz essa escala pronta.',
        examples: [{ label: 'Ouvir a escala', notes: run(SCALE), bpm: 80 }],
        exercise: { kind: 'seq', task: 'Toque a escala. Atenção ao -6 → -7: são duas aspiradas seguidas.', seq: ['4', '-4', '5', '-5', '6', '-6', '-7', '7'], done: 'Isso! Você tocou a escala de Dó maior completa.' },
      },
    ],
  },
  {
    title: '3. O ritmo',
    chapters: [
      {
        id: '3.1', title: 'Pulso e andamento',
        text: 'Pulso é a batida regular que faz você bater o pé. Andamento é a velocidade do pulso, medida em batidas por minuto (bpm): 60 bpm é uma batida por segundo.',
        examples: [
          { label: 'Lento (60)', notes: run([72, 72, 72, 72]), bpm: 60, click: true },
          { label: 'Rápido (110)', notes: run([72, 72, 72, 72]), bpm: 110, click: true },
        ],
        exercise: { kind: 'pulse', task: 'Espere a contagem e toque o 4 uma vez por batida.', bars: [bar('4 4 4 4'), bar('4 4 4 4')] },
      },
      {
        id: '3.2', title: 'Compasso',
        text: 'Compasso é um grupo de batidas. O mais comum tem quatro: 1, 2, 3, 4. A primeira costuma ser um pouco mais forte. Nas canções do app, as barras separam os compassos.',
        examples: [
          { label: 'Dois compassos', click: true, notes: [72, 72, 72, 72, 79, 79, 79, 79].map((midi, i) => ({ midi, beats: 1, vol: i % 4 ? 0.2 : 0.45 })) },
        ],
        exercise: { kind: 'pulse', task: 'Um compasso no 4 e outro no 6. Toque o 1 com um pouco mais de ar.', bars: [bar('4 4 4 4'), bar('6 6 6 6')] },
      },
      {
        id: '3.3', title: 'Colcheia',
        text: 'Colcheia é a nota de meia batida, no compasso mais comum. Cabem duas em cada batida; para contar, diga "1 e 2 e 3 e 4 e". Separe as notas com a língua, como em "tá-tá".',
        examples: [{ label: 'Tá, tá, tá-tá, tá', click: true, notes: [1, 1, 0.5, 0.5, 1].map((beats) => ({ midi: 72, beats })) }],
        exercise: { kind: 'pulse', task: 'Toque: tá, tá, tá-tá, tá. As duas do meio são colcheias.', bars: [bar('4 4 4:0.5 4:0.5 4'), bar('4 4 4:0.5 4:0.5 4')] },
      },
      {
        id: '3.4', title: 'Pausa',
        text: 'Pausa é o silêncio que faz parte da música. Ela também tem duração e deve ser contada. Na gaita, é uma boa hora para acertar a respiração.',
        examples: [
          { label: 'Três notas e uma pausa', click: true, notes: [72, 72, 72, null, 72, 72, 72, null].map((midi) => ({ midi, beats: 1 })) },
        ],
        exercise: { kind: 'pulse', task: 'Toque o 4 três vezes e fique em silêncio na quarta batida.', bars: [1, 2].map(() => [...bar('4 4 4'), { hole: '', beats: 1 }]) },
      },
    ],
  },
];

export const CHAPTERS: Chapter[] = GROUPS.flatMap((g) => g.chapters);

/** Habilidade de cada lição e o capítulo que a explica. */
export const LESSON_NOTES: Record<string, { skill: string; chapter: string }> = {
  l1: { skill: 'trocar sopro e aspiração no mesmo furo. De 4 a -4 há um tom.', chapter: '2.3' },
  l2: { skill: 'andar um furo alternando o ar. De 5 a -5 há só um semitom.', chapter: '2.2' },
  l3: { skill: 'subir e descer sem parar, do grave ao agudo e de volta.', chapter: '1.1' },
  l4: { skill: 'tocar a escala inteira, com duas aspiradas seguidas (-6 e -7).', chapter: '2.5' },
};
