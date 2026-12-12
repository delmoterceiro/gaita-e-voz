// Acompanha uma lição: recomeça após pausa longa ou dificuldade, conduz o treino
// de passagem, troca por uma sequência parecida e escreve relatórios (sem DOM).
import { holeOf, noteName } from '../harmonica/harmonica';
import type { Diagnosis } from './feedback';
import { lessonFrame, lessonSilence, newSequence, type LessonState } from './lessons';

/** Tempo tocando sem acertar a mesma nota até o app ajudar. */
export const STUCK_MS = 20_000;
/** Pausa que faz a lição recomeçar. */
export const SILENCE_MS = 10_000;
/** Tempo tocando em cada treino antes de mudar de estratégia. */
export const TRAINING_MS = 60_000;
export const MAX_RESTARTS = 2;
export const TRAINING_PASSES = 3;

/** Passagem difícil → passagem com movimento parecido. Uma nota só: outro furo. */
const SIMILAR: Record<string, string[]> = {
  '4': ['5'],
  '4 -4': ['5', '-5'], '5 -5': ['4', '-4'], '6 -6': ['5', '-5'],
  '-4 4': ['-5', '5'], '-5 5': ['-4', '4'], '-7 7': ['-5', '5'],
  '-4 5': ['-5', '6'], '-5 6': ['-4', '5'],
  '5 -4': ['6', '-5'], '6 -5': ['5', '-4'],
  '-6 -7': ['-4', '-5'],
};
export const similarPassage = (p: string[]): string[] | null => SIMILAR[p.join(' ')] ?? null;

interface Help {
  restarts: number;
  /** O treino desta nota já foi usado: não há novos recomeços nem trocas. */
  trained: boolean;
}
/** Ajuda já dada, por posição na lição. Vale até fechar o app. */
export type HelpLog = Map<number, Help>;

export type CoachEvent =
  | { type: 'hold' }
  | { type: 'step'; message: string }
  | { type: 'done'; seconds: number }
  /** `changed`: a sequência na tela mudou ou voltou ao começo. */
  | { type: 'notice'; message: string; changed: boolean };

export interface CoachInput {
  midi: number;
  cents: number;
  diagnosis: Diagnosis | null;
  dt: number;
  tol: number;
  now: number;
  dip?: boolean;
}

const isDraw = (h: string): boolean => h.startsWith('-');
const verb = (h: string): string => (isDraw(h) ? 'aspirar' : 'soprar');

export function describeMove(p: string[]): string {
  if (p.length === 1) return `${verb(p[0])} um furo só`;
  const [a, b] = p;
  if (Math.abs(Number(a)) === Math.abs(Number(b))) return `${verb(a)} e ${verb(b)} no mesmo furo`;
  if (isDraw(a) === isDraw(b)) return `andar um furo, sempre ${isDraw(a) ? 'aspirando' : 'soprando'}`;
  return `${verb(a)}, andar um furo e ${verb(b)}`;
}

/** Soma quanto tempo cada problema apareceu, para o relatório. */
class CauseLog {
  private ms = new Map<string, { d: Diagnosis | null; ms: number }>();
  add(d: Diagnosis | null, dt: number): void {
    const key = !d ? 'ok' : d.kind === 'joint' ? 'j' + d.holes.join() : d.kind === 'wrong' ? 'w' + d.midi : d.kind;
    const e = this.ms.get(key) ?? { d, ms: 0 };
    e.ms += dt;
    this.ms.set(key, e);
  }
  /** Problema mais frequente; null = a nota saía certa, mas sem firmeza. */
  main(): Diagnosis | null {
    return [...this.ms.values()].sort((a, b) => b.ms - a.ms)[0]?.d ?? null;
  }
}

function shortCause(d: Diagnosis | null): string {
  if (!d) return 'A nota saía, mas oscilava: mantenha o ar constante.';
  if (d.kind === 'joint') return `Você estava pegando o ${d.holes.join(' e o ')} junto: faça um bico menor.`;
  if (d.kind === 'wrong') return `Saía ${playedName(d.midi)}: confira o furo e o sentido do ar.`;
  return d.kind === 'flat' ? 'A nota saía baixa: use menos força.' : 'A nota saía alta: use ar leve e constante.';
}

function report(hole: string, d: Diagnosis | null): string {
  if (!d) return `O ${hole} sai certo, mas não se mantém. Possível causa: ar irregular. Descanse e tente um ar leve e contínuo.`;
  if (d.kind === 'joint')
    return `No ${hole}, na maior parte do tempo o ${d.holes.join(' e o ')} soou junto. Possível causa: boca aberta demais. Tente um bico menor.`;
  if (d.kind === 'wrong')
    return `No lugar do ${hole}, saiu mais ${playedName(d.midi)}. Possível causa: furo ou sentido do ar trocado. Olhe o desenho e vá devagar.`;
  return d.kind === 'flat'
    ? `O ${hole} sai baixo na maior parte do tempo. Possível causa: força demais. Descanse e toque mais leve.`
    : `O ${hole} sai alto na maior parte do tempo. Possível causa: boca tensa. Descanse e relaxe os lábios.`;
}

function playedName(midi: number): string {
  const h = holeOf(midi);
  return noteName(midi) + (h === '—' ? '' : ` (furo ${h})`);
}

