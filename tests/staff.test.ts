import { describe, expect, it } from 'vitest';
import { HOLE_TO_MIDI } from '../src/harmonica/harmonica';
import { bar } from '../src/lessons/course';
import { BEAT_W, placeNotes, staffStep, xAt } from '../src/lessons/staffLayout';
import { TRAINING_SONGS } from '../src/lessons/training';

const step = (h: string): number => staffStep(HOLE_TO_MIDI[h]);

describe('Pauta', () => {
  it('põe cada furo na linha ou no espaço certo da clave de Sol', () => {
    expect(staffStep(64)).toBe(0); // Mi: primeira linha
    expect(staffStep(77)).toBe(8); // Fá agudo: quinta linha
    expect(['4', '-4', '5', '-5', '6', '-6', '-7', '7'].map(step)).toEqual([5, 6, 7, 8, 9, 10, 11, 12]);
    expect(step('1')).toBe(-2); // Dó central: linha suplementar abaixo
    expect(staffStep(73)).toBe(5.5); // Dó#: entre Dó e Ré
  });

  it('nota longa ocupa mais espaço e nota curta ainda cabe', () => {
    const p = placeNotes([bar('4 4:2 4:0.5 4:0.5'), bar('5:4')]);
    expect(p[1].w).toBe(2 * BEAT_W);
    expect(p[2].w).toBeGreaterThanOrEqual(34);
    expect(p.map((n) => n.barStart)).toEqual([false, false, false, false, true]);
    expect(p[4].at).toBe(4);
  });

  it('desliza sem saltos nem volta atrás, e cada nota chega na hora certa', () => {
    for (const s of TRAINING_SONGS) {
      const p = placeNotes(s.bars);
      for (const n of p) expect(xAt(p, n.at)).toBeCloseTo(n.x);
      let last = xAt(p, -4);
      for (let b = -4; b < p[p.length - 1].at + 1; b += 0.05) {
        const x = xAt(p, b);
        expect(x).toBeGreaterThanOrEqual(last);
        expect(x - last).toBeLessThan(BEAT_W * 0.1);
        last = x;
      }
    }
  });
});
