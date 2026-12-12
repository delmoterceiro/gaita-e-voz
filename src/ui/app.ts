// Interface: liga os módulos de detecção, gaita, lições e canto à página.
import { fullName, holeOf, noteName } from '../harmonica/harmonica';
import { yin } from '../detection/yin';
import { MedianSmoother, SteadyNote, midiToFreq, toNote } from '../detection/pitch';
import { analyzeFrames, framesToNotes, FMAX } from '../detection/analyze';
import {
  VOICE, SING_HOLD_MS, matchSingingRecording, newSingState, singFrame, singTarget, type VoiceType,
} from '../singing/singing';
import { DipDetector, rms } from '../detection/dip';
import { loadProgress, needsGuide, saveProgress } from '../storage';
import { getAudioContext } from '../audio/context';
import { Mic, MIC_MESSAGES, type MicError } from '../audio/mic';
import { playTone } from '../audio/tone';
import { $, setLabel } from './dom';
import { createLessonView } from './lessonView';
import { createTheoryView } from './theoryView';
import { createGuide } from './guide';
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
  const firstUse = needsGuide(progress);
  const mic = new Mic();
  const smoother = new MedianSmoother(5, 3);
  const steady = new SteadyNote();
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
  }, () => mic.live);
  const theory = createTheoryView(progress, () => tol, (t) => (mute = t));

  // ----- primeiros passos -----
  const guide = createGuide({
    getTol: () => tol,
    muteUntil: (t) => (mute = t),
    startMic: () => void startMic(),
    onClose(start) {
      progress.guide = true;
      saveProgress(progress);
      setMode(start ? 'lic' : mode);
    },
  });
  function openGuide(first: boolean): void {
    // nada toca nem é conferido atrás do tutorial
    lesson.show(null);
    theory.show(false);
    guide.open(first);
  }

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
  $('cfgguide').onclick = () => {
    cfg.close();
    openGuide(false);
  };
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
  /** Acende o furo ouvido (null = nenhum), sem apagar o furo-alvo. */
  function showHole(midi: number | null): void {
    if (mode === 'can') return;
    // com música ou exemplo tocando, quem acende a gaita é o player
    if ((onSequence() && lesson.busy) || (mode === 'teo' && theory.busy)) return;
    highlightHarp(midi, onSequence() ? lesson.target() : mode === 'teo' ? theory.target() : null);
  }

  function show(f: number, dt: number): void {
    if (!f) {
      $('note').textContent = mic.live ? 'Toque uma nota' : 'Ligue o microfone';
      $('note').classList.add('idle');
      $('sub').textContent = mic.live ? 'Ouvindo…' : 'O botão fica aqui embaixo';
      $('hole').textContent = '';
      detStaff.heard(null, false);
      $('needle').style.left = '50%';
      showHole(steady.push(null, dt));
      return;
    }
    const { midi: r, cents } = toNote(f);
    $('note').textContent = noteName(r);
    $('note').classList.remove('idle');
    if (mode === 'det') detStaff.heard(r, false);
    $('sub').textContent = fullName(r) + ' · ' + f.toFixed(0) + ' Hz · ' + (cents > 0 ? '+' : '') + cents + ' cents';
    $('hole').textContent = holeOf(r);
    $('needle').style.left = 50 + Math.max(-50, Math.min(50, cents)) + '%';
    // dt 0: nota de uma gravação, já confirmada
    const held = steady.push(r, dt);
    if (mode !== 'can') showHole(dt ? held : r);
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
    if (guide.isOpen) {
      if (!muted) guide.tick(b, mic.sampleRate, f, n.midi, n.cents, dt, dip);
      return;
    }
    if (mode === 'teo' && !muted) theory.tick(b, mic.sampleRate, f, n.midi, n.cents, dt, dip, level);
    if (!onSequence()) return;
    if (muted) return lesson.muted();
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
    guide.mic(false);
    lesson.micOff();
  }
  mic.onEnded = () => {
    stopMic();
    const t = 'O microfone foi interrompido pelo sistema. Ligue de novo para continuar.';
    msg(t, true);
    guide.mic(false, t);
  };

  $('mic').onclick = () => (mic.live ? stopMic() : void startMic());

  async function startMic(): Promise<void> {
    if (mic.live) return;
    try {
      await mic.start();
      last = 0;
      smoother.reset();
      $('mic').classList.add('live');
      $('mic').setAttribute('aria-label', 'Desligar microfone');
      setLabel('mic', 'Desligar');
      msg('');
      raf = requestAnimationFrame(loop);
      guide.mic(true);
    } catch (e) {
      const t = MIC_MESSAGES[((e as { kind?: MicError }).kind) ?? 'other'];
      msg(t, true);
      guide.mic(false, t);
    }
  }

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
  if (firstUse) openGuide(true);
}
