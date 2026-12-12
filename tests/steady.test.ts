import { describe, expect, it } from 'vitest';
import { STEADY_MS, SteadyNote } from '../src/detection/pitch';

const DT = 16;
const feed = (s: SteadyNote, midi: number | null, ms: number): number | null => {
  let r: number | null = null;
  for (let t = 0; t <= ms; t += DT) r = s.push(midi, DT);
  return r;
};

describe('Furo aceso na gaita', () => {
  it('ignora barulho rápido e acende nota sustentada', () => {
    const s = new SteadyNote();
    expect(feed(s, 86, STEADY_MS / 2)).toBeNull();
    expect(feed(s, null, DT)).toBeNull();
    expect(feed(s, 72, STEADY_MS + 2 * DT)).toBe(72);
  });
  it('apaga assim que o som para', () => {
    const s = new SteadyNote();
    feed(s, 72, 500);
    expect(s.push(null, DT)).toBeNull();
    expect(s.push(72, DT)).toBeNull();
  });
  it('troca de nota sem piscar', () => {
    const s = new SteadyNote();
    feed(s, 72, 500);
    expect(feed(s, 74, STEADY_MS / 2)).toBe(72);
    expect(feed(s, 74, STEADY_MS)).toBe(74);
  });
});
