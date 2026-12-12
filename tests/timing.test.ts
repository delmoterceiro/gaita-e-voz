import { describe, expect, it } from 'vitest';
import { HOLE_TO_MIDI } from '../src/harmonica/harmonica';
import { bar, type SongNote } from '../src/lessons/course';
import { DETECTION_LAG, TimingJudge, type Mark } from '../src/lessons/timing';
import { TRAINING_SONGS } from '../src/lessons/training';

type Sound = { hole: string; cents?: number } | null;

/** Toca `play(batida)` para o juiz, a 60 quadros por segundo e com o atraso da detecção. */
function run(notes: SongNote[], bpm: number, play: (b: number) => Sound, listen: (b: number) => boolean = () => true): Mark[] {
  const j = new TimingJudge(notes, bpm);
  const total = notes.reduce((a, n) => a + n.beats, 0);
  const lag = (DETECTION_LAG * bpm) / 60;
  for (let b = -4; b < total; b += bpm / 3600) {
    const s = play(b - lag);
    if (listen(b)) j.hear(b, s && HOLE_TO_MIDI[s.hole], s?.cents ?? 0, 30);
    j.settle(b);
  }
  j.settle(Infinity);
  return j.marks;
}
/** Toca a música certa, deslocada em batidas. */
const follow = (notes: SongNote[], shift = 0, gap = 0.1) => (b: number): Sound => {
  let at = shift;
  for (const n of notes) {
    if (b >= at && b < at + n.beats - gap) return n.hole ? { hole: n.hole } : null;
    at += n.beats;
  }
  return null;
};
const four = bar('4 -4 5 -5');

describe('No tempo', () => {
  it('aceita todas as músicas bem tocadas, em todas as velocidades e com pequeno atraso ou adianto', () => {
    for (const s of TRAINING_SONGS)
      for (const bpm of [45, 60, 75, 90])
        for (const shift of [-0.25, 0, 0.25])
          expect(run(s.bars.flat(), bpm, follow(s.bars.flat(), shift)).every(Boolean), `${s.id} ${bpm} ${shift}`).toBe(true);
  });

  it('silêncio com o microfone ligado é erro; desligado, não é conferido', () => {
    expect(run(four, 60, () => null)).toEqual([false, false, false, false]);
    expect(run(four, 60, follow(four), () => false)).toEqual([null, null, null, null]);
  });

  it('microfone ligado no meio: confere só dali em diante', () => {
    expect(run(four, 60, follow(four), (b) => b > 1.9)).toEqual([null, null, true, true]);
  });

  it('furo errado é erro só na nota errada', () => {
    const p = follow(four);
    expect(run(four, 60, (b) => (b >= 1 && b < 2 ? { hole: '4' } : p(b)))).toEqual([true, false, true, true]);
  });

  it('tolera esbarrão curto no vizinho e nota solta antes do fim', () => {
    expect(run(four, 60, (b) => (b >= 2 && b < 2.2 ? { hole: '4' } : follow(four)(b)))).toEqual([true, true, true, true]);
    expect(run(four, 60, follow(four, 0, 0.55))).toEqual([true, true, true, true]);
    expect(run(four, 60, follow(four, 0, 0.8))).toEqual([false, false, false, false]);
  });

  it('entrada muito atrasada é erro', () => {
    expect(run(four, 60, follow(four, 0.5))).toEqual([false, false, false, false]);
  });

  it('muito desafinado é erro', () => {
    expect(run(bar('4:4'), 60, () => ({ hole: '4', cents: 45 }))).toEqual([false]);
  });

  it('nota repetida: emendar vale, deixar de tocar a segunda não', () => {
    const two = bar('4 4 5:2');
    expect(run(two, 60, follow(two, 0, 0))).toEqual([true, true, true]);
    expect(run(two, 60, (b) => (b >= 1 && b < 2 ? null : follow(two)(b)))).toEqual([true, false, true]);
    const short = bar('4:1.5 4:0.5 5:2');
    expect(run(short, 60, (b) => (b >= 1.5 && b < 2 ? null : follow(short, 0, 0)(b)))).toEqual([true, false, true]);
  });

  it('pausa não conta na nota final', () => {
    const j = new TimingJudge([{ hole: '', beats: 1 }, ...bar('4')], 60);
    for (let b = 0; b < 2.2; b += 1 / 60) j.hear(b, HOLE_TO_MIDI['4'], 0, 30);
    expect(j.settle(Infinity)).toEqual([0, 1]);
    expect(j.score()).toEqual({ right: 1, total: 1 });
  });
});
