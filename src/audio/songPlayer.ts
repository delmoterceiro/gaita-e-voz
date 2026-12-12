// Toca a canção e/ou marca o pulso, usando o relógio do áudio.
import { getAudioContext } from './context';
import { midiToFreq } from '../detection/pitch';
import { HOLE_TO_MIDI } from '../harmonica/harmonica';
import { BEATS_PER_BAR, COUNT_IN, positionAt, type Song, type SongPosition } from '../lessons/course';

export class SongPlayer {
  private raf = 0;
  private nodes: OscillatorNode[] = [];
  private onEnd: ((ended: boolean) => void) | null = null;

  get playing(): boolean {
    return !!this.onEnd;
  }

  /** `onPos` recebe também as batidas desde a primeira nota (negativo durante a contagem). */
  play(song: Pick<Song, 'bars'>, bpm: number, opt: { melody: boolean; click: boolean; countIn: boolean }, onPos: (p: SongPosition, beats: number) => void, onEnd: (ended: boolean) => void): void {
    this.stop();
    this.onEnd = onEnd;
    const ac = getAudioContext();
    const spb = 60 / bpm;
    const t0 = ac.currentTime + 0.15;
    const notes = song.bars.flat();
    const countIn = opt.countIn ? COUNT_IN : 0;
    const total = countIn + notes.reduce((a, n) => a + n.beats, 0);
    if (opt.melody) {
      let at = countIn;
      for (const n of notes) {
        if (n.hole) this.note(ac, 'triangle', midiToFreq(HOLE_TO_MIDI[n.hole]), t0 + at * spb, n.beats * spb * 0.88, 0.3);
        at += n.beats;
      }
    }
    if (opt.click) for (let b = 0; b < total; b++) this.note(ac, 'square', b % BEATS_PER_BAR ? 900 : 1300, t0 + b * spb, 0.05, 0.08);
    const tick = (): void => {
      const beats = Math.max(0, (ac.currentTime - t0) / spb);
      const p = positionAt(song, beats, countIn);
      if (!p) return this.stop(true);
      onPos(p, beats - countIn);
      this.raf = requestAnimationFrame(tick);
    };
    tick();
  }

  /** `ended`: tocou até o fim (false = interrompido). */
  stop(ended = false): void {
    cancelAnimationFrame(this.raf);
    for (const o of this.nodes) {
      try {
        o.stop();
      } catch {
        /* já parou */
      }
      o.disconnect();
    }
    this.nodes = [];
    const end = this.onEnd;
    this.onEnd = null;
    end?.(ended);
  }

  private note(ac: AudioContext, type: OscillatorType, freq: number, at: number, dur: number, vol: number): void {
    const o = ac.createOscillator();
    const g = ac.createGain();
    o.type = type;
    o.frequency.value = freq;
    const edge = Math.min(0.03, dur / 3);
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(vol, at + edge);
    g.gain.setValueAtTime(vol, at + dur - edge);
    g.gain.linearRampToValueAtTime(0, at + dur);
    o.connect(g).connect(ac.destination);
    o.start(at);
    o.stop(at + dur);
    this.nodes.push(o);
  }
}
