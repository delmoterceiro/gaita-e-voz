# Gaita e voz

PWA de estudo de gaita diatônica em Dó e canto, para iniciantes. Uso pessoal, sem login; o progresso fica salvo no aparelho.

**App:** https://delmoterceiro.github.io/gaita-e-voz/

## Estrutura

```
src/
  detection/   yin.ts (YIN), pitch.ts (Hz ↔ nota, mediana), analyze.ts (gravação → notas)
  harmonica/   harmonica.ts (furos da gaita em Dó, bends, nomes das notas)
  lessons/     lessons.ts (lições e progresso, sem DOM)
  singing/     singing.ts (modo canto, sem DOM)
  audio/       context.ts, mic.ts (microfone ao vivo), tone.ts (nota de referência)
  ui/          app.ts (liga tudo à página), harp.ts (diagrama), dom.ts
  storage.ts   progresso no localStorage
tests/         testes com áudio sintético (Vitest)
prototipo/     protótipo original, para referência
```

## Comandos

```
npm install
npm run dev      # servidor local (abre também na rede: teste no celular pelo IP)
npm test         # testes automáticos
npm run build    # gera dist/
npm run icons    # regenera os ícones a partir de public/favicon.svg
```

Cada push na branch `main` roda os testes e publica no GitHub Pages.

Obs.: no celular o microfone só funciona em HTTPS (o link do GitHub Pages) ou em localhost.
