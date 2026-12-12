// Interface: liga os módulos de detecção, gaita, lições e canto à página.
import { fullName, holeOf, noteName } from '../harmonica/harmonica';
import { yin } from '../detection/yin';
import { MedianSmoother, midiToFreq, toNote } from '../detection/pitch';
import { analyzeFrames, framesToNotes, FMAX } from '../detection/analyze';
import {
  LESSONS, LESSON_HOLD_MS, lessonFrame, lessonSilence, lessonTarget, matchLessonRecording, newLessonState,
} from '../lessons/lessons';
import { HintFilter, lessonHint } from '../lessons/feedback';
import {
  VOICE, SING_HOLD_MS, matchSingingRecording, newSingState, singFrame, singTarget, type VoiceType,
} from '../singing/singing';
import { loadProgress, recordLesson, saveProgress } from '../storage';
import { getAudioContext } from '../audio/context';
import { Mic, MIC_MESSAGES, type MicError } from '../audio/mic';
import { playTone } from '../audio/tone';
import { $, escapeHtml } from './dom';
import { buildHarp, highlightHarp } from './harp';

type Mode = 'det' | 'lic' | 'can';
const MODES: Mode[] = ['det', 'lic', 'can'];
const LIVE_FMIN = 70;
const LESSON_INTRO = 'Toque o furo destacado e segure até ele ficar verde.';

