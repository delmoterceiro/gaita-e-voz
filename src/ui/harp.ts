// Diagrama dos 10 furos da gaita.
import { BLOW, DRAW, noteName } from '../harmonica/harmonica';
import { $ } from './dom';

let cells: HTMLElement[] = [];

export function buildHarp(): void {
  $('blow').innerHTML = BLOW.map((m) => `<div class="cell" data-m="${m}">${noteName(m)}</div>`).join('');
  $('nums').innerHTML = BLOW.map((_, i) => `<div class="num">${i + 1}</div>`).join('');
  $('draw').innerHTML = DRAW.map((m) => `<div class="cell" data-m="${m}">${noteName(m)}</div>`).join('');
  cells = [...document.querySelectorAll<HTMLElement>('.cell')];
}

/** Acende o furo tocado (`on`) e marca o furo-alvo (`tgt`). */
export function highlightHarp(on: number | null, tgt: number | null): void {
  for (const c of cells) {
    const m = Number(c.dataset.m);
    c.classList.toggle('on', m === on);
    c.classList.toggle('tgt', m === tgt);
  }
}
