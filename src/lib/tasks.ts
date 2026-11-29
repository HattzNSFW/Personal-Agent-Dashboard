import type { AISuggestion, Block, ID, Page } from '../types/domain'
import { scopedPages } from './analytics'
import { makeBlock, makePage } from './factory'
import { createId } from './id'
import { nextBlockOrder, nextSiblingOrder } from './templates'

export interface TaskCompletionPlan {
  /** Checklist original, marcado como concluído e contado nas estatísticas. */
  source: Block
  /** Cópia em “Concluídas”; nula quando a tarefa já estava nessa página. */
  copy: Block | null
  /** Página “Concluídas” criada quando ainda não existia no espaço. */
  newPage: Page | null
  /** Sugestões da IA após remover as obsoletas para este bloco. */
  suggestions: AISuggestion[]
}

function normalizeTitle(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('pt-BR')
    .trim()
}

/**
 * Concluir uma tarefa copia o checklist para a página “Concluídas” do mesmo
 * espaço e sugere (com confirmação) remover o original. Nada é apagado aqui:
 * a sugestão só é resolvida quando o usuário decide.
 */
export function planTaskCompletion(
  pages: Page[],
  blocks: Block[],
  suggestions: AISuggestion[],
  id: ID,
  now = Date.now(),
): TaskCompletionPlan | null {
  const block = blocks.find((entry) => entry.id === id && entry.type === 'todo')
  if (!block || block.checked) return null

  const sourcePage = pages.find((page) => page.id === block.pageId) ?? null
  const kept = suggestions.filter((item) => item.blockId !== block.id)
  const source: Block = { ...block, checked: true, example: false, updatedAt: now }
  const destinationInScope = scopedPages(pages, block.pageId)
    .find((page) => normalizeTitle(page.title) === 'concluidas')

  if (destinationInScope?.id === block.pageId) {
    return { source, copy: null, newPage: null, suggestions: kept }
  }

  let destination = destinationInScope ?? null
  let newPage: Page | null = null
  if (!destination) {
    const parentId = sourcePage?.parentId ?? null
    destination = makePage({
      parentId,
      title: 'Concluídas',
      icon: '🎉',
      order: nextSiblingOrder(pages, parentId),
      createdAt: now,
      updatedAt: now,
    })
    newPage = destination
  }

  const copy = makeBlock(destination.id, 'todo', {
    text: block.text,
    checked: true,
    priority: block.priority ?? 1,
    rows: block.rows,
    caption: block.caption,
    language: block.language,
    url: block.url,
    tone: block.tone,
    assetId: block.assetId,
    order: nextBlockOrder(blocks, destination.id),
    example: false,
    createdAt: now,
    updatedAt: now,
  })

  return {
    source,
    copy,
    newPage,
    suggestions: [
      {
        id: createId('ai-suggestion'),
        kind: 'delete-completed-source',
        blockId: source.id,
        sourcePageId: sourcePage?.id ?? block.pageId,
        destinationPageId: destination.id,
        text: block.text,
        createdAt: now,
      },
      ...kept,
    ],
  }
}
