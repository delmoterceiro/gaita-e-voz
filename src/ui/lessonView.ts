// Abas "Lições" e "Músicas": sequências na tela, com conferência e avanço automático.
import { HOLE_TO_MIDI, holeOf, noteName } from '../harmonica/harmonica';
import type { DetectedNote } from '../detection/analyze';
import { Coach, type HelpLog } from '../lessons/coach';
import { COURSE, HITS_TO_PASS, collapseRepeats, type CourseItem, type PracticeStep, type SongNote } from '../lessons/course';
import { TRAINING_SONGS, buildTraining, stageOf } from '../lessons/training';
import { diagnose, hintText, HintFilter } from '../lessons/feedback';
import { LESSON_HOLD_MS, lessonTarget, matchLessonRecording } from '../lessons/lessons';
import { recordLesson, saveProgress, type Progress } from '../storage';
import { playTone } from '../audio/tone';
import { SongPlayer } from '../audio/songPlayer';
import { $, escapeHtml } from './dom';
import { highlightHarp } from './harp';

const NEXT_SECONDS = 6;
const THEORY_SECONDS = 3;
/** Trechos curtos de música: pausa menor entre as repetições. */
const DRILL_SECONDS = 3;
/** Compassos visíveis por vez numa música longa. */
const WINDOW_BARS = 4;
const INTRO: Record<CourseItem['kind'], string> = {
  lesson: 'Toque o furo destacado e segure até ele ficar verde.',
  theory: 'Toque o exemplo para continuar.',
  drill: 'Toque a sequência destacada.',
  song: 'Aprenda sem pressa: toque o furo destacado. A canção espera por você.',
};
const secs = (s: number): string => s.toFixed(1).replace('.', ',') + ' s';

