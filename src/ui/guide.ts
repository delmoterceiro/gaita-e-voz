// Primeiros passos: tutorial de primeiro uso (conhecer a gaita, furos, sopro e aspiração).
import { HOLE_TO_MIDI } from '../harmonica/harmonica';
import { HintFilter, diagnose, hintText } from '../lessons/feedback';
import { lessonFrame, lessonSilence, newSequence } from '../lessons/lessons';
import { playTone } from '../audio/tone';
import { $ } from './dom';

export interface Guide {
  /** `first`: primeiro uso; no fim, leva à Lição 1. */
  open(first: boolean): void;
  readonly isOpen: boolean;
  /** Estado do microfone; `error` explica por que não ligou. */
  mic(live: boolean, error?: string): void;
  tick(b: Float32Array, sr: number, f: number, midi: number, cents: number, dt: number, dip: boolean): void;
}

interface GuideOptions {
  getTol: () => number;
  muteUntil: (t: number) => void;
  startMic: () => void;
  /** Fechou; `start`: quer ir para a Lição 1. */
  onClose: (start: boolean) => void;
}

const X0 = 14;
const STEP = 32;
const cx = (hole: number): number => X0 + STEP * (hole - 0.5);

/** Gaita vista pelo lado dos furos; `lit` colore alguns deles. */
function harpSvg(label: string, lit: Record<number, string>, extra: string, y = 10, height = 96): string {
  const holes = Array.from({ length: 10 }, (_, i) => {
    const n = i + 1;
    return `<rect class="h ${lit[n] ?? ''}" x="${cx(n) - 14}" y="${y + 12}" width="28" height="32" rx="4"/><text class="hn" x="${cx(n)}" y="${y + 34}">${n}</text>`;
  }).join('');
  return `<svg class="gart" viewBox="0 0 348 ${height}" role="img" aria-label="${label}"><rect class="body" x="4" y="${y}" width="340" height="56" rx="12"/>${holes}${extra}</svg>`;
}

const text = (x: number, y: number, s: string, cls = ''): string => `<text class="gt ${cls}" x="${x}" y="${y}">${s}</text>`;
const lips = (x: number, w: number, y: number, cls: string): string =>
  `<rect class="lips ${cls}" x="${x - w / 2}" y="${y}" width="${w}" height="46" rx="22"/>`;
const arrow = (x: number, from: number, to: number, cls: string): string => {
  const d = to < from ? 10 : -10;
  return `<path class="arrow ${cls}" d="M${x} ${from}V${to}M${x - 9} ${to + d}L${x} ${to}L${x + 9} ${to + d}"/>`;
};
const note = (x: number, y: number, n: string, cls: string): string =>
  `<g class="gn ${cls}"><circle cx="${x}" cy="${y}" r="15"/><text x="${x}" y="${y + 5}">${n}</text></g>`;
const row = (art: string, words: string): string => `<li><svg viewBox="0 0 48 48" aria-hidden="true">${art}</svg><span>${words}</span></li>`;

const STEPS: { title: string; html: string }[] = [
  {
    title: 'Conheça sua gaita',
    html:
      harpSvg('Gaita de dez furos, numerados de 1 a 10', {}, text(20, 88, 'grave', 'start') + text(328, 88, 'agudo', 'end') + '<path class="thin" d="M66 84H280M272 78L280 84L272 90"/>') +
      '<p>Cada furo tem um número, de <b>1 a 10</b>, quase sempre gravado em cima da gaita. O 1 é o mais grave, e o 10, o mais agudo.</p>' +
      '<p>Este app é para a gaita <b>diatônica de 10 furos em Dó</b>. Procure a letra <b>C</b> gravada nela.</p>' +
      '<p class="gwarn">É outra letra, ou a gaita tem botão do lado ou duas fileiras de furos? As notas do app não vão bater com as dela.</p>',
  },
  {
    title: 'Segure e mire um furo só',
    html:
      harpSvg('Certo: lábios em um furo. Errado: lábios em dois furos.', { 4: 'good', 7: 'bad', 8: 'bad' },
        lips(cx(4), 42, 15, 'good') + lips(cx(7.5), 78, 15, 'bad') + text(cx(4), 88, 'Certo', 'good') + text(cx(7.5), 88, 'Errado', 'bad')) +
      '<p>Segure com a <b>mão esquerda</b>, com os números para cima e o 1 à esquerda.</p>' +
      '<p>Faça um bico, como quem vai assobiar, e apoie os lábios úmidos e relaxados na gaita. O ar deve passar por um furo só.</p>' +
      '<p>Pouco ar já basta: respire pela gaita, sem força.</p>',
  },
  {
    title: 'Sopre e aspire',
    html:
      harpSvg('Soprar: o ar entra na gaita. Aspirar: o ar sai da gaita para a boca.', { 4: 'both' },
        arrow(cx(4) - 13, 112, 72, 'blow') + arrow(cx(4) + 13, 72, 112, 'draw') + text(cx(4) - 32, 98, '4: sopre', 'blow end') + text(cx(4) + 32, 98, '-4: aspire', 'draw start'), 10, 120) +
      '<p>Cada furo dá <b>duas notas</b>: uma quando você sopra e outra quando você puxa o ar.</p>' +
      '<ul class="glist"><li><b class="blow">4</b> número sem sinal: <b>sopre</b>. Em outros materiais, pode aparecer como +4.</li>' +
      '<li><b class="draw">-4</b> com o menos: <b>aspire</b>, puxando o ar pela gaita.</li></ul>' +
      '<div class="ctl"><button data-play="4">▶ Ouvir o 4</button><button data-play="-4">▶ Ouvir o -4</button></div>',
  },
  {
    title: 'Como ler a tela',
    html:
      '<ul class="gread">' +
      row(note(24, 24, '4', 'blow') + '<circle class="gring" cx="24" cy="24" r="21"/>', 'O <b>anel</b> mostra a nota da vez. O número é o furo.') +
      row(note(24, 24, '6', 'blow'), '<b>Vermelho</b>: sopre.') +
      row(note(24, 24, '-6', 'draw'), '<b>Azul</b>: aspire.') +
      row(note(24, 24, '5', 'done'), '<b>Verde</b>: você já acertou.') +
      row(note(24, 24, '5', 'other'), '<b>Rosa</b>: o furo que o app ouviu, quando não era o certo.') +
      row('<rect class="len" x="16" y="20" width="32" height="8" rx="4"/>' + note(16, 24, '7', 'blow'), 'A <b>barrinha</b> mostra quanto a nota dura.') +
      '</ul><p>Quanto mais alta a nota na pauta, mais agudo o som. Você não precisa saber partitura: siga os números.</p>',
  },
  {
    title: 'Experimente',
    html:
      '<p>Ligue o microfone e toque. O app só escuta: o som não é gravado nem enviado.</p>' +
      '<div class="gtry" id="g-try"></div><p class="gmsg" id="g-msg" aria-live="polite"></p>' +
      '<div class="ctl"><button class="main" id="g-mic">Ligar microfone</button></div>' +
      '<p class="tip">Sem a gaita por perto? Pode concluir e tentar depois.</p>',
  },
];

