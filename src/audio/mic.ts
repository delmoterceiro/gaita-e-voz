// Microfone ao vivo: getUserMedia → AnalyserNode.
import { getAudioContext } from './context';

export type MicError = 'insecure' | 'denied' | 'notfound' | 'busy' | 'other';

export class Mic {
  private stream: MediaStream | null = null;
  private source: MediaStreamAudioSourceNode | null = null;
  private sink: GainNode | null = null;
  analyser: AnalyserNode | null = null;
  buf: Float32Array<ArrayBuffer> = new Float32Array(2048);

  get live(): boolean {
    return !!this.stream;
  }

  get sampleRate(): number {
    return getAudioContext().sampleRate;
  }

  /** Deve ser chamado direto no clique/toque do usuário. */
  async start(): Promise<void> {
    const ac = getAudioContext(); // antes de qualquer await (exigência do iOS)
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) throw micError('insecure');
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
      });
    } catch (e) {
      const name = (e as DOMException)?.name;
      throw micError(
        name === 'NotAllowedError' || name === 'SecurityError' ? 'denied'
          : name === 'NotFoundError' || name === 'OverconstrainedError' ? 'notfound'
          : name === 'NotReadableError' || name === 'AbortError' ? 'busy'
          : 'other',
      );
    }
    if (ac.state !== 'running') await ac.resume().catch(() => {});
    this.stream = stream;
    this.analyser = ac.createAnalyser();
    this.analyser.fftSize = 2048;
    this.buf = new Float32Array(this.analyser.fftSize);
    this.source = ac.createMediaStreamSource(stream);
    this.source.connect(this.analyser);
    // saída muda: garante que o Safari processe o grafo sem tocar o microfone no alto-falante
    this.sink = ac.createGain();
    this.sink.gain.value = 0;
    this.analyser.connect(this.sink).connect(ac.destination);
    // se o sistema cortar o microfone (ligação, outro app), avisa como parada
    stream.getAudioTracks().forEach((t) => (t.onended = () => this.onEnded?.()));
  }

  /** Lê o bloco de áudio mais recente. */
  read(): Float32Array<ArrayBuffer> {
    this.analyser?.getFloatTimeDomainData(this.buf);
    return this.buf;
  }

  /** Desliga de verdade (some o indicador de microfone do celular). */
  stop(): void {
    this.stream?.getTracks().forEach((t) => t.stop());
    this.source?.disconnect();
    this.analyser?.disconnect();
    this.sink?.disconnect();
    this.stream = this.source = this.analyser = this.sink = null;
  }

  onEnded: (() => void) | null = null;
}

function micError(kind: MicError): Error & { kind: MicError } {
  return Object.assign(new Error(kind), { kind });
}

export const MIC_MESSAGES: Record<MicError, string> = {
  insecure: 'Este navegador não libera o microfone aqui. Abra o app pelo link https ou use "Gravar ou enviar áudio".',
  denied: 'O microfone foi bloqueado. Libere o acesso ao microfone para este site nas configurações do navegador e tente de novo.',
  notfound: 'Nenhum microfone encontrado neste aparelho. Use "Gravar ou enviar áudio".',
  busy: 'O microfone está em uso por outro app. Feche o outro app e tente de novo.',
  other: 'Microfone indisponível aqui. Use "Gravar ou enviar áudio".',
};
