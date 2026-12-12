import { describe, expect, it } from 'vitest';
import { yin } from '../src/detection/yin';
import { HOLE_TO_MIDI } from '../src/harmonica/harmonica';
import { HINT_DELAY_MS, HintFilter, jointHoles, lessonHint, neighborHoles } from '../src/lessons/feedback';
import { LESSONS } from '../src/lessons/lessons';
import { HARMONICA, noteTone } from './synth';

const N = 2048;
const play = (sr: number, ...parts: [midi: number, gain: number][]): Float32Array => {
  const out = new Float32Array(N);
  parts.forEach(([m, g], k) =>
    noteTone(m, { sr, seconds: N / sr, harmonics: HARMONICA, phase: k, noise: 0.005, seed: k + 1 }).forEach((x, i) => (out[i] += g * x)),
  );
  return out;
};
const pitch = (b: Float32Array, sr: number): number => yin(b, sr, 70, 2200);
const hint = (b: Float32Array, sr: number, hole: string, tol = 30) => lessonHint(b, sr, hole, pitch(b, sr), tol);
const holes = [...new Set(LESSONS.flatMap((l) => l.seq))];

describe.each([44100, 48000])('Por que a nota não foi aceita (%i Hz)', (sr) => {
  it.each(holes)('furo %s sozinho e afinado: sem aviso', (h) => {
    const b = play(sr, [HOLE_TO_MIDI[h], 1]);
    expect(jointHoles(b, sr, h, pitch(b, sr))).toEqual([]);
    expect(hint(b, sr, h)).toBeNull();
  });

  const pairs = holes.flatMap((h) => neighborHoles(h).flatMap((n) => [0.5, 1, 1.6].map((g) => [h, n, g] as const)));
  it.each(pairs)('furo %s com o %s junto (volume %f): avisa dois furos', (h, n, g) => {
    const b = play(sr, [HOLE_TO_MIDI[h], 1], [HOLE_TO_MIDI[n], g]);
    expect(jointHoles(b, sr, h, pitch(b, sr))).toEqual([n]);
  });

  it('furo vizinho sozinho é nota errada, não dois furos', () => {
    expect(hint(play(sr, [76, 1]), sr, '6')).toBe('Saiu Mi (furo 5). O alvo é o 6 (Sol).');
  });

  it('um som grave único (voz em Dó3) não é confundido com dois furos', () => {
    expect(hint(play(sr, [48, 1]), sr, '6')).toBe('Saiu Dó. O alvo é o 6 (Sol).');
  });

  it('nota certa fora da margem informa os cents', () => {
    const b = play(sr, [79 - 0.38, 1]);
    expect(hint(b, sr, '6')).toMatch(/^Nota certa, mas 3[789] cents abaixo/);
    expect(hint(b, sr, '6', 50)).toBeNull();
  });
});

describe('Mensagens', () => {
  it('nomeia os furos em ordem', () => {
    expect(hint(play(48000, [79, 1], [76, 1]), 48000, '6')).toBe(
      'Parece que você pegou dois furos: 5 e 6. Faça um bico menor e mire só o 6.',
    );
    expect(hint(play(48000, [79, 1], [76, 1], [84, 1]), 48000, '6')).toContain('três furos: 5, 6 e 7');
  });

  it('silêncio não gera aviso', () => {
    expect(lessonHint(new Float32Array(N), 48000, '6', 0, 30)).toBeNull();
  });

  it('só aparece se o motivo persistir', () => {
    const f = new HintFilter();
    let shown: string | null = null;
    for (let t = 0; t < HINT_DELAY_MS - 50; t += 16) shown ??= f.push('mas 35 cents abaixo', 16);
    expect(shown).toBeNull();
    f.push(null, 16);
    for (let t = 0; t <= HINT_DELAY_MS + 16; t += 16) shown ??= f.push(`mas ${35 + (t % 3)} cents abaixo`, 16);
    expect(shown).toContain('cents abaixo');
  });
});
