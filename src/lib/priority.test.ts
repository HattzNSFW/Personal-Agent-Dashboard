import { describe, expect, it } from 'vitest'
import { makeBlock } from './factory'
import { comparePriority, priorityOf, sortTodoSlots } from './priority'

describe('priority', () => {
  it('treats level 1 as the default for every checklist', () => {
    const todo = makeBlock('page_1', 'todo', { text: 'Tarefa' })
    expect(priorityOf(todo)).toBe(1)
    expect(priorityOf({ ...todo, priority: 3 })).toBe(3)
  })

  it('sorts higher priority first and uses manual order as a tie-breaker', () => {
    const low = makeBlock('page_1', 'todo', { text: 'Baixa', order: 0 })
    const high = makeBlock('page_1', 'todo', { text: 'Alta', order: 1, priority: 3 })
    const medium = makeBlock('page_1', 'todo', { text: 'Média', order: 2, priority: 2 })
    const otherHigh = makeBlock('page_1', 'todo', { text: 'Outra alta', order: 3, priority: 3 })

    expect([low, high, medium, otherHigh].sort(comparePriority).map((block) => block.text))
      .toEqual(['Alta', 'Outra alta', 'Média', 'Baixa'])
  })

  it('ranks only checklists, keeping other blocks in their slots', () => {
    const blocks = [
      makeBlock('page_1', 'paragraph', { text: 'Introdução', order: 0 }),
      makeBlock('page_1', 'todo', { text: 'Baixa', order: 1 }),
      makeBlock('page_1', 'todo', { text: 'Alta', order: 2, priority: 3 }),
      makeBlock('page_1', 'todo', { text: 'Média', order: 3, priority: 2 }),
      makeBlock('page_1', 'callout', { text: 'Aviso', order: 4 }),
    ]

    expect(sortTodoSlots(blocks).map((block) => `${block.type}:${block.text}`)).toEqual([
      'paragraph:Introdução',
      'todo:Alta',
      'todo:Média',
      'todo:Baixa',
      'callout:Aviso',
    ])
  })
})
