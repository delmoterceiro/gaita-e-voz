// Toca os exemplos da Teoria: notas com volume, timbre, pausa e batida.
import { getAudioContext } from './context';
import { midiToFreq } from '../detection/pitch';
import type { Example } from '../theory/chapters';

export class ExamplePlayer {
  private nodes: OscillatorNode[] = [];
  private timers: number[] = [];
  private onEnd: (() => void) | null = null;

  get playing(): boolean {
    return !!this.onEnd;
  }

  play(ex: Example, onNote: (midi: number | null) => void, onEnd: () => void): void {
    this.stop();
    this.onEnd = onEnd;
    const ac = getAudioContext();
    const spb = 60 / (ex.bpm ?? 60);
    const t0 = ac.currentTime + 0.1;
    let at = 0;
    for (const n of ex.notes) {
      if (n.midi !== null) this.tone(ac, n.wave ?? 'triangle', midiToFreq(n.midi), t0 + at * spb, n.beats * spb * 0.85, n.vol ?? 0.3);
      this.timers.push(window.setTimeout(() => onNote(n.midi), (0.1 + at * spb) * 1000));
      at += n.beats;
    }
    if (ex.click) for (let b = 0; b < at; b++) this.tone(ac, 'square', b % 4 ? 900 : 1300, t0 + b * spb, 0.05, 0.06);
    this.timers.push(window.setTimeout(() => this.stop(), (0.2 + at * spb) * 1000));
  }

  stop(): void {
    this.timers.forEach(clearTimeout);
    for (const o of this.nodes) {
      try {
        o.stop();
      } catch {
        /* já parou */
      }
      o.disconnect();
    }
    this.timers = [];
    this.nodes = [];
    const end = this.onEnd;
    this.onEnd = null;
    end?.();
  }

  private tone(ac: AudioContext, wave: OscillatorType, freq: number, at: number, dur: number, vol: number): void {
    const o = ac.createOscillator();
    const g = ac.createGain();
    const edge = Math.min(0.03, dur / 3);
    o.type = wave;
    o.frequency.value = freq;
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
