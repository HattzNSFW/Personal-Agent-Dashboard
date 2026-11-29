/** Normalização compartilhada entre o agente, a agenda e a memória local. */
export function normalizeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}

export function tidy(value: string): string {
  return value
    .replace(/^[\s:,;.>-]+/, '')
    .replace(/\s+(por favor|por gentileza|pf|obrigado|obrigada|agora)$/i, '')
    .replace(/[\s,;:.!?]+$/, '')
    .replace(/^(de|da|do|para|chamada|chamado|intitulada|intitulado|com nome)(?:\s+|$)/i, '')
    .replace(/\s{2,}/g, ' ')
    .trim()
}

export function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}
