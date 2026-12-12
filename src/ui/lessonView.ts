// Aba "Lição de gaita": lições, teoria e canções na tela, com avanço automático.
import { HOLE_TO_MIDI, holeOf, noteName } from '../harmonica/harmonica';
import type { DetectedNote } from '../detection/analyze';
import { Coach, type HelpLog } from '../lessons/coach';
import { COURSE, HITS_TO_PASS, collapseRepeats, type CourseItem, type PracticeStep, type SongNote } from '../lessons/course';
import { diagnose, hintText, HintFilter } from '../lessons/feedback';
import { LESSON_HOLD_MS, lessonTarget, matchLessonRecording } from '../lessons/lessons';
import { recordLesson, saveProgress, type Progress } from '../storage';
import { playTone } from '../audio/tone';
import { SongPlayer } from '../audio/songPlayer';
import { $, escapeHtml } from './dom';
import { highlightHarp } from './harp';

const NEXT_SECONDS = 6;
const THEORY_SECONDS = 3;
const INTRO: Record<CourseItem['kind'], string> = {
  lesson: 'Toque o furo destacado e segure até ele ficar verde.',
  theory: 'Toque o exemplo para continuar.',
  song: 'Aprenda sem pressa: toque o furo destacado. A canção espera por você.',
};
const secs = (s: number): string => s.toFixed(1).replace('.', ',') + ' s';

export interface LessonView {
  /** Quadro ao vivo do microfone. */
  tick(b: Float32Array, sr: number, f: number, midi: number, cents: number, dt: number, dip: boolean): void;
  /** Detecção pausada (nota de referência ou canção tocando). */
  muted(): void;
  micOff(): void;
  setActive(on: boolean): void;
  target(): number | null;
  checkRecording(notes: DetectedNote[]): void;
  /** Canção ou exemplo em andamento. */
  readonly busy: boolean;
  /** A melodia está saindo pelo alto-falante. */
  readonly hearing: boolean;
}