export function startApp(): void {
  const progress = loadProgress();
  const mic = new Mic();
  const smoother = new MedianSmoother(5, 3);
  const hints = new HintFilter();

  let mode: Mode = 'det';
  let tol = 30;
  let raf = 0;
  let last = 0;
  let mute = 0;
  let L = newLessonState(0);
  let C = newSingState('grave');

  buildHarp();

  // ----- abas -----
  function setMode(m: Mode): void {
    mode = m;
    document.querySelectorAll<HTMLButtonElement>('nav button').forEach((b) =>
      b.setAttribute('aria-selected', String(b.dataset.m === m)),
    );
    MODES.forEach((k) => $('p-' + k).classList.toggle('hide', k !== m));
    $('lstat').classList.toggle('hide', m !== 'lic');
    try {
      if (location.hash !== '#' + m) history.replaceState(null, '', '#' + m);
    } catch {
      /* ignora */
    }
    renderLesson();
    renderSing();
  }
  document.querySelectorAll<HTMLButtonElement>('nav button').forEach((b) => (b.onclick = () => setMode(b.dataset.m as Mode)));
  $<HTMLSelectElement>('tol').onchange = (e) => (tol = Number((e.target as HTMLSelectElement).value));

  // ----- lição -----
  $('lsel').innerHTML = LESSONS.map((l, i) => `<option value="${i}">${escapeHtml(l.t)}</option>`).join('');
  $<HTMLSelectElement>('lsel').onchange = (e) => {
    L = newLessonState(Number((e.target as HTMLSelectElement).value));
    resetLessonStatus();
    renderLesson();
  };
  $('lreset').onclick = () => {
    L = newLessonState(L.i);
    resetLessonStatus();
    $('r-lic').textContent = '';
    renderLesson();
  };

  function resetLessonStatus(): void {
    hints.reset();
    $('lstat').textContent = LESSON_INTRO;
    $('lbar').style.width = '0';
  }

  function renderLesson(marks?: boolean[]): void {
    const les = LESSONS[L.i];
    $('l-title').textContent = les.t.replace(/^\d · /, '');
    $('lseq').innerHTML = les.seq
      .map((h, k) => {
        const c = marks ? (marks[k] ? 'ok' : 'miss') : k < L.step ? 'ok' : k === L.step && !L.done ? 'cur' : '';
        return `<span class="chip ${c}">${h}</span>`;
      })
      .join('');
    const b = progress.best[les.id];
    $('lbest').textContent = b ? `Seu melhor tempo nesta lição: ${b.toFixed(1)} s` : '';
    if (mode === 'lic') highlightHarp(null, lessonTarget(L));
  }

  function onLessonFrame(midi: number, cents: number, dt: number): void {
    const ev = lessonFrame(L, midi, cents, dt, tol, performance.now());
    if (!ev) return;
    $('lbar').style.width = (ev.type === 'hold' ? Math.min(100, (L.hold / LESSON_HOLD_MS) * 100) : 0) + '%';
    if (ev.type === 'hold') return;
    hints.reset();
    if (ev.type === 'done') {
      const les = LESSONS[L.i];
      const old = recordLesson(progress, les.id, ev.seconds);
      saveProgress(progress);
      $('lstat').textContent =
        `Pronto! ${ev.seconds.toFixed(1)} s.` + (old && ev.seconds < old ? ' Novo recorde!' : '') + ' Repita até fazer sem olhar a tela.';
    } else $('lstat').textContent = 'Boa! Agora o ' + ev.next + '.';
    renderLesson();
  }

  /** Explica na tela por que a nota não está sendo aceita. */
  function updateLessonHint(b: Float32Array, f: number, dt: number): void {
    if (mode !== 'lic' || L.done) return;
    const hint = hints.push(lessonHint(b, mic.sampleRate, LESSONS[L.i].seq[L.step], f, tol), dt);
    if (hint) $('lstat').textContent = hint;
  }

  // ----- canto -----
  $<HTMLSelectElement>('vsel').onchange = (e) => {
    C = newSingState((e.target as HTMLSelectElement).value as VoiceType);
    renderSing();
  };
  $('creset').onclick = () => {
    C = newSingState(C.v);
    $('r-can').textContent = '';
    renderSing();
  };

  function renderSing(res?: boolean[]): void {
    $('cseq').innerHTML = VOICE[C.v]
      .map((m, k) => {
        const c = res ? (res[k] ? 'ok' : 'miss') : k < C.i ? 'ok' : k === C.i && !C.done ? 'cur' : '';
        return `<span class="chip ${c}">${noteName(m)}</span>`;
      })
      .join('');
    if (mode === 'can') highlightHarp(null, null);
  }

  function onSingFrame(midi: number, cents: number, dt: number): void {
    const target = VOICE[C.v][C.i];
    const r = singFrame(C, midi, cents, dt, tol);
    if (!r) return;
    $('cbar').style.width = Math.min(100, (C.hold / SING_HOLD_MS) * 100) + '%';
    $('cstat').textContent = r.match
      ? r.sameOctave ? 'Afinado, segure…' : 'Afinado (outra oitava, vale!), segure…'
      : 'Alvo: ' + fullName(target) + (r.direction === 'up' ? ' · suba um pouco' : r.direction === 'down' ? ' · desça um pouco' : '');
    if (r.advanced) {
      if (r.done) $('cstat').textContent = 'Sequência completa! Grave-se cantando e compare com a nota de referência.';
      renderSing();
    }
  }

  // ----- nota de referência -----
  $('lref').onclick = () => {
    const t = lessonTarget(L);
    if (t !== null) mute = playTone(t);
  };
  $('cref').onclick = () => {
    const t = singTarget(C);
    if (t !== null) mute = playTone(t);
  };

  // ----- exibição -----
  function show(f: number, dt: number): void {
    if (!f) {
      $('note').textContent = '—';
      $('sub').textContent = mic.live ? 'Ouvindo…' : '';
      $('hole').textContent = 'furo';
      $('needle').style.left = '50%';
      if (mode === 'det') highlightHarp(null, null);
      if (mode === 'lic') lessonSilence(L, dt);
      return;
    }
    const { midi: r, cents } = toNote(f);
    $('note').textContent = noteName(r);
    $('sub').textContent = fullName(r) + ' · ' + f.toFixed(0) + ' Hz · ' + (cents > 0 ? '+' : '') + cents + ' cents';
    $('hole').textContent = holeOf(r);
    $('needle').style.left = 50 + Math.max(-50, Math.min(50, cents)) + '%';
    const tgt = mode === 'lic' ? lessonTarget(L) : null;
    if (mode !== 'can') highlightHarp(r, tgt);
    if (mode === 'lic') onLessonFrame(r, cents, dt);
    if (mode === 'can') onSingFrame(r, cents, dt);
  }

  // ----- microfone ao vivo -----
  function loop(ts: number): void {
    raf = requestAnimationFrame(loop);
    const dt = last ? Math.min(ts - last, 100) : 16; // limita saltos ao voltar de segundo plano
    last = ts;
    const muted = performance.now() < mute;
    const b = mic.read();
    const f = smoother.push(muted ? 0 : yin(b, mic.sampleRate, LIVE_FMIN, FMAX));
    show(f, dt);
    if (muted) hints.reset();
    else updateLessonHint(b, f, dt);
  }

  function stopMic(): void {
    cancelAnimationFrame(raf);
    mic.stop();
    smoother.reset();
    $('mic').textContent = 'Ligar microfone';
    show(0, 0);
  }
  mic.onEnded = () => {
    stopMic();
    msg('O microfone foi interrompido pelo sistema. Toque em "Ligar microfone" para continuar.', true);
  };

  $('mic').onclick = async () => {
    if (mic.live) return stopMic();
    try {
      await mic.start();
      last = 0;
      smoother.reset();
      $('mic').textContent = 'Desligar microfone';
      msg('');
      raf = requestAnimationFrame(loop);
    } catch (e) {
      msg(MIC_MESSAGES[((e as { kind?: MicError }).kind) ?? 'other'], true);
    }
  };

  function msg(t: string, err = false): void {
    $('msg').textContent = t;
    $('msg').classList.toggle('err', err);
  }

  // ----- análise de gravação -----
  $<HTMLInputElement>('file').onchange = async (e) => {
    const input = e.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    try {
      msg('Analisando o áudio…');
      const ac = getAudioContext();
      const data = await file.arrayBuffer();
      // Safari antigo só aceita a forma com callbacks
      const ab = await new Promise<AudioBuffer>((res, rej) => {
        const p = ac.decodeAudioData(data, res, rej);
        p?.then?.(res, rej);
      });
      const frames = await analyzeFrames(ab.getChannelData(0), ab.sampleRate, mode === 'can' ? 70 : 180, async (pct) => {
        msg('Analisando… ' + pct + '%');
        await new Promise((r) => setTimeout(r));
      });
      const col = framesToNotes(frames);
      msg(col.length ? '' : 'Não encontrei notas claras. Grave mais perto, num lugar silencioso.', !col.length);
      if (!col.length) return;
      const lastN = col[col.length - 1];
      show(midiToFreq(lastN.m + lastN.c / 100), 0);

      if (mode === 'det')
        $('r-det').innerHTML = '<b>Notas encontradas:</b><br>' + col.map((s) => holeOf(s.m) + ' (' + noteName(s.m) + ')').join(' → ');
      if (mode === 'lic') {
        const seq = LESSONS[L.i].seq;
        const marks = matchLessonRecording(seq, col);
        const ok = marks.filter(Boolean).length;
        renderLesson(marks);
        $('r-lic').innerHTML =
          `<b>Acertou ${ok} de ${seq.length}.</b> ` +
          (ok === seq.length ? 'Sequência completa, parabéns!' : 'Faltou: ' + seq.filter((_, k) => !marks[k]).join(', ') + '.') +
          '<br>Você tocou: ' + col.map((s) => holeOf(s.m)).join(' → ');
      }
      if (mode === 'can') {
        const seq = VOICE[C.v];
        const res = matchSingingRecording(seq, col, tol);
        renderSing(res);
        const ok = res.filter(Boolean).length;
        $('r-can').innerHTML =
          `<b>${ok} de ${seq.length} notas afinadas e sustentadas.</b><br>Você cantou: ` +
          col.filter((s) => s.d >= 0.3).map((s) => noteName(s.m) + ' ' + (s.c > 0 ? '+' : '') + s.c).join(' → ') + ' (cents)';
      }
    } catch {
      msg('Não consegui ler esse áudio. Tente gravar em outro formato (MP3, WAV ou M4A do gravador do celular).', true);
    }
  };

  const h = location.hash.slice(1) as Mode;
  setMode(MODES.includes(h) ? h : 'det');
}
