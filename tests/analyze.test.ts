import { describe, expect, it } from 'vitest';
import { analyzeFrames, framesToNotes } from '../src/detection/analyze';
import { HOLE_TO_MIDI, holeOf, fullName } from '../src/harmonica/harmonica';
import { LESSONS, matchLessonRecording } from '../src/lessons/lessons';
import { VOICE, matchSingingRecording } from '../src/singing/singing';
import { HARMONICA, VOICE_U, concat, noteTone, silence } from './synth';

const SR = 44100;

/** "Grava" uma sequência de furos com pausas curtas entre as notas. */
function playHoles(holes: string[], noteSec = 0.5): Float32Array {
  return concat(
    holes.flatMap((h, i) => [noteTone(HOLE_TO_MIDI[h], { sr: SR, seconds: noteSec, harmonics: HARMONICA, seed: i + 1 }), silence(0.15, SR)]),
  );
}

describe('Gaita em Dó', () => {
  it('mapeia furos e bends', () => {
    expect(holeOf(60)).toBe('1');
    expect(holeOf(62)).toBe('-1');
    expect(holeOf(67)).toBe('-2 ou 3');
    expect(holeOf(72)).toBe('4');
    expect(holeOf(74)).toBe('-4');
    expect(holeOf(73)).toBe("-4' bend");
    expect(holeOf(100)).toBe('—');
    expect(fullName(60)).toBe('Dó (C4)');
    expect(fullName(69)).toBe('Lá (A4)');
  });
});

describe('Análise de gravação – lições', () => {
  it.each(LESSONS.map((l) => [l.t, l] as const))('%s tocada certa: acerta todas', async (_, les) => {
    const audio = playHoles(les.seq);
    const notes = framesToNotes(await analyzeFrames(audio, SR, 180));
    expect(matchLessonRecording(les.seq, notes).every(Boolean)).toBe(true);
  });

  it('detecta a sequência de notas na ordem tocada', async () => {
    const notes = framesToNotes(await analyzeFrames(playHoles(['4', '-4', '5', '-5', '6']), SR, 180));
    expect(notes.map((n) => holeOf(n.m))).toEqual(['4', '-4', '5', '-5', '6']);
  });

  it('aponta a nota que faltou no fim', async () => {
    const les = LESSONS[1]; // 4 -4 5 -5 6
    const notes = framesToNotes(await analyzeFrames(playHoles(['4', '-4', '5', '-5']), SR, 180));
    expect(matchLessonRecording(les.seq, notes)).toEqual([true, true, true, true, false]);
  });

  it('ignora toques muito curtos (< 120 ms)', async () => {
    const audio = concat([
      noteTone(72, { sr: SR, seconds: 0.5, harmonics: HARMONICA }),
      silence(0.15, SR),
      noteTone(76, { sr: SR, seconds: 0.06, harmonics: HARMONICA }),
      silence(0.15, SR),
      noteTone(74, { sr: SR, seconds: 0.5, harmonics: HARMONICA }),
      silence(0.15, SR),
    ]);
    const notes = framesToNotes(await analyzeFrames(audio, SR, 180));
    expect(notes.map((n) => n.m)).toEqual([72, 74]);
  });
});

describe('Análise de gravação – canto', () => {
  it.each(['grave', 'aguda'] as const)('voz %s sustentando cada nota 1 s: todas afinadas', async (v) => {
    const seq = VOICE[v];
    const audio = concat(seq.flatMap((m) => [noteTone(m, { sr: SR, seconds: 1, harmonics: VOICE_U, vibratoCents: 10 }), silence(0.2, SR)]));
    const notes = framesToNotes(await analyzeFrames(audio, SR, 70));
    expect(matchSingingRecording(seq, notes, 30).every(Boolean)).toBe(true);
  });

  it('aceita a nota uma oitava acima', async () => {
    const audio = concat([noteTone(48 + 12, { sr: SR, seconds: 1, harmonics: VOICE_U }), silence(0.2, SR)]);
    const notes = framesToNotes(await analyzeFrames(audio, SR, 70));
    expect(matchSingingRecording([48], notes, 30)).toEqual([true]);
  });

  it('recusa nota sustentada por pouco tempo (< 0,5 s)', async () => {
    const audio = concat([noteTone(48, { sr: SR, seconds: 0.3, harmonics: VOICE_U }), silence(0.2, SR)]);
    const notes = framesToNotes(await analyzeFrames(audio, SR, 70));
    expect(matchSingingRecording([48], notes, 30)).toEqual([false]);
  });

  it('recusa nota desafinada além da margem', async () => {
    const audio = concat([noteTone(48.4, { sr: SR, seconds: 1, harmonics: VOICE_U }), silence(0.2, SR)]);
    const notes = framesToNotes(await analyzeFrames(audio, SR, 70));
    expect(matchSingingRecording([48], notes, 30)).toEqual([false]);
    expect(matchSingingRecording([48], notes, 50)).toEqual([true]);
  });
});
