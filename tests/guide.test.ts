import { describe, expect, it } from 'vitest';
import { needsGuide } from '../src/storage';

const novo = () => ({ best: {}, hits: {}, at: {} });

describe('Primeiros passos', () => {
  it('só aparecem sozinhos para quem nunca usou o app', () => {
    expect(needsGuide({ ...novo(), best: { l1: 5 } })).toBe(false);
    expect(needsGuide({ ...novo(), last: 'l2' })).toBe(false);
    expect(needsGuide({ ...novo(), guide: true })).toBe(false);
    const p = { ...novo(), last: undefined as string | undefined };
    expect(needsGuide(p)).toBe(true);
    p.last = 'l1'; // recarregou no meio do tutorial: ele volta
    expect(needsGuide(p)).toBe(true);
  });
});
