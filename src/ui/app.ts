// Interface: liga os módulos de detecção, gaita, lições e canto à página.
import { fullName, holeOf, noteName } from '../harmonica/harmonica';
import { yin } from '../detection/yin';
import { MedianSmoother, midiToFreq, toNote } from '../detection/pitch';
import { analyzeFrames, framesToNotes, FMAX } from '../detection/analyze';
import {
  VOICE, SING_HOLD_MS, matchSingingRecording, newSingState, singFrame, singTarget, type VoiceType,
} from '../singing/singing';
import { DipDetector, rms } from '../detection/dip';
import { loadProgress } from '../storage';
import { getAudioContext } from '../audio/context';
import { Mic, MIC_MESSAGES, type MicError } from '../audio/mic';
import { playTone } from '../audio/tone';
import { $, setLabel } from './dom';
import { createLessonView } from './lessonView';
import { createTheoryView } from './theoryView';
import { buildHarp, highlightHarp } from './harp';
import { createStaff } from './staff';

type Mode = 'det' | 'lic' | 'mus' | 'teo' | 'can';
/** A aba Canto está guardada: mude para true para mostrá-la de novo. */
const SHOW_SINGING = false;
const MODES: Mode[] = ['det', 'lic', 'mus', 'teo', ...(SHOW_SINGING ? (['can'] as const) : [])];
const PANEL: Record<Mode, string> = { det: 'p-det', lic: 'p-lic', mus: 'p-lic', teo: 'teo', can: 'p-can' };
const LIVE_FMIN = 70;

export function startApp(): void {
  const progress = loadProgress();
  const mic = new Mic();
  const smoother = new MedianSmoother(5, 3);
  const dips = new DipDetector();

  let mode: Mode = 'det';
  let tol = 30;
  let raf = 0;
  let last = 0;
  let mute = 0;
  let C = newSingState('grave');

  buildHarp();
  // detector: a gaita inteira, do 1 ao 10, precisa caber na pauta
  const detStaff = createStaff($('dstaff'), { half: 7, top: 19, low: -2 });
  $('t-can').classList.toggle('hide', !SHOW_SINGING);
  /** Lições e Músicas usam a mesma tela de sequência. */
  const onSequence = (): boolean => mode === 'lic' || mode === 'mus';
  const lesson = createLessonView(progress, () => tol, (t) => (mute = t), (id) => {
    setMode('teo');
    theory.openFrom(id, () => setMode('lic'));
  });
  const theory = createTheoryView(progress, () => tol, (t) => (mute = t));

  // ----- abas -----
  function setMode(m: Mode): void {
    mode = m;
    document.querySelectorAll<HTMLButtonElement>('nav button').forEach((b) =>
      b.setAttribute('aria-selected', String(b.dataset.m === m)),
    );
    for (const p of new Set(Object.values(PANEL))) $(p).classList.toggle('hide', p !== PANEL[m]);
    try {
      if (location.hash !== '#' + m) history.replaceState(null, '', '#' + m);
    } catch {
      /* ignora */
    }
    document.body.dataset.mode = m;
    theory.show(m === 'teo');
    lesson.show(m === 'lic' || m === 'mus' ? m : null);
    renderSing();
  }
  document.querySelectorAll<HTMLButtonElement>('nav button').forEach((b) => (b.onclick = () => setMode(b.dataset.m as Mode)));
  const cfg = $<HTMLDialogElement>('cfg');
  $('gear').onclick = () => cfg.showModal();
  $('cfgclose').onclick = () => cfg.close();
  cfg.onclick = (e) => e.target === cfg && cfg.close(); // toque fora fecha
  $<HTMLSelectElement>('tol').onchange = (e) => (tol = Number((e.target as HTMLSelectElement).value));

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
  $('cref').onclick = () => {
    const t = singTarget(C);
    if (t !== null) mute = playTone(t);
  };

  // ----- exibição -----
  function show(f: number, dt: number): void {
    if (!f) {
      $('note').textContent = mic.live ? 'Toque uma nota' : 'Ligue o microfone';
      $('note').classList.add('idle');
      $('sub').textContent = mic.live ? 'Ouvindo…' : 'O botão fica aqui embaixo';
      $('hole').textContent = '';
      detStaff.heard(null, false);
      $('needle').style.left = '50%';
      if (mode === 'det') highlightHarp(null, null);
      return;
    }
    const { midi: r, cents } = toNote(f);
    $('note').textContent = noteName(r);
    $('note').classList.remove('idle');
    if (mode === 'det') detStaff.heard(r, false);
    $('sub').textContent = fullName(r) + ' · ' + f.toFixed(0) + ' Hz · ' + (cents > 0 ? '+' : '') + cents + ' cents';
    $('hole').textContent = holeOf(r);
    $('needle').style.left = 50 + Math.max(-50, Math.min(50, cents)) + '%';
    const tgt = onSequence() ? lesson.target() : mode === 'teo' ? theory.target() : null;
    if (mode !== 'can' && !(onSequence() && lesson.busy) && !(mode === 'teo' && theory.busy)) highlightHarp(r, tgt);
    if (mode === 'can') onSingFrame(r, cents, dt);
  }

  // ----- microfone ao vivo -----
  function loop(ts: number): void {
    raf = requestAnimationFrame(loop);
    const dt = last ? Math.min(ts - last, 100) : 16; // limita saltos ao voltar de segundo plano
    last = ts;
    const muted = performance.now() < mute || (onSequence() && lesson.hearing) || (mode === 'teo' && theory.busy);
    const b = mic.read();
    const f = smoother.push(muted ? 0 : yin(b, mic.sampleRate, LIVE_FMIN, FMAX));
    show(f, dt);
    const level = rms(b);
    const dip = dips.push(level);
    const n = f ? toNote(f) : { midi: 0, cents: 0 };
    if (mode === 'teo' && !muted) theory.tick(b, mic.sampleRate, f, n.midi, n.cents, dt, dip, level);
    if (!onSequence()) return;
    if (muted || lesson.busy) return lesson.muted();
    lesson.tick(b, mic.sampleRate, f, n.midi, n.cents, dt, dip);
  }

  function stopMic(): void {
    cancelAnimationFrame(raf);
    mic.stop();
    smoother.reset();
    $('mic').classList.remove('live');
    $('mic').setAttribute('aria-label', 'Ligar microfone');
    setLabel('mic', 'Ligar');
    show(0, 0);
    lesson.micOff();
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
      $('mic').classList.add('live');
      $('mic').setAttribute('aria-label', 'Desligar microfone');
      setLabel('mic', 'Desligar');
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
    cfg.close();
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
      if (onSequence()) lesson.checkRecording(col);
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

  show(0, 0);
  const h = location.hash.slice(1) as Mode;
  setMode(MODES.includes(h) ? h : 'det');
}
