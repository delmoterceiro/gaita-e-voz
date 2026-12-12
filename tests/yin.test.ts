import { describe, expect, it } from 'vitest';
import { yin } from '../src/detection/yin';
import { midiToFreq, toNote, MedianSmoother } from '../src/detection/pitch';
import { BLOW, DRAW } from '../src/harmonica/harmonica';
import { VOICE } from '../src/singing/singing';
import { HARMONICA, VOICE_U, centsOff, noteTone, tone, rng } from './synth';

const BLOCK = 2048; // mesmo tamanho do AnalyserNode ao vivo
const LIVE = { fmin: 70, fmax: 2200 };
const harmonicaNotes = [...new Set([...BLOW, ...DRAW])].sort((a, b) => a - b);
const voiceNotes = [...VOICE.grave, ...VOICE.aguda];

describe('YIN – senoides puras', () => {
  for (const sr of [44100, 48000]) {
    it.each(harmonicaNotes)(`nota MIDI %i a ${sr} Hz fica a menos de 3 cents`, (m) => {
      const f = yin(noteTone(m, { sr, seconds: BLOCK / sr }), sr, LIVE.fmin, LIVE.fmax);
      expect(Math.abs(centsOff(f, midiToFreq(m)))).toBeLessThan(3);
    });
  }
});

describe('YIN – timbre de gaita (harmônicos fortes)', () => {
  it.each(harmonicaNotes)('nota MIDI %i: nota certa, sem erro de oitava', (m) => {
    const f = yin(noteTone(m, { harmonics: HARMONICA, seconds: 0.05 }), 44100, LIVE.fmin, LIVE.fmax);
    expect(toNote(f).midi).toBe(m);
    expect(Math.abs(centsOff(f, midiToFreq(m)))).toBeLessThan(5);
  });

  it('com 2º harmônico mais forte que a fundamental ainda acha a fundamental', () => {
    const f = yin(noteTone(60, { harmonics: [0.6, 1, 0.5, 0.3], seconds: 0.05 }), 44100, 70, 2200);
    expect(toNote(f).midi).toBe(60);
  });
});

describe('YIN – voz', () => {
  it.each(voiceNotes)('nota MIDI %i em "u" com vibrato leve', (m) => {
    const f = yin(noteTone(m, { sr: 48000, harmonics: VOICE_U, vibratoCents: 15, seconds: 0.05 }), 48000, 70, 2200);
    expect(toNote(f).midi).toBe(m);
  });
});

describe('YIN – ruído e silêncio', () => {
  it('silêncio retorna 0', () => {
    expect(yin(new Float32Array(BLOCK), 44100, 70, 2200)).toBe(0);
  });

  it('som muito baixo (abaixo do limiar) retorna 0', () => {
    expect(yin(noteTone(69, { amp: 0.01, seconds: 0.05 }), 44100, 70, 2200)).toBe(0);
  });

  it('ruído branco puro não vira nota', () => {
    const r = rng(42);
    const b = Float32Array.from({ length: BLOCK }, () => (r() * 2 - 1) * 0.3);
    expect(yin(b, 44100, 70, 2200)).toBe(0);
  });

  it.each([64, 67, 72, 76])('nota MIDI %i com ruído de fundo (SNR ~ 14 dB)', (m) => {
    const f = yin(noteTone(m, { harmonics: HARMONICA, noise: 0.1, seconds: 0.05 }), 44100, 70, 2200);
    expect(toNote(f).midi).toBe(m);
  });
});

describe('Afinação em cents', () => {
  it.each([-40, -20, -10, 0, 10, 20, 40])('Lá 440 desafinado em %i cents é medido com erro < 3 cents', (c) => {
    const freq = 440 * 2 ** (c / 1200);
    const f = yin(tone(freq, { seconds: 0.05 }), 44100, 70, 2200);
    const r = toNote(f);
    expect(r.midi).toBe(69);
    expect(Math.abs(r.cents - c)).toBeLessThanOrEqual(3);
  });
});

describe('MedianSmoother', () => {
  it('só responde com pelo menos 3 leituras com som e usa a mediana', () => {
    const s = new MedianSmoother(5, 3);
    expect(s.push(440)).toBe(0);
    expect(s.push(0)).toBe(0);
    expect(s.push(450)).toBe(0);
    expect(s.push(880)).toBe(450); // mediana de 440, 450, 880: ignora o salto de oitava
  });

  it('volta a 0 quando o som para', () => {
    const s = new MedianSmoother(5, 3);
    [440, 440, 440, 440, 440].forEach((f) => s.push(f));
    [0, 0, 0].forEach((f) => s.push(f));
    expect(s.push(0)).toBe(0);
  });
});
