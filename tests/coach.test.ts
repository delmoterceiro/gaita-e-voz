import { describe, expect, it } from 'vitest';
import { DipDetector, rms } from '../src/detection/dip';
import { analyzeFrames, framesToNotes } from '../src/detection/analyze';
import { HOLE_TO_MIDI } from '../src/harmonica/harmonica';
import { Coach, SILENCE_MS, STUCK_MS, TRAINING_MS, describeMove, similarPassage, type CoachEvent, type HelpLog } from '../src/lessons/coach';
import { COURSE, SONGS, THEORY, collapseRepeats, positionAt, songHoles } from '../src/lessons/course';
import type { Diagnosis } from '../src/lessons/feedback';
import { LESSONS, matchLessonRecording } from '../src/lessons/lessons';
import { HARMONICA, concat, noteTone, silence } from './synth';

const SEQ = LESSONS[1].seq; // 4 -4 5 -5 6
const DT = 50;
let now = 1;

function sound(c: Coach, midi: number, ms: number, diagnosis: Diagnosis | null = null, dip = false): CoachEvent[] {
  const out: CoachEvent[] = [];
  for (let t = 0; t < ms; t += DT) {
    const e = c.sound({ midi, cents: 0, diagnosis, dt: DT, tol: 30, now: (now += DT), dip });
    if (e && e.type !== 'hold') out.push(e);
  }
  return out;
}
const play = (c: Coach, holes: string[]) => holes.flatMap((h) => sound(c, HOLE_TO_MIDI[h], 350));
const joint5: Diagnosis = { kind: 'joint', holes: ['5'] };
/** Chega ao 6 e trava nele por `ms`. */
const stuckOn6 = (c: Coach, ms = STUCK_MS) => {
  play(c, ['4', '-4', '5', '-5']);
  return sound(c, 48, ms, joint5).at(-1) as Extract<CoachEvent, { type: 'notice' }>;
};
const notice = (e: CoachEvent | null | undefined): string => (e && 'message' in e ? e.message : '');
const toTraining = (c: Coach) => (stuckOn6(c), stuckOn6(c), stuckOn6(c));

describe('Recomeço', () => {
  it('pausa de 10 s volta ao início; pausa curta ou relatório na tela, não', () => {
    const c = new Coach(SEQ);
    play(c, ['4', '-4']);
    for (let t = 0; t < SILENCE_MS - 100; t += DT) expect(c.silence(DT)).toBeNull();
    for (let t = 0; t < SILENCE_MS * 2; t += DT) c.silence(DT, true);
    expect(c.state.step).toBe(2);
    let e: CoachEvent | null = null;
    for (let t = 0; t < SILENCE_MS; t += DT) e ??= c.silence(DT);
    expect(notice(e)).toContain('recomeçar do 4');
    expect(c.state.step).toBe(0);
  });

  it('errar por menos de 20 s não apaga o avanço', () => {
    const c = new Coach(SEQ);
    stuckOn6(c, STUCK_MS - 1000);
    expect(c.state.step).toBe(4);
  });

  it('20 s de dificuldade retomam do início, dizendo o motivo', () => {
    const c = new Coach(SEQ);
    expect(notice(stuckOn6(c))).toBe(
      'Vamos retomar do 4 para treinar a passagem até o 6. Você estava pegando o 5 junto: faça um bico menor.',
    );
    expect(c.state.step).toBe(0);
    expect(c.phase).toBe('lesson');
  });
});

describe('Treino de passagem', () => {
  it('na terceira vez treina -5 → 6; três passagens devolvem à lição sem concluí-la', () => {
    const c = new Coach(SEQ);
    expect(notice(toTraining(c))).toContain('Treino de passagem: -5 → 6');
    expect(c.phase).toBe('passage');
    const ev = play(c, ['-5', '6', '-5', '6', '-5', '6']);
    expect(ev.some((e) => e.type === 'done')).toBe(false);
    expect(notice(ev.at(-1))).toContain('Passagem feita');
    expect(c.phase).toBe('lesson');
    expect(c.state.step).toBe(0);
  });

  it('sem sucesso, troca por -4 → 5 uma vez, relata e volta à original', () => {
    const c = new Coach(SEQ);
    toTraining(c);
    const ev = sound(c, 48, TRAINING_MS, joint5);
    expect(notice(ev.at(-1))).toContain('-4 → 5');
    expect(c.phase).toBe('similar');
    const back = play(c, ['-4', '5', '-4', '5', '-4', '5']).at(-1);
    expect(notice(back)).toBe(
      'Você fez bem o movimento de aspirar, andar um furo e soprar. A dificuldade parece ser mirar o 6. Vamos voltar à sequência original.',
    );
    // erro persistente: só relatório, sem recomeço nem nova troca
    for (let k = 0; k < 2; k++) {
      const e = k ? (sound(c, 48, STUCK_MS, joint5).at(-1) as never) : stuckOn6(c);
      expect(notice(e)).toContain('Possível causa: boca aberta demais');
      expect(c.phase).toBe('lesson');
      expect(c.state.step).toBe(4);
    }
  });

  it('se a parecida também falhar, aponta o movimento', () => {
    const c = new Coach(SEQ);
    toTraining(c);
    sound(c, 48, TRAINING_MS, joint5);
    expect(notice(sound(c, 48, TRAINING_MS, joint5).at(-1))).toContain('parece ser o movimento');
    expect(c.phase).toBe('lesson');
  });

  it('dificuldade na primeira nota: treina só ela, exigindo soltar o ar', () => {
    const c = new Coach(SEQ);
    for (let k = 0; k < 3; k++) sound(c, 48, STUCK_MS, joint5);
    expect(c.state.seq).toEqual(['4']);
    sound(c, 72, 3000);
    expect(c.passes).toBe(1);
    sound(c, 72, 50, null, true);
    sound(c, 72, 400);
    expect(c.passes).toBe(2);
  });

  it('a ajuda já dada é lembrada ao reabrir a lição', () => {
    const help: HelpLog = new Map();
    toTraining(new Coach(SEQ, help));
    const c = new Coach(SEQ, help);
    expect(notice(stuckOn6(c))).toContain('Possível causa');
  });

  it('canção não recomeça sozinha', () => {
    const c = new Coach(SEQ, undefined, false);
    play(c, ['4']);
    sound(c, 48, STUCK_MS * 2, joint5);
    for (let t = 0; t < SILENCE_MS * 2; t += DT) c.silence(DT);
    expect(c.state.step).toBe(1);
  });

  it('há passagem parecida para todas as passagens das lições', () => {
    for (const l of LESSONS)
      l.seq.forEach((h, k) => {
        const p = k ? [l.seq[k - 1], h] : [h];
        const s = similarPassage(p);
        expect(s, p.join(' ')).not.toBeNull();
        expect(describeMove(s!)).toBe(describeMove(p));
        expect(s).not.toEqual(p);
      });
  });
});

