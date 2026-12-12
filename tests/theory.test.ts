import { describe, expect, it } from 'vitest';
import { HOLE_TO_MIDI } from '../src/harmonica/harmonica';
import { LESSONS } from '../src/lessons/lessons';
import { CHAPTERS, GROUPS, LESSON_NOTES } from '../src/theory/chapters';
import { NoteMeter, checkDuration, checkVolume, type PlayedNote } from '../src/theory/measure';

const find = (id: string) => CHAPTERS.find((c) => c.id === id)!;
/** Distâncias, em semitons, entre as notas do exercício. */
const steps = (id: string): number[] => {
  const e = find(id).exercise;
  const m = e.kind === 'seq' ? e.seq.map((h) => HOLE_TO_MIDI[h]) : [];
  return m.slice(1).map((x, i) => x - m[i]);
};

describe('Capítulos de teoria', () => {
  it('têm numeração do grupo, texto curto, exemplo e exercício', () => {
    GROUPS.forEach((g, i) => g.chapters.forEach((c, k) => expect(c.id).toBe(`${i + 1}.${k + 1}`)));
    for (const c of CHAPTERS) {
      expect(c.text.length, c.id).toBeLessThan(270);
      expect(c.examples.length, c.id).toBeGreaterThan(0);
      expect(c.exercise.task).toBeTruthy();
    }
  });

  it('exercícios só usam os furos 4 a 7', () => {
    for (const { exercise: e } of CHAPTERS) {
      const holes = e.kind === 'seq' ? e.seq : e.kind === 'pulse' ? e.bars.flat().map((n) => n.hole) : 'hole' in e ? [e.hole] : [];
      for (const h of holes.filter(Boolean)) expect(Math.abs(Number(h)) >= 4 && Math.abs(Number(h)) <= 7).toBe(true);
      if (e.kind === 'pulse') for (const b of e.bars) expect(b.reduce((a, n) => a + n.beats, 0)).toBe(4);
    }
  });

  it('a teoria bate com as notas da gaita', () => {
    expect(steps('2.1')).toEqual([12]); // oitava
    expect([steps('2.2')[0], steps('2.2')[2]]).toEqual([1, 1]); // semitons
    expect(steps('2.3')).toEqual([2, 2]); // tons
    expect(steps('2.5')).toEqual([2, 2, 1, 2, 2, 2, 1]); // escala maior
    expect(HOLE_TO_MIDI['-2']).toBe(HOLE_TO_MIDI['3']);
    for (const h of ['1', '4', '7', '10']) expect(HOLE_TO_MIDI[h] % 12).toBe(0);
  });

  it('cada lição aponta um capítulo que existe', () => {
    for (const l of LESSONS) expect(find(LESSON_NOTES[l.id].chapter)).toBeTruthy();
  });
});

describe('Volume e duração', () => {
  const play = (m: NoteMeter, ms: number, level: number): PlayedNote | null => {
    for (let t = 0; t < ms; t += 16) m.push(true, level, 16);
    let out: PlayedNote | null = null;
    for (let t = 0; t < 300; t += 16) out ??= m.push(false, 0, 16);
    return out;
  };

  it('mede a nota e ignora estalos e falhas curtas', () => {
    const m = new NoteMeter();
    expect(play(m, 60, 0.1)).toBeNull();
    for (let t = 0; t < 500; t += 10) m.push(true, 0.1, 10);
    expect(m.push(false, 0, 50)).toBeNull();
    const n = play(m, 496, 0.1)!;
    expect(n.ms).toBeGreaterThan(950);
    expect(n.level).toBeCloseTo(0.1);
  });

  it('volume: exige diferença clara, na ordem certa', () => {
    const n = (level: number) => ({ ms: 500, level });
    expect(checkVolume(n(0.05), n(0.15)).ok).toBe(true);
    expect(checkVolume(n(0.1), n(0.11)).text).toContain('parecidas');
    expect(checkVolume(n(0.15), n(0.05)).text).toContain('mais fraca');
  });

  it('duração: curta menos de 1 s, longa mais de 2 s', () => {
    const n = (ms: number) => ({ ms, level: 0.1 });
    expect(checkDuration(n(400), n(3000))).toEqual({ ok: true, text: 'Isso! Curta: 0,4 s. Longa: 3,0 s.' });
    expect(checkDuration(n(1500), n(3000)).ok).toBe(false);
    expect(checkDuration(n(400), n(1200)).ok).toBe(false);
  });
});