export interface LessonView {
  /** Quadro ao vivo do microfone. */
  tick(b: Float32Array, sr: number, f: number, midi: number, cents: number, dt: number, dip: boolean): void;
  /** Detecção pausada (nota de referência ou canção tocando). */
  muted(): void;
  micOff(): void;
  /** Mostra as lições, o treino de músicas ou nada. */
  show(tab: 'lic' | 'mus' | null): void;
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
  /** 'lic' ou o id da música em treino. */
  let track = 'lic';
  let course: CourseItem[] = COURSE;
  let idx = 0;
  let item: CourseItem = course[0];
  let coach = new Coach(item.seq);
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
    if (!steps) return item.kind === 'drill' ? item.tip : INTRO[item.kind];
    return stepDone ? 'Muito bem! Repita o passo ou siga adiante.' : steps[stepIdx].text;
  };

  // ----- navegação -----
  const next = (): CourseItem | undefined => course[idx + 1];
  /** Lições e trechos de música contam 3 acertos e têm ajuda automática. */
  const counted = (): boolean => item.kind === 'lesson' || item.kind === 'drill';

  function remember(id: string): void {
    if (track === 'lic') progress.last = id;
    else {
      progress.song = track;
      progress.at[track] = id;
    }
    saveProgress(progress);
  }

  function openTrack(t: string): void {
    track = t;
    const song = TRAINING_SONGS.find((s) => s.id === t);
    course = song ? buildTraining(song) : COURSE;
    $('lsel').innerHTML = course
      .map((c, i) => `<option value="${i}">${escapeHtml(c.kind === 'lesson' ? 'Lição ' + c.label : c.label)}</option>`)
      .join('');
    if (song) $<HTMLSelectElement>('msong').value = t;
    const at = song ? progress.at[t] : progress.last;
    open(Math.max(0, course.findIndex((c) => c.id === at)));
  }

  function open(i: number): void {
    stopCountdown();
    player.stop();
    idx = i;
    item = course[i];
    stepIdx = 0;
    stepDone = false;
    // lição já concluída: refazer exige novos acertos
    if (counted() && hits() >= HITS_TO_PASS) progress.hits[item.id] = 0;
    remember(item.id);
    let help = helpByItem.get(item.id);
    if (!help) helpByItem.set(item.id, (help = new Map()));
    // canção e teoria: só conferem as notas, sem recomeço automático
    // trecho de música: a primeira dificuldade já leva ao treino da passagem
    coach = new Coach(item.seq, help, counted(), item.kind === 'drill' ? 0 : undefined);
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
    if (!n) return say(text + (track === 'lic' ? ' Você completou todo o caminho. Parabéns!' : ' Agora experimente o botão 3, no tempo.'), true);
    remember(n.id); // se fechar agora, o app abre no próximo
    countTo((s) => `${text} Próxima em ${s}…`, seconds, () => open(idx + 1));
  }

  function onDone(seconds: number): void {
    if (item.kind === 'theory') return finishItem('Isso mesmo!', THEORY_SECONDS);
    if (item.kind === 'song') {
      progress.hits[item.id] = 1; // libera o destaque de "No tempo"
      saveProgress(progress);
      render();
      return finishItem('Muito bem! Você tocou a canção inteira.');
    }
    if (item.kind === 'drill') {
      progress.hits[item.id] = hits() + 1;
      saveProgress(progress);
      render();
      if (hits() >= HITS_TO_PASS) return finishItem('Trecho dominado!');
      return countTo((s) => `Boa! Acerto ${hits()} de ${HITS_TO_PASS}. De novo em ${s}…`, DRILL_SECONDS, restart);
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
    const music = track !== 'lic';
    $('msongbox').classList.toggle('hide', !music);
    $('lselname').textContent = music ? 'Etapa' : 'Lição';
    $('tp-title').classList.toggle('hide', music && isSong);
    $<HTMLSelectElement>('lsel').value = String(idx);
    $('l-title').textContent = item.label.replace(/^\d · /, '');

    // lição: sequência no painel; teoria e canção: no topo
    $('ltop').classList.toggle('hide', !active || isLesson);
    $('lessonbox').classList.toggle('hide', !isLesson);
    $('songctl').classList.toggle('hide', !isSong);
    $('tp-text').classList.toggle('hide', item.kind !== 'theory');
    if (isLesson) $('lseq').innerHTML = chips(seq, marks).join('');
    else {
      $('tp-title').textContent = item.kind === 'song' ? item.song.title : item.kind === 'theory' ? item.theory.title : item.kind === 'drill' ? `${item.label} (${hits()} de ${HITS_TO_PASS})` : '';
      $('tp-text').textContent = item.kind === 'theory' ? item.theory.text : '';
      const steps = practice();
      // no treino de passagem, a tela mostra só a passagem
      const bars =
        item.kind === 'song' ? item.song.bars
          : item.kind === 'drill' ? (coach.phase === 'lesson' ? item.bars : undefined)
          : steps?.[stepIdx].bars;
      const notes = bars?.flat();
      const all = notes ? chips(notes.map((n) => n.hole), marks, notes) : chips(seq, marks);
      let k = 0;
      $('tp-seq').innerHTML =
        bars
          ? visibleBars(bars.map((b) => b.map(() => all[k++]).join('')), bars, !!marks)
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
      $('tp-skip').textContent = isSong ? 'Pular canção' : music ? 'Pular etapa' : 'Pular';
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

  /** Música longa: só o trecho da nota atual, para caber na tela. */
  function visibleBars(html: string[], bars: SongNote[][], all: boolean): string {
    const wrap = (b: string): string => `<span class="tabbar">${b}</span>`;
    if (all || bars.length <= WINDOW_BARS) return html.map(wrap).join('');
    const note = player.playing ? Math.max(0, playingNote) : Math.min(coach.state.step, bars.flat().length - 1);
    let end = 0;
    const at = bars.findIndex((b) => note < (end += b.length));
    const part = Math.floor(at / WINDOW_BARS);
    return (
      `<span class="part">Parte ${part + 1} de ${Math.ceil(bars.length / WINDOW_BARS)}</span>` +
      html.slice(part * WINDOW_BARS, (part + 1) * WINDOW_BARS).map(wrap).join('')
    );
  }

  function target(): number | null {
    return coach.state.seq.length ? lessonTarget(coach.state) : null;
  }

  // ----- controles -----
  $('msong').innerHTML = TRAINING_SONGS.map((s) => `<option value="${s.id}">${escapeHtml(s.title)}</option>`).join('');
  $('msong').onchange = (e) => openTrack((e.target as HTMLSelectElement).value);
  $('lsel').onchange = (e) => open(Number((e.target as HTMLSelectElement).value));
  $('lreset').onclick = restart;
  $('lback').onclick = restart;
  $('lrepeat').onclick = () => {
    if (counted()) progress.hits[item.id] = 0;
    remember(item.id);
    restart();
  };
  $('tp-skip').onclick = () => {
    // nas músicas, pula a etapa inteira (ex.: todas as passagens)
    const to = track === 'lic' ? idx + 1 : course.findIndex((c, i) => i > idx && stageOf(c) > stageOf(item));
    if (course[to]) open(to);
  };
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
    if (item.kind === 'drill') return run(item.bars, 60, { melody: true, click: false, countIn: false }, 'Ouça…');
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
  openTrack('lic');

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
    show(tab) {
      const on = tab !== null;
      active = on;
      if (!on) player.stop();
      const t = tab === 'mus' ? (track !== 'lic' ? track : progress.song ?? TRAINING_SONGS[0].id) : 'lic';
      if (on && t !== track) openTrack(t);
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
