import type { Block, Priority } from '../types/domain'

export const PRIORITY_LEVELS: readonly Priority[] = [1, 2, 3]

export const PRIORITY_LABELS: Record<Priority, string> = {
  1: 'Baixa · padrão',
  2: 'Média',
  3: 'Alta',
}

export const PRIORITY_COLORS: Record<Priority, string> = {
  1: 'var(--text-tertiary)',
  2: 'var(--warning)',
  3: 'var(--danger)',
}

export function priorityOf(block: Block): Priority {
  return block.priority ?? 1
}

/** Maior prioridade primeiro; ordem manual desempata. */
export function comparePriority(a: Block, b: Block): number {
  return priorityOf(b) - priorityOf(a) || a.order - b.order
}

/**
 * Reordena só os checklists da página, mantendo os outros blocos nas posições
 * em que estão. Cada tarefa sobe conforme sua prioridade.
 */
export function sortTodoSlots(blocks: Block[]): Block[] {
  const ordered = [...blocks].sort((a, b) => a.order - b.order)
  const slots = ordered.flatMap((block, index) => block.type === 'todo' ? [index] : [])
  if (!slots.length) return ordered

  const ranked = slots.map((index) => ordered[index]).sort(comparePriority)
  return ordered.map((block, index) => {
    const slot = slots.indexOf(index)
    return slot < 0 ? block : ranked[slot]
  })
}
