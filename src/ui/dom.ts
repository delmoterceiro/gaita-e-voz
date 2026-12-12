export const $ = <T extends HTMLElement = HTMLElement>(id: string): T => {
  const el = document.getElementById(id);
  if (!el) throw new Error(`#${id} não encontrado`);
  return el as T;
};

export const escapeHtml = (s: string): string =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** Troca o texto de um botão sem apagar o ícone. */
export function setLabel(id: string, text: string, icon?: string): void {
  $(id).querySelector('span')!.textContent = text;
  if (icon) $(id).querySelector('use')!.setAttribute('href', '#i-' + icon);
}