describe('Curso, teoria e canções', () => {
  it('segue a ordem combinada', () => {
    expect(COURSE.map((c) => c.id).join(' ')).toBe('l1 t1 tr l2 t2 l3 t3 tm s1 s2 l4 t4 s3 s4');
  });

  it('canções só usam furos já vistos nas lições e têm compassos de 4 batidas', () => {
    COURSE.forEach((c, i) => {
      if (c.kind !== 'song') return;
      const known = new Set(COURSE.slice(0, i).flatMap((x) => (x.kind === 'lesson' ? x.seq : [])));
      c.seq.forEach((h) => expect(known.has(h), `${c.label}: ${h}`).toBe(true));
    });
    for (const s of SONGS) for (const b of s.bars) expect(b.reduce((a, n) => a + n.beats, 0)).toBe(4);
  });

  it('cada nota das canções tem uma sílaba', () => {
    for (const s of SONGS) for (const n of s.bars.flat()) expect(n.syllable, `${s.title} ${n.hole}`).toBeTruthy();
  });

  it('prática do metrônomo: ouvir sem espera; tocar depois da contagem', () => {
    const steps = THEORY.find((t) => t.id === 'tm')!.practice!;
    expect(steps.map((p) => p.countIn)).toEqual([false, true, true]);
    for (const p of steps) for (const b of p.bars) expect(b.reduce((a, n) => a + n.beats, 0)).toBe(4);
    expect(steps[0].bars.flat().every((n) => !n.hole)).toBe(true);
    expect(positionAt(steps[0], 0, 0)).toEqual({ beat: 1, counting: false, note: 0 });
  });

  it('teoria tem no máximo 4 frases curtas', () => {
    for (const t of THEORY) expect(t.text.split(/[.!?](?:\s|$)/).filter(Boolean).length).toBeLessThanOrEqual(4);
  });

  it('pulso: contagem de 4, depois as notas com sua duração', () => {
    const s = SONGS[0];
    expect(positionAt(s, 3.9)).toEqual({ beat: 4, counting: true, note: 0 });
    expect(positionAt(s, 4)).toEqual({ beat: 1, counting: false, note: 0 });
    expect(positionAt(s, 17.4)?.note).toBe(12);
    expect(positionAt(s, 17.6)?.note).toBe(13);
    expect(positionAt(s, 20)).toBeNull();
    expect(positionAt(s, 0, 0)).toEqual({ beat: 1, counting: false, note: 0 });
  });

  it.each(SONGS.map((s) => [s.title, s] as const))('gravação de "%s" é reconhecida inteira', async (_, s) => {
    const audio = concat(songHoles(s).flatMap((h) => [noteTone(HOLE_TO_MIDI[h], { seconds: 0.4, harmonics: HARMONICA }), silence(0.12)]));
    const c = collapseRepeats(songHoles(s));
    const notes = framesToNotes(await analyzeFrames(audio, 44100, 180));
    expect(matchLessonRecording(c.seq, notes).every(Boolean)).toBe(true);
    expect(c.index).toHaveLength(songHoles(s).length);
  });
});

describe('Notas repetidas', () => {
  const run = (audio: Float32Array): boolean => {
    const d = new DipDetector();
    let dip = false;
    for (let p = 0; p + 2048 < audio.length; p += 735) if (d.push(rms(audio.subarray(p, p + 2048)))) dip = true;
    return dip;
  };
  const note = (s: number) => noteTone(76, { seconds: s, harmonics: HARMONICA });

  it('um sopro longo não vale por duas notas', () => expect(run(note(2))).toBe(false));
  it('uma pausa curta separa as duas notas', () => expect(run(concat([note(0.6), silence(0.07), note(0.6)]))).toBe(true));

  it('5 5 só avança depois de soltar o ar', () => {
    const c = new Coach(['5', '5', '6'], undefined, false);
    sound(c, 76, 2000);
    expect(c.state.step).toBe(1);
    sound(c, 76, 50, null, true);
    sound(c, 76, 400);
    expect(c.state.step).toBe(2);
  });
});
