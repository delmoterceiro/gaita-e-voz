// Nota de referência (onda triangular de 1,2 s).
import { getAudioContext } from './context';
import { midiToFreq } from '../detection/pitch';

/** Toca a nota e retorna até quando (performance.now) a detecção deve ignorar o som. */
export function playTone(m: number): number {
  try {
    const ac = getAudioContext();
    const o = ac.createOscillator();
    const g = ac.createGain();
    o.type = 'triangle';
    o.frequency.value = midiToFreq(m);
    const n = ac.currentTime;
    g.gain.setValueAtTime(0, n);
    g.gain.linearRampToValueAtTime(0.3, n + 0.05);
    g.gain.linearRampToValueAtTime(0, n + 1.2);
    o.connect(g).connect(ac.destination);
    o.start(n);
    o.stop(n + 1.25);
    return performance.now() + 1500;
  } catch {
    return 0;
  }
}
