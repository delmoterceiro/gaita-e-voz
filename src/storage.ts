// Progresso salvo no aparelho (localStorage), sem login.

const KEY = 'gaitavoz-v1';

export interface Progress {
  /** Melhor tempo (s) por id de lição. */
  best: Record<string, number>;
  /** Lições concluídas no total. */
  sessions?: number;
  /** Acertos (0 a 3) por id de lição. */
  hits: Record<string, number>;
  /** Item do curso em que o aluno parou. */
  last?: string;
  /** Música escolhida e etapa em que parou, por música. */
  song?: string;
  /** Último capítulo de teoria aberto. */
  theory?: string;
  at: Record<string, string>;
  /** Já passou pelos primeiros passos. */
  guide?: boolean;
}

/** Só quem nunca usou o app vê o tutorial sozinho; chamar antes de gravar qualquer coisa. */
export function needsGuide(p: Progress): boolean {
  p.guide ??= !!p.last || Object.keys(p.best).length > 0;
  return !p.guide;
}

export function loadProgress(storage: Storage | undefined = globalThis.localStorage): Progress {
  let p: Partial<Progress> = {};
  try {
    p = JSON.parse(storage?.getItem(KEY) || '{}');
  } catch {
    /* dados corrompidos: começa do zero */
  }
  return { ...p, best: p.best || {}, hits: p.hits || {}, at: p.at || {} };
}

export function saveProgress(p: Progress, storage: Storage | undefined = globalThis.localStorage): void {
  try {
    storage?.setItem(KEY, JSON.stringify(p));
  } catch {
    /* armazenamento cheio ou bloqueado */
  }
}

/** Registra uma lição concluída. Retorna o recorde anterior (se havia). */
export function recordLesson(p: Progress, id: string, seconds: number): number | undefined {
  const old = p.best[id];
  if (!old || seconds < old) p.best[id] = seconds;
  p.sessions = (p.sessions || 0) + 1;
  return old;
}

/** Pede ao navegador para não apagar os dados do app (PWA instalado). */
export async function requestPersistentStorage(): Promise<void> {
  try {
    if (navigator.storage?.persist && !(await navigator.storage.persisted())) await navigator.storage.persist();
  } catch {
    /* sem suporte */
  }
}
