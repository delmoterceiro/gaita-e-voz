// Pauta deslizante: a nota da vez fica parada no lugar e a música passa por ela.
import { HOLE_TO_MIDI, holeOf, noteName } from '../harmonica/harmonica';
import type { SongNote } from '../lessons/course';
import { placeNotes, staffStep, xAt, type PlacedNote } from '../lessons/staffLayout';
import { escapeHtml } from './dom';

const TOP = 24;
const CLEF_W = 46;
/** Telas largas: tudo maior. */
const WIDE = 700;
const WIDE_SCALE = 1.4;
/** Tela larga e baixa (tablet deitado): cresce menos, para a gaita caber. */
const LOW_HEIGHT = 820;
const LOW_SCALE = 1.15;

export interface Staff {
  /** Troca a sequência (não faz nada se for a mesma). */
  set(bars: SongNote[][]): void;
  /** Nota da vez. `playing`: as notas passadas não contam como acerto. */
  at(step: number, playing: boolean): void;
  /** Acompanha a música: batidas desde o início (negativo = contagem). */
  scroll(beats: number): void;
  /** Resultado da nota que passou ("No tempo"); sem argumentos, limpa tudo. */
  mark(i?: number, ok?: boolean): void;
  /** Som ouvido pelo microfone; null = silêncio. */
  heard(midi: number | null, right: boolean): void;
}

/** `half`: distância entre uma linha e o espaço seguinte; `top`/`low`: degraus que precisam caber. */
export function createStaff(el: HTMLElement, { half = 11, top = 12, low = 0 } = {}): Staff {
  const base = TOP + top * half;
  const height = base - low * half + 14;
  const y = (step: number): number => base - step * half;
  const ledgers = (step: number, x: number): string => {
    let h = '';
    for (let s = 10; s <= step; s += 2) h += `<path d="M${x - 21} ${y(s)}h42"/>`;
    for (let s = -2; s >= step; s -= 2) h += `<path d="M${x - 21} ${y(s)}h42"/>`;
    return h && `<g class="ln">${h}</g>`;
  };
  const lines = [0, 2, 4, 6, 8].map((s) => y(s));

  el.innerHTML =
    `<svg height="${height}" aria-hidden="true"><g class="zoom">` +
    `<g class="ln">${lines.map((v) => `<path d="M0 ${v}H3000"/>`).join('')}</g>` +
    '<path class="now"/><g class="track"></g>' +
    `<rect class="cover" width="${CLEF_W}" height="${height}"/>` +
    `<g class="ln">${lines.map((v) => `<path d="M0 ${v}H${CLEF_W}"/>`).join('')}</g>` +
    `<text class="clef" x="4" y="${y(0.2)}" font-size="${half * 8}">𝄞</text>` +
    `<g class="ear"><g class="earled ln"></g><circle r="15"/><text y="5"></text></g></g></svg>`;
  const q = <T extends Element>(s: string): T => el.querySelector<T>(s)!;
  const svg = q<SVGSVGElement>('svg');
  const zoom = q<SVGGElement>('.zoom');
  const track = q<SVGGElement>('.track');
  const ear = q<SVGGElement>('.ear');
  const now = q<SVGPathElement>('.now');

  let notes: PlacedNote[] = [];
  let key = '';
  let anchor = 120;
  let pos = 0;

  function move(x: number, smooth: boolean): void {
    pos = x;
    track.classList.toggle('smooth', smooth);
    track.style.transform = `translateX(${anchor - x}px)`;
  }

  function fit(): void {
    const w = el.clientWidth;
    if (!w) return;
    const k = w < WIDE ? 1 : window.innerHeight < LOW_HEIGHT ? LOW_SCALE : WIDE_SCALE;
    svg.setAttribute('height', String(height * k));
    zoom.setAttribute('transform', `scale(${k})`);
    anchor = CLEF_W + (w / k - CLEF_W) * 0.24;
    now.setAttribute('d', `M${anchor} 4V${height - 4}`);
    move(pos, false);
  }
  new ResizeObserver(fit).observe(el);

  function draw(n: PlacedNote, i: number): string {
    const barline = n.barStart ? `<g class="ln"><path d="M${n.x - 20} ${y(8)}V${y(0)}"/></g>` : '';
    if (!n.hole) return barline + `<g class="n rest" data-i="${i}"><text x="${n.x}" y="${y(4) + 5}">pausa</text></g>`;
    const midi = HOLE_TO_MIDI[n.hole];
    const step = staffStep(midi);
    const v = y(step);
    const word = escapeHtml(n.syllable ?? noteName(midi));
    const lw = Math.min(n.w, 40) - 2;
    return (
      barline + ledgers(step, n.x) +
      `<g class="n ${n.hole.startsWith('-') ? 'draw' : 'blow'}" data-i="${i}">` +
      `<rect class="len" x="${n.x}" y="${v - 4}" width="${n.w - 10}" height="8" rx="4"/>` +
      `<circle class="ring" cx="${n.x}" cy="${v}" r="20"/><circle cx="${n.x}" cy="${v}" r="15"/>` +
      `<text x="${n.x}" y="${v + 5}">${n.hole}</text>` +
      `<rect class="lab" x="${n.x - lw / 2}" y="${v + 21}" width="${lw}" height="19" rx="4"/>` +
      `<text class="syl" x="${n.x}" y="${v + 35}">${word}</text>` +
      `<text class="mk" x="${n.x + 15}" y="${v - 8}"></text></g>`
    );
  }

  return {
    set(bars) {
      const k = JSON.stringify(bars);
      if (k === key) return;
      key = k;
      notes = placeNotes(bars);
      track.innerHTML = notes.map(draw).join('');
    },
    at(step, playing) {
      el.classList.toggle('playing', playing);
      track.querySelectorAll<SVGGElement>('.n').forEach((g) => {
        const i = Number(g.dataset.i);
        g.classList.toggle('past', i < step);
        g.classList.toggle('cur', i === step);
      });
      // ao tocar, quem move é o relógio do áudio
      if (!playing && notes.length) move(notes[Math.min(step, notes.length - 1)].x, true);
    },
    scroll(beats) {
      move(xAt(notes, beats), false);
    },
    mark(i, ok) {
      track.querySelectorAll<SVGGElement>(i === undefined ? '.n' : `.n[data-i="${i}"]`).forEach((g) => {
        g.classList.toggle('hit', ok === true);
        g.classList.toggle('bad', ok === false);
        const mk = g.querySelector('.mk');
        if (mk) mk.textContent = ok === undefined ? '' : ok ? '✓' : '✗';
      });
    },
    heard(midi, right) {
      ear.classList.toggle('on', midi !== null && !right);
      if (midi === null) return;
      const step = Math.max(low, Math.min(top, staffStep(midi)));
      // ao lado da nota da vez, para não cobrir o número dela
      ear.style.transform = `translate(${anchor - 34}px,${y(step)}px)`;
      const hole = holeOf(midi).split(' ')[0];
      ear.querySelector('text')!.textContent = hole === '—' ? noteName(midi) : hole;
      ear.querySelector('.earled')!.innerHTML = ledgers(step, 0);
      for (const p of ear.querySelectorAll<SVGPathElement>('.earled path')) p.style.transform = `translateY(${-y(step)}px)`;
    },
  };
}
