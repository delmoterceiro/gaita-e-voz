import { describe, expect, it } from 'vitest';
import { LESSONS, LESSON_HOLD_MS, lessonFrame, newLessonState } from '../src/lessons/lessons';
import { SING_HOLD_MS, newSingState, singFrame } from '../src/singing/singing';
import { loadProgress, recordLesson, saveProgress } from '../src/storage';

function memoryStorage(): Storage {
  const m = new Map<string, string>();
  return {
    get length() { return m.size; },
    clear: () => m.clear(),
    getItem: (k) => m.get(k) ?? null,
    key: (i) => [...m.keys()][i] ?? null,
    removeItem: (k) => void m.delete(k),
    setItem: (k, v) => void m.set(k, v),
  };
}

describe('Lição ao vivo', () => {
  it('avança depois de segurar a nota certa e termina a lição', () => {
    const s = newLessonState(0); // 4 -4 4 -4
    const midis = [72, 74, 72, 74];
    let now = 1000;
    let last = null;
    for (const m of midis) {
      for (let t = 0; t < LESSON_HOLD_MS; t += 16) {
        now += 16;
        last = lessonFrame(s, m, 0, 16, 30, now);
      }
    }
    expect(s.done).toBe(true);
    expect(last?.type).toBe('done');
  });

  it('não avança com a nota errada ou desafinada demais', () => {
    const s = newLessonState(0);
    for (let i = 0; i < 100; i++) lessonFrame(s, 74, 0, 16, 30, i * 16);
    for (let i = 0; i < 100; i++) lessonFrame(s, 72, 45, 16, 30, i * 16);
    expect(s.step).toBe(0);
  });

  it('todas as lições usam furos que existem', () => {
    for (const l of LESSONS) for (const h of l.seq) expect(/^-?(10|[1-9])$/.test(h)).toBe(true);
  });
});

describe('Canto ao vivo', () => {
  it('aceita outra oitava e avança após 1,5 s', () => {
    const s = newSingState('grave');
    let r = null;
    for (let t = 0; t < SING_HOLD_MS; t += 16) r = singFrame(s, 60, 5, 16, 30); // Dó uma oitava acima
    expect(r?.advanced).toBe(true);
    expect(s.i).toBe(1);
  });

  it('indica se deve subir ou descer', () => {
    expect(singFrame(newSingState('grave'), 47, 0, 16, 30)?.direction).toBe('up');
    expect(singFrame(newSingState('grave'), 49, 0, 16, 30)?.direction).toBe('down');
  });
});

describe('Progresso salvo', () => {
  it('guarda o melhor tempo e conta sessões', () => {
    const st = memoryStorage();
    const p = loadProgress(st);
    expect(recordLesson(p, 'l1', 12)).toBeUndefined();
    expect(recordLesson(p, 'l1', 9)).toBe(12);
    recordLesson(p, 'l1', 20);
    saveProgress(p, st);
    const again = loadProgress(st);
    expect(again.best.l1).toBe(9);
    expect(again.sessions).toBe(3);
  });

  it('aguenta dados corrompidos', () => {
    const st = memoryStorage();
    st.setItem('gaitavoz-v1', '{quebrado');
    expect(loadProgress(st)).toEqual({ best: {}, hits: {}, at: {} });
  });
});
