// Abas "Lições" e "Músicas": sequências na tela, com conferência e avanço automático.
import { HOLE_TO_MIDI, holeOf } from '../harmonica/harmonica';
import type { DetectedNote } from '../detection/analyze';
import { Coach, type HelpLog } from '../lessons/coach';
import { COURSE, HITS_TO_PASS, collapseRepeats, type CourseItem, type PracticeStep, type SongNote } from '../lessons/course';
import { TRAINING_SONGS, buildTraining, stageOf } from '../lessons/training';
import { diagnose, hintText, HintFilter } from '../lessons/feedback';
import { LESSON_HOLD_MS, lessonTarget, matchLessonRecording } from '../lessons/lessons';
import { recordLesson, saveProgress, type Progress } from '../storage';
import { playTone } from '../audio/tone';
import { SongPlayer } from '../audio/songPlayer';
import { TimingJudge } from '../lessons/timing';
import { LESSON_NOTES } from '../theory/chapters';
import { noteChip } from './chips';
import { $, escapeHtml, setLabel } from './dom';
import { highlightHarp } from './harp';
import { createStaff } from './staff';

const NEXT_SECONDS = 6;
const THEORY_SECONDS = 3;
/** Trechos curtos de música: pausa menor entre as repetições. */
const DRILL_SECONDS = 3;
const INTRO: Record<CourseItem['kind'], string> = {
  lesson: 'Toque o furo destacado e segure até ele ficar verde.',
  theory: 'Toque o exemplo para continuar.',
  drill: 'Toque a sequência destacada.',
  song: 'Aprenda sem pressa: toque o furo destacado. A canção espera por você.',
};
const CUE_PLAY = 'Toque quando a nota chegar à linha.';
const CUE_MIC = 'Ligue o microfone para conferir as notas.';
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

