// Aba Teoria: capítulo, exemplos em som e exercício opcional.
import { HOLE_TO_MIDI } from '../harmonica/harmonica';
import { CHAPTERS, GROUPS, type Chapter } from '../theory/chapters';
import { NoteMeter, checkDuration, checkVolume, type PlayedNote } from '../theory/measure';
import { HintFilter, diagnose, hintText } from '../lessons/feedback';
import { lessonFrame, lessonSilence, lessonTarget, newSequence } from '../lessons/lessons';
import { ExamplePlayer } from '../audio/examplePlayer';
import { SongPlayer } from '../audio/songPlayer';
import { saveProgress, type Progress } from '../storage';
import { $, escapeHtml } from './dom';
import { noteChip } from './chips';
import { highlightHarp } from './harp';

export interface TheoryView {
  show(on: boolean): void;
  /** Abre um capítulo vindo de uma lição; `back` volta para ela. */
  openFrom(id: string, back: () => void): void;
  tick(b: Float32Array, sr: number, f: number, midi: number, cents: number, dt: number, dip: boolean, level: number): void;
  target(): number | null;
  /** Há som saindo do app: não escutar. */
  readonly busy: boolean;
}

export function createTheoryView(progress: Progress, getTol: () => number, muteUntil: (t: number) => void): TheoryView {
  const examples = new ExamplePlayer();
  const pulse = new SongPlayer();
  const hints = new HintFilter();
  let active = false;
  let i = Math.max(0, CHAPTERS.findIndex((c) => c.id === progress.theory));
  let ch: Chapter = CHAPTERS[i];
  let state = newSequence([]);
  let meter = new NoteMeter();
  let first: PlayedNote | null = null;
  let finished = false;
  let playingNote = -1;
  let back: (() => void) | null = null;

  const say = (t: string): void => {
    $('teo-msg').textContent = t;
  };

  function open(to: number): void {
    stopSound();
    i = to;
    ch = CHAPTERS[i];
    progress.theory = ch.id;
    saveProgress(progress);
    reset();
  }

  function reset(): void {
    const e = ch.exercise;
    state = newSequence(e.kind === 'seq' ? e.seq : e.kind === 'volume' || e.kind === 'duration' ? [e.hole] : []);
    meter = new NoteMeter();
    first = null;
    finished = false;
    hints.reset();
    say(e.task);
    render();
  }

  function stopSound(): void {
    examples.stop();
    pulse.stop();
  }

  function finish(text: string): void {
    finished = true;
    say(text);
    render();
  }

  const target = (): number | null => (!finished && state.seq.length ? lessonTarget(state) : null);

  function render(): void {
    const e = ch.exercise;
    $<HTMLSelectElement>('teo-sel').value = String(i);
    $('teo-text').textContent = ch.text;
    $('teo-ex').innerHTML = ch.examples.map((x, k) => `<button data-ex="${k}">▶ ${escapeHtml(x.label)}</button>`).join('');
    $('teo-kind').textContent =
      'Experimente na gaita (opcional)' + (e.kind === 'ear' ? ': compare de ouvido' : e.kind === 'pulse' ? ': siga o pulso' : '');
    let k = 0;
    $('teo-seq').innerHTML =
      e.kind === 'pulse'
        ? e.bars.map((b) => `<span class="tabbar">${b.map((n) => noteChip(n, k++ === playingNote ? 'cur' : '')).join('')}</span>`).join('')
        : state.seq.map((hole, s) => noteChip({ hole, beats: 1 }, finished || s < state.step ? 'ok' : s === state.step ? 'cur' : '')).join('');
    $('teo-go').classList.toggle('hide', e.kind === 'ear' || (e.kind !== 'pulse' && !finished));
    $('teo-go').textContent = e.kind === 'pulse' ? (pulse.playing ? 'Parar' : 'Começar') : 'Repetir';
    $('teo-prev').toggleAttribute('disabled', i === 0);
    $('teo-next').toggleAttribute('disabled', i === CHAPTERS.length - 1);
    $('teo-back').classList.toggle('hide', !back);
    if (active) highlightHarp(null, target());
  }

  let n = 0;
  $('teo-sel').innerHTML = GROUPS.map(
    (g) =>
      `<optgroup label="${escapeHtml(g.title)}">` +
      g.chapters.map((c) => `<option value="${n++}">${c.id} · ${escapeHtml(c.title)}</option>`).join('') +
      '</optgroup>',
  ).join('');
  $('teo-sel').onchange = (e) => open(Number((e.target as HTMLSelectElement).value));
  $('teo-prev').onclick = () => i > 0 && open(i - 1);
  $('teo-next').onclick = () => i < CHAPTERS.length - 1 && open(i + 1);
  $('teo-back').onclick = () => back?.();
  $('teo-ex').onclick = (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-ex]');
    if (!b) return;
    stopSound();
    examples.play(
      ch.examples[Number(b.dataset.ex)],
      (m) => active && highlightHarp(m, null),
      () => {
        muteUntil(performance.now() + 400);
        if (active) highlightHarp(null, target());
      },
    );
  };
  $('teo-go').onclick = () => {
    const e = ch.exercise;
    if (e.kind !== 'pulse') return reset();
    if (pulse.playing) return pulse.stop();
    examples.stop();
    const notes = e.bars.flat();
    pulse.play(
      { bars: e.bars },
      60,
      { melody: false, click: true, countIn: true },
      (p) => {
        say(p.counting ? `Espere… ${p.beat}` : `Toque! ${p.beat}`);
        const at = p.counting ? -1 : p.note;
        if (at === playingNote) return;
        playingNote = at;
        render();
        const hole = notes[Math.max(0, at)].hole;
        if (active) highlightHarp(null, hole ? HOLE_TO_MIDI[hole] : null);
      },
      (ended) => {
        playingNote = -1;
        say(ended ? 'Muito bem! Aqui o app só guia; repita até parecer natural.' : e.task);
        render();
      },
    );
    render();
  };
  reset();

  return {
    get busy() {
      return examples.playing || pulse.playing;
    },
    target,
    show(on) {
      active = on;
      $('teo').classList.toggle('hide', !on);
      if (on) return render();
      stopSound();
      back = null;
    },
    openFrom(id, b) {
      back = b;
      open(Math.max(0, CHAPTERS.findIndex((c) => c.id === id)));
    },
    tick(b, sr, f, midi, cents, dt, dip, level) {
      const e = ch.exercise;
      if (finished || !state.seq.length) return;
      const hole = state.seq[state.step];
      const d = diagnose(b, sr, hole, f, getTol());
      if (e.kind === 'seq') {
        if (!f && !d) return lessonSilence(state, dt);
        const ev = lessonFrame(state, midi, cents, dt, getTol(), performance.now(), dip);
        if (ev?.type === 'done') return finish(e.done);
        if (ev?.type === 'step') {
          hints.reset();
          say(`Boa! Agora o ${ev.next}.`);
          return render();
        }
      } else if (e.kind === 'volume' || e.kind === 'duration') {
        const note = meter.push(f > 0 && !d, level, dt);
        if (note && !first) {
          first = note;
          hints.reset();
          return say(e.kind === 'volume' ? 'Ouvi a primeira. Agora o mesmo furo, mais forte.' : 'Ouvi a curta. Agora segure o mesmo furo.');
        }
        if (note && first) {
          const v = e.kind === 'volume' ? checkVolume(first, note) : checkDuration(first, note);
          if (v.ok) return finish(v.text);
          first = null;
          hints.reset();
          return say(v.text + ' Vamos de novo, desde a primeira.');
        }
      }
      const hint = hints.push(hintText(hole, d), dt);
      if (hint) say(hint);
    },
  };
}