export class Coach {
  phase: 'lesson' | 'passage' | 'similar' = 'lesson';
  state: LessonState;
  passes = 0;
  private stuck = 0;
  private silent = 0;
  private training = 0;
  private passage: string[] = [];
  private hardStep = 0;
  private causes = new CauseLog();

  constructor(private seq: string[], private help: HelpLog = new Map(), private assist = true, private maxRestarts = MAX_RESTARTS) {
    this.state = newSequence(seq);
  }

  /** Volta ao primeiro furo da lição (sai do treino, se houver). */
  restart(): void {
    this.phase = 'lesson';
    this.state = newSequence(this.seq);
    this.stuck = this.silent = this.training = this.passes = 0;
    this.causes = new CauseLog();
  }

  /** A nota de referência tocou: a pausa não conta. */
  resetSilence(): void {
    this.silent = 0;
  }

  /** Sem som. `paused`: há um relatório na tela para ler. */
  silence(dt: number, paused = false): CoachEvent | null {
    lessonSilence(this.state, dt);
    this.silent = paused ? 0 : this.silent + dt;
    if (!this.assist || this.phase !== 'lesson' || this.state.done || !this.state.step || this.silent < SILENCE_MS) return null;
    this.restart();
    return { type: 'notice', message: `Pausa longa: vamos recomeçar do ${this.seq[0]}.`, changed: true };
  }

  /** Há som: confere a nota e decide se é hora de ajudar. */
  sound(i: CoachInput): CoachEvent | null {
    if (this.state.done) return null;
    this.silent = 0;
    const ev = lessonFrame(this.state, i.midi, i.cents, i.dt, i.tol, i.now, i.dip);
    if (ev?.type === 'step') {
      this.stuck = 0;
      this.causes = new CauseLog();
    }
    if (this.phase === 'lesson') {
      if (ev?.type === 'done') return ev;
      if (ev?.type === 'step') return { type: 'step', message: `Boa! Agora o ${ev.next}.` };
      if (!this.assist) return { type: 'hold' };
      this.stuck += i.dt;
      this.causes.add(i.diagnosis, i.dt);
      return this.stuck >= STUCK_MS ? this.onStuck() : { type: 'hold' };
    }
    this.training += i.dt;
    if (ev?.type === 'done') {
      this.passes++;
      if (this.passes >= TRAINING_PASSES) return this.endTraining(true);
      const last = this.state.seq[this.state.seq.length - 1];
      this.state = newSequence(this.state.seq);
      this.state.needRelease = this.state.seq[0] === last;
      return { type: 'notice', message: `Boa! ${this.passes} de ${TRAINING_PASSES}. De novo: ${this.state.seq.join(' → ')}.`, changed: true };
    }
    if (this.training >= TRAINING_MS) return this.endTraining(false);
    return ev?.type === 'step' ? { type: 'step', message: `Boa! Agora o ${ev.next}.` } : { type: 'hold' };
  }

  private onStuck(): CoachEvent {
    const step = this.state.step;
    const hole = this.seq[step];
    const cause = this.causes.main();
    const h = this.help.get(step) ?? { restarts: 0, trained: false };
    this.help.set(step, h);
    this.stuck = 0;
    this.causes = new CauseLog();
    if (h.trained) return { type: 'notice', message: report(hole, cause), changed: false };
    if (h.restarts < this.maxRestarts) {
      h.restarts++;
      this.restart();
      const intro = step ? `Vamos retomar do ${this.seq[0]} para treinar a passagem até o ${hole}.` : `Vamos com calma no ${hole}.`;
      return { type: 'notice', message: `${intro} ${shortCause(cause)}`, changed: true };
    }
    h.trained = true;
    this.hardStep = step;
    this.passage = step ? [this.seq[step - 1], hole] : [hole];
    this.train('passage', this.passage);
    return {
      type: 'notice',
      message: `Treino de passagem: ${this.passage.join(' → ')}, ${TRAINING_PASSES} vezes. Não conta como acerto.`,
      changed: true,
    };
  }

  private train(phase: 'passage' | 'similar', seq: string[]): void {
    this.phase = phase;
    this.state = newSequence(seq);
    this.training = this.passes = this.stuck = 0;
  }

  private endTraining(ok: boolean): CoachEvent {
    const hole = this.seq[this.hardStep];
    const similar = similarPassage(this.passage);
    if (!ok && this.phase === 'passage' && similar) {
      this.train('similar', similar);
      return {
        type: 'notice',
        message: `Vamos variar: ${similar.join(' → ')}, ${TRAINING_PASSES} vezes. O movimento é parecido e também não conta como acerto.`,
        changed: true,
      };
    }
    const wasSimilar = this.phase === 'similar';
    this.restart();
    const message = !wasSimilar
      ? ok
        ? `Passagem feita! Agora a sequência original, desde o ${this.seq[0]}.`
        : `Descanse um pouco. Vamos voltar à sequência original, desde o ${this.seq[0]}.`
      : ok
        ? `Você fez bem o movimento de ${describeMove(this.passage)}. A dificuldade parece ser mirar o ${hole}. Vamos voltar à sequência original.`
        : 'A dificuldade parece ser o movimento, não o furo. Descanse e faça mais devagar. Vamos voltar à sequência original.';
    return { type: 'notice', message, changed: true };
  }
}
