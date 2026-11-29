import { describe, expect, it } from 'vitest'
import { makeBlock, makePage } from './factory'
import { emptyAnswers } from './setup'
import type { SetupAnswers } from '../types/domain'
import {
  activitySeries, chartData, chartScope, collectEvents, eventsFromRows, manualSeries,
  routineRows, routineSeries, scopedBlocks, spaceSeries, taskSeries, writtenPages,
} from './analytics'

describe('analytics', () => {
  it('counts completed and pending tasks from real blocks', () => {
    const page = makePage({ title: 'Tarefas' })
    const blocks = [
      makeBlock(page.id, 'todo', { checked: true }),
      makeBlock(page.id, 'todo', { checked: false }),
    ]
    expect(taskSeries(blocks)).toEqual([
      { label: 'Concluídas', value: 1, tone: 'success' },
      { label: 'Pendentes', value: 1, tone: 'warning' },
    ])
  })

  it('ignores example blocks until each one is edited', () => {
    const page = makePage({ title: 'Tarefas' })
    const example = makeBlock(page.id, 'todo', { text: 'Exemplo', checked: true, example: true })
    const mine = makeBlock(page.id, 'todo', { text: 'Minha tarefa', checked: true })

    expect(taskSeries([example])).toEqual([
      { label: 'Concluídas', value: 0, tone: 'success' },
      { label: 'Pendentes', value: 0, tone: 'warning' },
    ])
    expect(taskSeries([example, mine])).toEqual([
      { label: 'Concluídas', value: 1, tone: 'success' },
      { label: 'Pendentes', value: 0, tone: 'warning' },
    ])
    expect(spaceSeries([page], [example])[0]).toMatchObject({ label: 'Tarefas', value: 0 })
    expect(spaceSeries([page], [{ ...example, example: false }])[0]).toMatchObject({ value: 1 })
    expect(chartData('tasks', [page], [example], [], page.id)).toEqual([
      { label: 'Concluídas', value: 0, tone: 'success' },
      { label: 'Pendentes', value: 0, tone: 'warning' },
    ])

    const answers: SetupAnswers = { ...emptyAnswers, routines: ['Manhã'] }
    const routineExample = makeBlock(page.id, 'todo', {
      text: 'Café da manhã', checked: true, example: true,
    })
    expect(routineSeries([page], [routineExample], answers, page.id)).toEqual([
      { label: 'Manhã', value: 0, tone: 'accent' },
    ])
    expect(routineSeries([page], [{ ...routineExample, example: false }], answers, page.id)).toEqual([
      { label: 'Manhã', value: 1, tone: 'accent' },
    ])
  })

  it('keeps only written spaces in the dashboard', () => {
    const written = makePage({ title: 'Escrito' })
    const empty = makePage({ title: 'Vazio' })
    const described = makePage({ title: 'Descrito', description: 'Minha nota' })
    const blocks = [
      makeBlock(written.id, 'paragraph', { text: 'Conteúdo real' }),
      makeBlock(empty.id, 'paragraph', { text: 'Exemplo', example: true }),
    ]
    expect(writtenPages([written, empty, described], blocks).map((page) => page.id)).toEqual([
      written.id, described.id,
    ])
    expect(writtenPages([empty], [makeBlock(empty.id, 'table')]).map((page) => page.id)).toEqual([])
  })

  it('attributes child page blocks to their root space', () => {
    const root = makePage({ title: 'Finanças' })
    const child = makePage({ parentId: root.id, title: 'Orçamento' })
    const unrelated = makePage({ title: 'Notas' })
    const blocks = [
      makeBlock(root.id, 'paragraph'),
      makeBlock(child.id, 'todo'),
      makeBlock(unrelated.id, 'paragraph'),
    ]
    const series = spaceSeries([root, child, unrelated], blocks)
    expect(series[0]).toMatchObject({ label: 'Finanças', value: 2 })
    expect(series.find((item) => item.label === 'Notas')).toMatchObject({ value: 1 })
  })

  it('returns one entry per day for the activity series', () => {
    const now = Date.now()
    const page = makePage({ updatedAt: now })
    expect(activitySeries([page], [], 7)).toHaveLength(7)
    expect(activitySeries([], [], 7).every((item) => item.value === 0)).toBe(true)
  })

  it('reads manual values and calendar events', () => {
    expect(manualSeries([['Item', 'Valor'], ['Alimentação', '480'], ['Lazer', '120.5']])).toEqual([
      { label: 'Alimentação', value: 480, tone: 'accent' },
      { label: 'Lazer', value: 120.5, tone: 'success' },
    ])
    expect(eventsFromRows([['2026-12-05', 'Revisão'], ['não é data', 'Ignorar']])).toEqual([
      { date: '2026-12-05', label: 'Revisão' },
    ])
  })

  it('ignores empty and zeroed manual rows', () => {
    expect(manualSeries([['Item', 'Valor'], ['', ''], ['Zerado', '0'], ['Real', '12']])).toEqual([
      { label: 'Real', value: 12, tone: 'warning' },
    ])
  })

  it('collects dated page properties together with manual events', () => {
    const page = makePage({
      title: 'Entrega',
      properties: [{ id: 'prop_1', key: 'Prazo', value: '2026-12-10' }],
    })
    const events = collectEvents([page], [{ date: '2026-12-05', label: 'Revisão' }])
    expect(events).toHaveLength(2)
    expect(events[0]).toMatchObject({ date: '2026-12-05', label: 'Revisão' })
    expect(events[1]).toMatchObject({ date: '2026-12-10', label: 'Entrega', pageId: page.id })
  })

  it('limits chart data to the page space, including its subpages', () => {
    const root = makePage({ title: 'Finanças' })
    const child = makePage({ parentId: root.id, title: 'Orçamento' })
    const unrelated = makePage({ title: 'Notas' })
    const blocks = [
      makeBlock(root.id, 'todo', { checked: true }),
      makeBlock(child.id, 'todo', { checked: true }),
      makeBlock(unrelated.id, 'todo', { checked: true }),
    ]

    expect(chartScope([root, child, unrelated], child.id).rootId).toBe(root.id)
    expect(scopedBlocks([root, child, unrelated], blocks, child.id)).toHaveLength(2)
    expect(chartData('tasks', [root, child, unrelated], blocks, [], child.id)).toEqual([
      { label: 'Concluídas', value: 2, tone: 'success' },
      { label: 'Pendentes', value: 0, tone: 'warning' },
    ])
  })

  it('starts routine charts zeroed and follows completed routine checklists', () => {
    const page = makePage({ title: 'Rotina semanal' })
    const answers: SetupAnswers = { ...emptyAnswers, routines: ['Manhã', 'Noite'] }
    const blocks = [
      makeBlock(page.id, 'todo', { text: 'Café da manhã', checked: false }),
      makeBlock(page.id, 'todo', { text: 'Ler à noite', checked: true }),
    ]

    expect(routineSeries([page], [], answers, page.id)).toEqual([
      { label: 'Manhã', value: 0, tone: 'accent' },
      { label: 'Noite', value: 0, tone: 'success' },
    ])
    expect(routineSeries([page], blocks, answers, page.id)).toEqual([
      { label: 'Manhã', value: 0, tone: 'accent' },
      { label: 'Noite', value: 1, tone: 'success' },
    ])
    expect(routineRows([page], blocks, answers, page.id)).toEqual([
      ['Rotina', 'Concluídas'],
      ['Manhã', '0'],
      ['Noite', '1'],
    ])
    expect(routineRows([page], [], emptyAnswers, page.id)).toEqual([
      ['Rotina', 'Concluídas'],
      ['', ''],
    ])
  })

  it('does not count routines registered in another space', () => {
    const root = makePage({ title: 'Saúde' })
    const child = makePage({ parentId: root.id, title: 'Hábitos' })
    const unrelated = makePage({ title: 'Trabalho' })
    const answers: SetupAnswers = { ...emptyAnswers, routines: ['Manhã'] }
    const blocks = [
      makeBlock(child.id, 'todo', { text: 'Caminhada pela manhã', checked: true }),
      makeBlock(unrelated.id, 'todo', { text: 'Reunião de manhã', checked: true }),
    ]

    expect(chartData('routines', [root, child, unrelated], blocks, [], child.id, answers)).toEqual([
      { label: 'Manhã', value: 1, tone: 'accent' },
    ])
  })
})
