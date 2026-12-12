// Um único AudioContext para o app inteiro.
// No iPhone ele precisa ser criado/retomado dentro do toque do usuário.

type AudioCtor = typeof AudioContext;
let ctx: AudioContext | null = null;

export function getAudioContext(): AudioContext {
  if (!ctx) {
    const Ctor: AudioCtor = window.AudioContext || (window as unknown as { webkitAudioContext: AudioCtor }).webkitAudioContext;
    ctx = new Ctor();
  }
  // não espera: no Safari o resume precisa ser chamado de forma síncrona no gesto
  if (ctx.state !== 'running') void ctx.resume().catch(() => {});
  return ctx;
}

// iOS suspende o áudio ao trocar de app ou bloquear a tela: retoma ao voltar.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && ctx && ctx.state !== 'running') void ctx.resume().catch(() => {});
});