export function createLessonView(
  progress: Progress, getTol: () => number, muteUntil: (t: number) => void, openTheory: (id: string) => void, micLive: () => boolean,
): LessonView {
  const hints = new HintFilter();
  const player = new SongPlayer();
  const staff = createStaff($('staff'));
  const helpByItem = new Map<string, HelpLog>();
  let active = false;
  /** 'lic' ou o id da música em treino. */
  let track = 'lic';
  let course: CourseItem[] = COURSE;
  let idx = 0;
  let item: CourseItem = course[0];
  let coach = new Coach(item.seq);
  let countdown = 0;
  /** Vai recomeçar: a pauta já voltou ao início e espera a contagem. */
  let rewind = false;
  let playingNote = -1;
  let melodyOn = false;
  /** Confere as notas no "No tempo"; `beatsNow` é a posição da música. */
  let judge: TimingJudge | null = null;
  let beatsNow = 0;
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
    rewind = false;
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

  /** Volta a pauta ao início já durante a contagem, para o aluno se preparar. */
  function replay(text: (n: number) => string, seconds: number): void {
    rewind = true;
    render();
    countTo(text, seconds, restart);
  }

  function finishItem(text: string, seconds = NEXT_SECONDS): void {
    const n = next();
    if (item.kind !== 'theory') $('lrepeat').classList.remove('hide');
    if (!n) return say(text + (track === 'lic' ? ' Você completou todo o caminho. Parabéns!' : ' Agora experimente "No tempo".'), true);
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
      return replay((s) => `Boa! Acerto ${hits()} de ${HITS_TO_PASS}. De novo em ${s}…`, DRILL_SECONDS);
    }
    const old = recordLesson(progress, item.id, seconds);
    progress.hits[item.id] = hits() + 1;
    saveProgress(progress);
    const record = old && seconds < old ? ' Novo recorde!' : '';
    const result = `${secs(seconds)}.${record}`;
    render();
    if (hits() >= HITS_TO_PASS) return finishItem(`Lição concluída! ${result}`);
    replay((s) => `Pronto! ${result} Acerto ${hits()} de ${HITS_TO_PASS}. Recomeça em ${s}…`, NEXT_SECONDS);
  }

  // ----- tela -----
  /** O que aparece na pauta: canção, trecho, prática ou sequência simples. */
  function currentBars(): SongNote[][] {
    if (item.kind === 'song') return item.song.bars;
    // no treino de passagem, a tela mostra só a passagem
    if (item.kind === 'drill' && coach.phase === 'lesson') return item.bars;
    return practice()?.[stepIdx].bars ?? [coach.state.seq.map((hole) => ({ hole, beats: 1 }))];
  }

  /** Instrução grande: o que fazer agora. */
  function instruct(hole: string | undefined, done: boolean): void {
    const draw = !!hole?.startsWith('-');
    const el = $('inst');
    el.dataset.air = hole && !done ? (draw ? 'draw' : 'blow') : done ? 'ok' : '';
    el.textContent = done ? 'Muito bem!'
      : player.playing && playingNote < 0 ? 'Espere…'
      : hole ? `${draw ? 'Aspire' : 'Sopre'} o ${hole.replace('-', '')}`
      : player.playing ? 'Só ouça' : 'Siga o pulso';
  }

  function render(): void {
    const s = coach.state;
    const isLesson = item.kind === 'lesson';
    const isSong = item.kind === 'song';
    const music = track !== 'lic';
    const playing = player.playing;
    const steps = practice();
    $('msongbox').classList.toggle('hide', !music);
    $('lselname').textContent = music ? 'Etapa' : 'Lição';
    $<HTMLSelectElement>('lsel').value = String(idx);
    $('lhits').textContent = counted() ? `Acertos: ${hits()} de ${HITS_TO_PASS}` : '';
    $('ltop').classList.toggle('hide', !active);
    $('lstage').classList.toggle('hide', !active);
    $('songctl').classList.toggle('hide', !isSong);
    $('tp-text').classList.toggle('hide', item.kind !== 'theory');
    $('tp-text').textContent = item.kind === 'theory' ? item.theory.text : '';
    const info = LESSON_NOTES[item.id];
    $('lnote').classList.toggle('hide', !info);
    if (info) {
      $('lskill').textContent = 'Habilidade: ' + info.skill;
      setLabel('ltheory', 'Ver teoria ' + info.chapter);
    }

    const bars = currentBars();
    const step = playing ? playingNote : rewind ? 0 : s.step;
    const done = !playing && !rewind && (steps ? stepDone : s.done);
    staff.set(bars);
    staff.at(step, playing);
    const hole = bars.flat()[Math.max(0, step)]?.hole;
    instruct(playing && step < 0 ? undefined : hole, done);

    // barra de botões
    $('lref').classList.toggle('hide', !isLesson);
    $('lreset').classList.toggle('hide', !isLesson);
    $('tp-listen').classList.toggle('hide', isLesson);
    $('tp-learn').classList.toggle('hide', !isSong);
    $('tempo').classList.toggle('hide', !isSong);
    $('tp-skip').classList.toggle('hide', isLesson || !next());
    const listening = playing && (melodyOn || !isSong);
    setLabel('tp-listen', listening ? 'Parar' : !steps ? 'Ouvir' : stepDone ? 'Repetir' : 'Começar', listening ? 'stop' : steps ? 'play' : 'ear');
    const timing = playing && !melodyOn;
    setLabel('tempo', timing ? 'Parar' : 'No tempo', timing ? 'stop' : 'time');
    $('tp-learn').setAttribute('aria-pressed', String(isSong && !playing));
    $('tp-step').classList.toggle('hide', !stepDone || playing);
    $('tp-step').textContent = steps && stepIdx === steps.length - 1 ? 'Concluir' : 'Próximo passo';
    $('tp-bar').parentElement!.classList.toggle('off', playing || !s.seq.length);
    $('lback').classList.toggle('hide', coach.phase === 'lesson');
    const best = progress.best[item.id];
    $('lbest').textContent = isLesson && best ? `Seu melhor tempo nesta lição: ${secs(best)}.` : '';
    if (active) highlightHarp(null, target());
  }

  function target(): number | null {
    if (rewind) return HOLE_TO_MIDI[coach.state.seq[0]];
    return coach.state.seq.length ? lessonTarget(coach.state) : null;
  }

  // ----- controles -----
  $('msong').innerHTML = TRAINING_SONGS.map((s) => `<option value="${s.id}">${escapeHtml(s.title)}</option>`).join('');
  $('msong').onchange = (e) => openTrack((e.target as HTMLSelectElement).value);
  $('lsel').onchange = (e) => open(Number((e.target as HTMLSelectElement).value));
  $('ltheory').onclick = () => openTheory(LESSON_NOTES[item.id].chapter);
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
    player.stop(); // encerra a conferência anterior antes de criar a nova
    window.scrollTo(0, 0); // volta da leitura do resultado para a pauta
    judge = melody ? null : new TimingJudge(item.song.bars.flat(), bpm);
    run(item.song.bars, bpm, { melody, click, countIn: !melody }, melody ? 'Ouça a canção e acompanhe a letra…' : CUE_PLAY, melody ? undefined : reportTiming);
  }

  /** Fim do "No tempo": a música inteira com o que foi acertado. */
  function reportTiming(ended: boolean): string | void {
    const j = judge;
    judge = null;
    if (!ended || !j || item.kind !== 'song') return;
    j.settle(Infinity);
    const { right, total } = j.score();
    if (!total) return;
    const all = right === total;
    const chip = (n: SongNote, k: number): string => noteChip(n, j.marks[k] === null ? 'skip' : j.marks[k] ? 'ok' : 'miss');
    $('r-lic').innerHTML =
      `<b>No tempo: acertou ${right} de ${total}.</b>` +
      `<div class="seq timed">${item.song.bars.flat().map(chip).join('')}</div>` +
      (all ? '' : '✗ = tocou outra nota, entrou fora do tempo ou não tocou.');
    // no celular o resultado fica abaixo da gaita, fora da tela
    setTimeout(() => $('r-lic').scrollIntoView({ block: 'center' }));
    return `Você acertou ${right} de ${total}. ${all ? 'Parabéns!' : 'Veja abaixo onde treinar mais.'}`;
  }

  function run(
    bars: SongNote[][], bpm: number, opt: { melody: boolean; click: boolean; countIn: boolean }, cue: string,
    /** Pode devolver a mensagem final. */
    onEnd?: (ended: boolean) => string | void,
  ): void {
    player.stop();
    stopCountdown();
    coach.restart();
    melodyOn = opt.melody;
    playingNote = -1;
    $('r-lic').textContent = '';
    const notes = bars.flat();
    let waiting: number | null = null;
    /** Faltou o microfone: avisa, e tira o aviso quando ele for ligado. */
    const noMic = (): boolean => !!judge && !micLive();
    let warned = false;
    if (!opt.countIn) say(cue, true);
    $('pulse').classList.remove('hide');
    staff.set(bars);
    staff.mark();
    player.play({ bars }, bpm, opt, (p, beats) => {
      staff.scroll(beats);
      beatsNow = beats;
      for (const i of judge?.settle(beats) ?? []) {
        const ok = judge!.marks[i];
        if (ok !== null) staff.mark(i, ok);
      }
      $('pulse').classList.toggle('wait', p.counting);
      if (p.counting && waiting !== p.beat) say(`Espere… ${(waiting = p.beat)}${noMic() ? '. ' + CUE_MIC : ''}`, true);
      if (!p.counting && waiting) {
        waiting = null;
        say((warned = noMic()) ? CUE_MIC : cue, true);
      }
      if (!p.counting && warned !== noMic()) say((warned = noMic()) ? CUE_MIC : cue, true);
      $('pulse').textContent = String(p.beat);
      $('pulse').dataset.beat = String(p.beat);
      const n = p.counting ? -1 : p.note;
      if (n === playingNote) return;
      playingNote = n;
      render();
      const hole = notes[Math.max(0, n)].hole;
      if (active) highlightHarp(null, hole ? HOLE_TO_MIDI[hole] : null);
    }, (ended) => {
      const result = onEnd?.(ended);
      $('pulse').classList.add('hide');
      playingNote = -1;
      muteUntil(performance.now() + 400);
      say(result || intro(), !!result);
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
      staff.heard(null, false);
      hints.reset();
      coach.resetSilence();
    },
    micOff() {
      staff.heard(null, false);
      if (countdown || player.playing || coach.state.done) return;
      if (coach.state.step || coach.phase !== 'lesson') restart();
    },
    show(tab) {
      const on = tab !== null;
      active = on;
      if (!on) player.stop();
      const t = tab === 'mus' ? (track !== 'lic' ? track : progress.song ?? TRAINING_SONGS[0].id) : 'lic';
      if (on && t !== track) openTrack(t);
      render();
    },
    tick(b, sr, f, midi, cents, dt, dip) {
      if (player.playing) {
        judge?.hear(beatsNow, f ? midi : null, cents, getTol());
        staff.heard(null, false);
        return coach.resetSilence();
      }
      if (coach.state.done || countdown || !coach.state.seq.length) return staff.heard(null, false);
      staff.heard(f ? midi : null, midi === target());
      const hole = coach.state.seq[coach.state.step];
      const d = diagnose(b, sr, hole, f, getTol());
      const sounding = f > 0 || !!d;
      if (!sounding) quiet = true;
      else if (quiet) sticky = false; // parou para ler e voltou a tocar
      const ev = sounding
        ? coach.sound({ midi, cents, diagnosis: d, dt, tol: getTol(), now: performance.now(), dip })
        : coach.silence(dt, sticky);
      $('tp-bar').style.width = Math.min(100, (coach.state.hold / LESSON_HOLD_MS) * 100) + '%';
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
      render();
      const notesOf = item.kind === 'song' ? item.song.bars.flat() : item.kind === 'drill' ? item.bars.flat() : full.map((hole) => ({ hole, beats: 1 }));
      $('r-lic').innerHTML =
        `<b>Acertou ${ok} de ${full.length}.</b> ` +
        (ok === full.length ? 'Sequência completa, parabéns!' : 'Faltou: ' + full.filter((_, k) => !marks[k]).join(', ') + '.') +
        `<div class="seq">${notesOf.map((n, k) => noteChip(n, marks[k] ? 'ok' : 'miss')).join('')}</div>` +
        'Você tocou: ' + notes.map((s) => holeOf(s.m)).join(' → ');
    },
  };
}
