import { describe, expect, it } from 'vitest'
import type { AISuggestion } from '../types/domain'
import { makeBlock, makePage } from './factory'
import { planTaskCompletion } from './tasks'

const root = makePage({ id: 'page_root', title: 'Tarefas', order: 0 })
const todoPage = makePage({ id: 'page_todo', parentId: root.id, title: 'Para fazer', order: 0 })
const donePage = makePage({ id: 'page_done', parentId: root.id, title: 'Concluídas', order: 1 })
const pages = [root, todoPage, donePage]

const stale: AISuggestion = {
  id: 'ai_stale',
  kind: 'delete-completed-source',
  blockId: 'block_other',
  sourcePageId: todoPage.id,
  destinationPageId: donePage.id,
  text: 'Outra tarefa',
  createdAt: 1,
}

describe('planTaskCompletion', () => {
  it('copies the checklist to the space’s Concluídas page and suggests deleting the source', () => {
    const task = makeBlock(todoPage.id, 'todo', {
      id: 'block_task', text: 'Enviar relatório', priority: 2, example: true, order: 0,
    })
    const plan = planTaskCompletion(pages, [task], [stale], task.id, 1000)

    expect(plan).not.toBeNull()
    expect(plan!.source).toMatchObject({ checked: true, example: false, priority: 2 })
    expect(plan!.copy).toMatchObject({
      pageId: donePage.id, text: 'Enviar relatório', checked: true, priority: 2, example: false,
    })
    expect(plan!.copy!.id).not.toBe(task.id)
    expect(plan!.newPage).toBeNull()
    expect(plan!.suggestions).toHaveLength(2)
    expect(plan!.suggestions[0]).toMatchObject({
      kind: 'delete-completed-source',
      blockId: task.id,
      sourcePageId: todoPage.id,
      destinationPageId: donePage.id,
    })
    expect(plan!.suggestions[1]).toEqual(stale)
  })

  it('creates a Concluídas page inside the same space when it does not exist', () => {
    const task = makeBlock(todoPage.id, 'todo', { id: 'block_task', text: 'Estudar', order: 0 })
    const plan = planTaskCompletion([root, todoPage], [task], [], task.id, 1000)

    expect(plan!.newPage).toMatchObject({
      parentId: root.id, title: 'Concluídas', icon: '🎉', order: 1,
    })
    expect(plan!.copy?.pageId).toBe(plan!.newPage?.id)
    expect(plan!.suggestions[0].destinationPageId).toBe(plan!.newPage?.id)
  })

  it('does not copy or suggest when the task already lives in Concluídas', () => {
    const task = makeBlock(donePage.id, 'todo', { id: 'block_done', text: 'Já feita', order: 0 })
    const ownSuggestion = { ...stale, id: 'ai_own', blockId: task.id }
    const plan = planTaskCompletion(pages, [task], [stale, ownSuggestion], task.id, 1000)

    expect(plan).toMatchObject({ source: { checked: true }, copy: null, newPage: null })
    expect(plan!.suggestions).toEqual([stale])
  })

  it('ignores blocks that are not pending checklists', () => {
    const done = makeBlock(todoPage.id, 'todo', { id: 'block_done', text: 'Feita', checked: true })
    const paragraph = makeBlock(todoPage.id, 'paragraph', { id: 'block_text', text: 'Texto' })
    expect(planTaskCompletion(pages, [done], [], done.id)).toBeNull()
    expect(planTaskCompletion(pages, [paragraph], [], paragraph.id)).toBeNull()
    expect(planTaskCompletion(pages, [done], [], 'missing')).toBeNull()
  })
})