const TRY = ['4', '-4'];
const ask = (hole: string): string => `${hole.startsWith('-') ? 'Aspire' : 'Sopre'} o furo ${hole.replace('-', '')} e segure.`;

export function createGuide(o: GuideOptions): Guide {
  const dlg = $<HTMLDialogElement>('guide');
  const hints = new HintFilter();
  let at = 0;
  let first = true;
  let start = false;
  let live = false;
  let state = newSequence(TRY);

  const onTry = (): boolean => at === STEPS.length - 1;
  const say = (t: string): void => {
    $('g-msg').textContent = t;
  };

  function renderTry(): void {
    $('g-try').innerHTML = TRY.map(
      (h, i) => `<span class="chip note ${h.startsWith('-') ? 'draw' : 'blow'} ${i < state.step ? 'ok' : i === state.step ? 'cur' : ''}"><b>${h}</b><small>${h.startsWith('-') ? 'aspire' : 'sopre'}</small></span>`,
    ).join('');
    $('g-mic').classList.toggle('hide', live);
  }

  function go(to: number): void {
    at = to;
    $('g-title').textContent = STEPS[at].title;
    $('g-body').innerHTML = STEPS[at].html;
    $('g-body').scrollTop = 0;
    $('g-count').textContent = `${at + 1} de ${STEPS.length}`;
    $('g-back').classList.toggle('off', at === 0);
    $('g-skip').classList.toggle('off', onTry());
    $('g-next').textContent = !onTry() ? 'Próximo' : first ? 'Ir para a Lição 1' : 'Concluir';
    if (!onTry()) return;
    state = newSequence(TRY);
    hints.reset();
    $('g-mic').onclick = o.startMic;
    say(live ? ask(TRY[0]) : '');
    renderTry();
  }

  $('g-body').onclick = (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-play]');
    if (b) o.muteUntil(playTone(HOLE_TO_MIDI[b.dataset.play!]));
  };
  $('g-back').onclick = () => at > 0 && go(at - 1);
  $('g-skip').onclick = () => dlg.close();
  $('g-next').onclick = () => {
    if (!onTry()) return go(at + 1);
    start = first;
    dlg.close();
  };
  dlg.onclose = () => o.onClose(start);

  return {
    get isOpen() {
      return dlg.open;
    },
    open(isFirst) {
      first = isFirst;
      start = false;
      go(0);
      dlg.showModal();
      $('g-title').focus();
    },
    mic(on, error) {
      live = on;
      if (!dlg.open || !onTry()) return;
      renderTry();
      say(error ?? (on ? ask(state.done ? TRY[0] : TRY[state.step]) : ''));
    },
    tick(b, sr, f, midi, cents, dt, dip) {
      if (!onTry() || state.done) return;
      const hole = TRY[state.step];
      const d = diagnose(b, sr, hole, f, o.getTol());
      if (!f && !d) return lessonSilence(state, dt);
      const ev = lessonFrame(state, midi, cents, dt, o.getTol(), performance.now(), dip);
      if (ev?.type === 'step' || ev?.type === 'done') {
        hints.reset();
        say(ev.type === 'done' ? 'Muito bem! Você já sabe soprar e aspirar.' : `Boa! Agora ${ask(ev.next).toLowerCase()}`);
        return renderTry();
      }
      const hint = hints.push(hintText(hole, d), dt);
      if (hint) say(hint);
    },
  };
}
