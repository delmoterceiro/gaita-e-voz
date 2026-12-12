// Etiquetas das notas na tela.
import { HOLE_TO_MIDI, noteName } from '../harmonica/harmonica';
import type { SongNote } from '../lessons/course';
import { escapeHtml } from './dom';

// meia batida ficaria estreita demais para a sílaba: compensa na nota pontuada
const chipBeats = (b: number): number => (b === 0.5 ? 0.7 : b === 1.5 ? 1.3 : b);

/** Furo, nome da nota e sílaba; largura proporcional às batidas. */
export function noteChip(n: SongNote, cls: string): string {
  const name = n.hole ? noteName(HOLE_TO_MIDI[n.hole]) : '';
  const word = n.syllable ? `<i>${escapeHtml(n.syllable)}</i>` : '';
  return `<span class="chip note ${!n.hole ? '' : n.hole.startsWith('-') ? 'draw' : 'blow'} ${cls}" style="--b:${chipBeats(n.beats)}"><b>${n.hole || '·'}</b>${name ? `<small>${name}</small>` : ''}${word}</span>`;
}