export function createLessonView(progress: Progress, getTol: () => number, muteUntil: (t: number) => void): LessonView {
  const hints = new HintFilter();
  const player = new SongPlayer();
  const helpByItem = new Map<string, HelpLog>();
  let active = false;
  let idx = Math.max(0, COURSE.findIndex((c) => c.id === progress.last));
  let item: CourseItem = COURSE[idx];
  let coach = new Coach(item.seq, undefined, item.kind === 'lesson');
  let countdown = 0;
  let playingNote = -1;
  let melodyOn = false;
  /** Passo atual da prática guiada e se ele já foi tocado. */
  let stepIdx = 0;
  let stepDone = false;
  /** Mensagem que fica até o aluno parar e voltar a tocar. */
  let sticky = false;
  let quiet = false;

  function say(text: string, hold = false): void {
    $('lstat').textContent = text;
    sticky = hold;
    quiet = false;
    hints.reset();
  }

  const practice = (): PracticeStep[] | undefined => (item.kind === 'theory' ? item.theory.practice : undefined);
  const intro = (): string => {
    const steps = practice();
    if (!steps) return INTRO[item.kind];
    return stepDone ? 'Muito bem! Repita o passo ou siga adiante.' : steps[stepIdx].text;
  };

  // ----- navegação -----
  const next = (): CourseItem | undefined => COURSE[idx + 1];

  function open(i: number): void {
    stopCountdown();
    player.stop();
    idx = i;
    item = COURSE[i];
    stepIdx = 0;
    stepDone = false;
    // lição já concluída: refazer exige novos acertos
    if (item.kind === 'lesson' && hits() >= HITS_TO_PASS) progress.hits[item.id] = 0;
    progress.last = item.id;
    saveProgress(progress);
    let help = helpByItem.get(item.id);
    if (!help) helpByItem.set(item.id, (help = new Map()));
    // canção e teoria: só conferem as notas, sem recomeço automático
    coach = new Coach(item.seq, help, item.kind === 'lesson');
    $('r-lic').textContent = '';
    say(intro());
    render();
  }

  function restart(): void {
    stopCountdown();
    player.stop();
    coach.restart();
    $('r-lic').textContent = '';
    say(intro());
    render();
  }

  const hits = (): number => progress.hits[item.id] || 0;

  function stopCountdown(): void {
    clearInterval(countdown);
    countdown = 0;
    $('lrepeat').classList.add('hide');
  }

  function countTo(text: (n: number) => string, seconds: number, then: () => void): void {
    let n = seconds;
    say(text(n), true);
    countdown = window.setInterval(() => {
      n--;
      if (n > 0) return say(text(n), true);
      stopCountdown();
      then();
    }, 1000);
  }

  function finishItem(text: string, seconds = NEXT_SECONDS): void {
    const n = next();
    if (item.kind !== 'theory') $('lrepeat').classList.remove('hide');
    if (!n) return say(text + ' Você completou todo o caminho. Parabéns!', true);
    progress.last = n.id; // se fechar agora, o app abre no próximo
    saveProgress(progress);
    countTo((s) => `${text} Próxima em ${s}…`, seconds, () => open(idx + 1));
  }

  function onDone(seconds: number): void {
    if (item.kind === 'theory') return finishItem('Isso mesmo!', THEORY_SECONDS);
    if (item.kind === 'song') {
      progress.hits[item.id] = 1; // libera o destaque de "No tempo"
      render();
      return finishItem('Muito bem! Você tocou a canção inteira.');
    }
    const old = recordLesson(progress, item.id, seconds);
    progress.hits[item.id] = hits() + 1;
    saveProgress(progress);
    const record = old && seconds < old ? ' Novo recorde!' : '';
    const result = `${secs(seconds)}.${record}`;
    if (hits() >= HITS_TO_PASS) return finishItem(`Lição concluída! ${result}`);
    countTo((s) => `Pronto! ${result} Acerto ${hits()} de ${HITS_TO_PASS}. Recomeça em ${s}…`, NEXT_SECONDS, restart);
  }

  // ----- tela -----
  /** Notas com duração: largura proporcional às batidas; nas canções, também nota e sílaba. */
  // meia batida ficaria estreita demais para a sílaba: compensa na nota pontuada
  const chipBeats = (b: number): number => (b === 0.5 ? 0.7 : b === 1.5 ? 1.3 : b);
  function noteChip(n: SongNote, cls: string): string {
    const name = n.hole ? noteName(HOLE_TO_MIDI[n.hole]) : '';
    const word = n.syllable ? `<i>${escapeHtml(n.syllable)}</i>` : '';
    return `<span class="chip note ${cls}" style="--b:${chipBeats(n.beats)}"><b>${n.hole || '·'}</b>${name ? `<small>${name}</small>` : ''}${word}</span>`;
  }

  function chips(seq: string[], marks?: boolean[], notes?: SongNote[]): string[] {
    const s = coach.state;
    return seq.map((h, k) => {
      const c = player.playing
        ? k === playingNote ? 'cur' : ''
        : marks ? (marks[k] ? 'ok' : 'miss') : k < s.step ? 'ok' : k === s.step && !s.done ? 'cur' : '';
      return notes ? noteChip(notes[k], c) : `<span class="chip ${c}">${h}</span>`;
    });
  }

  function render(marks?: boolean[]): void {
    const seq = coach.state.seq;
    const isLesson = item.kind === 'lesson';
    const isSong = item.kind === 'song';
    $<HTMLSelectElement>('lsel').value = String(idx);
    $('l-title').textContent = item.label.replace(/^\d · /, '');

    // lição: sequência no painel; teoria e canção: no topo
    $('ltop').classList.toggle('hide', !active || isLesson);
    $('lessonbox').classList.toggle('hide', !isLesson);
    $('songctl').classList.toggle('hide', !isSong);
    $('tp-text').classList.toggle('hide', isSong);
    if (isLesson) $('lseq').innerHTML = chips(seq, marks).join('');
    else {
      $('tp-title').textContent = item.kind === 'song' ? item.song.title : item.kind === 'theory' ? item.theory.title : '';
      $('tp-text').textContent = item.kind === 'theory' ? item.theory.text : '';
      const steps = practice();
      const bars = item.kind === 'song' ? item.song.bars : steps?.[stepIdx].bars;
      const notes = bars?.flat();
      const all = notes ? chips(notes.map((n) => n.hole), marks, notes) : chips(seq, marks);
      let k = 0;
      $('tp-seq').innerHTML =
        bars
          ? bars.map((b) => `<span class="tabbar">${b.map(() => all[k++]).join('')}</span>`).join('')
          : all.join('');
      const playing = player.playing;
      const songDone = isSong && hits() > 0;
      $('tp-listen').textContent =
        playing && (melodyOn || !isSong) ? 'Parar' : isSong ? '1 · Ouvir' : !steps ? 'Ouvir o exemplo' : stepDone ? 'Repetir passo' : 'Começar';
      $('tp-learn').classList.toggle('hide', !isSong);
      $('tp-learn').setAttribute('aria-pressed', String(isSong && !playing));
      $('tempo').classList.toggle('hide', !isSong);
      $('tempo').classList.toggle('main', songDone);
      $('tp-step').classList.toggle('hide', !stepDone || playing);
      $('tp-step').textContent = steps && stepIdx === steps.length - 1 ? 'Concluir' : 'Próximo passo';
      $('tp-bar').parentElement!.classList.toggle('hide', !!steps);
      $('tp-skip').textContent = isSong ? 'Pular canção' : 'Pular';
      $('tp-skip').classList.toggle('hide', !next());
      $('tempo').textContent = playing && !melodyOn ? 'Parar' : '3 · No tempo';
    }
    $('lback').classList.toggle('hide', coach.phase === 'lesson');
    const best = progress.best[item.id];
    $('lbest').textContent = isLesson
      ? `Acertos: ${hits()} de ${HITS_TO_PASS}.` + (best ? ` Seu melhor tempo nesta lição: ${secs(best)}.` : '')
      : '';
    if (active) highlightHarp(null, target());
  }

  function target(): number | null {
    return coach.state.seq.length ? lessonTarget(coach.state) : null;
  }

  // ----- controles -----
  $('lsel').innerHTML = COURSE.map((c, i) => {
    const label = c.kind === 'lesson' ? 'Lição ' + c.label : c.label;
    return `<option value="${i}">${escapeHtml(label)}</option>`;
  }).join('');
  $('lsel').onchange = (e) => open(Number((e.target as HTMLSelectElement).value));
  $('lreset').onclick = restart;
  $('lback').onclick = restart;
  $('lrepeat').onclick = () => {
    if (item.kind === 'lesson') progress.hits[item.id] = 0;
    progress.last = item.id;
    saveProgress(progress);
    restart();
  };
  $('tp-skip').onclick = () => next() && open(idx + 1);
  $('lref').onclick = () => {
    const t = target();
    if (t === null) return;
    muteUntil(playTone(t));
    coach.resetSilence();
  };
  $('tp-listen').onclick = () => {
    if (player.playing && (melodyOn || item.kind !== 'song')) return player.stop();
    if (item.kind === 'song') return playSong(true);
    const steps = practice();
    if (steps) {
      const s = steps[stepIdx];
      const at = stepIdx;
      stepDone = false;
      // o som da batida sai sempre aqui: nesta prática o microfone não confere nada
      return run(s.bars, 60, { melody: false, click: true, countIn: s.countIn }, s.cue, (ended) => {
        if (ended && at === stepIdx) stepDone = true;
      });
    }
    // exemplo da teoria: uma nota por batida
    const holes = item.seq.map((hole) => ({ hole, beats: 1 }));
    run([holes], 60, { melody: true, click: false, countIn: false }, 'Ouça o exemplo…');
  };
  $('tp-learn').onclick = restart;
  $('tp-step').onclick = () => {
    const steps = practice();
    if (!steps) return;
    if (stepIdx === steps.length - 1) return finishItem('Agora você já sabe seguir o pulso!', THEORY_SECONDS);
    stepIdx++;
    stepDone = false;
    say(intro());
    render();
  };
  $('tempo').onclick = () => (player.playing && !melodyOn ? player.stop() : playSong(false));

  function playSong(melody: boolean): void {
    if (item.kind !== 'song') return;
    const bpm = Number($<HTMLSelectElement>('bpm').value);
    const click = !melody && $<HTMLInputElement>('click').checked;
    run(item.song.bars, bpm, { melody, click, countIn: !melody }, melody ? 'Ouça a canção e acompanhe a letra…' : 'Toque! Siga o círculo.');
  }

  function run(
    bars: SongNote[][], bpm: number, opt: { melody: boolean; click: boolean; countIn: boolean }, cue: string,
    onEnd?: (ended: boolean) => void,
  ): void {
    player.stop();
    stopCountdown();
    coach.restart();
    melodyOn = opt.melody;
    playingNote = -1;
    const notes = bars.flat();
    let waiting: number | null = null;
    if (!opt.countIn) say(cue, true);
    $('pulse').classList.remove('hide');
    player.play({ bars }, bpm, opt, (p) => {
      $('pulse').classList.toggle('wait', p.counting);
      if (p.counting && waiting !== p.beat) say(`Espere… ${(waiting = p.beat)}`, true);
      if (!p.counting && waiting) {
        waiting = null;
        say(cue, true);
      }
      $('pulse').textContent = String(p.beat);
      $('pulse').dataset.beat = String(p.beat);
      const n = p.counting ? -1 : p.note;
      if (n === playingNote) return;
      playingNote = n;
      render();
      const hole = notes[Math.max(0, n)].hole;
      if (active) highlightHarp(null, hole ? HOLE_TO_MIDI[hole] : null);
    }, (ended) => {
      onEnd?.(ended);
      $('pulse').classList.add('hide');
      playingNote = -1;
      muteUntil(performance.now() + 400);
      say(intro());
      render();
    });
    render();
  }

  // ----- quadro ao vivo -----
  open(idx);

  return {
    get busy() {
      return player.playing;
    },
    get hearing() {
      return player.playing && melodyOn;
    },
    target,
    muted() {
      hints.reset();
      coach.resetSilence();
    },
    micOff() {
      if (countdown || player.playing || coach.state.done) return;
      if (coach.state.step || coach.phase !== 'lesson') restart();
    },
    setActive(on) {
      active = on;
      if (!on) player.stop();
      $('lstat').classList.toggle('hide', !on);
      $('lact').classList.toggle('hide', !on);
      render();
    },
    tick(b, sr, f, midi, cents, dt, dip) {
      if (coach.state.done || countdown || !coach.state.seq.length) return;
      const hole = coach.state.seq[coach.state.step];
      const d = diagnose(b, sr, hole, f, getTol());
      const sounding = f > 0 || !!d;
      if (!sounding) quiet = true;
      else if (quiet) sticky = false; // parou para ler e voltou a tocar
      const ev = sounding
        ? coach.sound({ midi, cents, diagnosis: d, dt, tol: getTol(), now: performance.now(), dip })
        : coach.silence(dt, sticky);
      $('lbar').style.width = Math.min(100, (coach.state.hold / LESSON_HOLD_MS) * 100) + '%';
      $('tp-bar').style.width = $('lbar').style.width;
      if (ev?.type === 'done') {
        render();
        return onDone(ev.seconds);
      }
      if (ev?.type === 'step') {
        say(coach.state.needRelease ? `Boa! De novo o ${hole}: solte o ar e toque outra vez.` : ev.message);
        return render();
      }
      if (ev?.type === 'notice') {
        say(ev.message, true);
        return render();
      }
      const hint = hints.push(sticky ? null : hintText(hole, d), dt);
      if (hint) $('lstat').textContent = hint;
    },
    checkRecording(notes) {
      const full = item.seq;
      if (!full.length) return;
      const c = collapseRepeats(full);
      const found = matchLessonRecording(c.seq, notes);
      const marks = c.index.map((i) => found[i]);
      const ok = marks.filter(Boolean).length;
      stopCountdown();
      coach.restart();
      say(intro());
      render(marks);
      $('r-lic').innerHTML =
        `<b>Acertou ${ok} de ${full.length}.</b> ` +
        (ok === full.length ? 'Sequência completa, parabéns!' : 'Faltou: ' + full.filter((_, k) => !marks[k]).join(', ') + '.') +
        '<br>Você tocou: ' + notes.map((s) => holeOf(s.m)).join(' → ');
    },
  };
}
