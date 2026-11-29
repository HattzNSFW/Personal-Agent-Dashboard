import { describe, expect, it } from 'vitest'
import { emptyAnswers } from './setup'
import { inferExampleStatus } from './presets'
import { generatePlan, materializePlan, scoreTemplate, TEMPLATES } from './templates'
import { makeBlock } from './factory'
import type { SetupAnswers } from '../types/domain'

const answers = (partial: Partial<SetupAnswers>): SetupAnswers => ({ ...emptyAnswers, ...partial })

describe('templates', () => {
  it('generates a neutral plan when setup is skipped', () => {
    const plan = generatePlan(null)
    expect(plan.length).toBeGreaterThan(0)
    expect(plan.filter((item) => item.selected)).toHaveLength(1)
    expect(plan[0].templateKey).toBe('notes')
  })

  it('scores templates from the answers keywords', () => {
    const studies = TEMPLATES.find((template) => template.key === 'studies')!
    const finance = TEMPLATES.find((template) => template.key === 'finance')!
    const userAnswers = answers({ organize: ['Estudos'], goals: ['Aprender algo novo'] })
    expect(scoreTemplate(studies, userAnswers)).toBeGreaterThan(scoreTemplate(finance, userAnswers))
  })

  it('marks in the preview only the spaces chosen in the questionnaire', () => {
    const userAnswers = answers({
      organize: ['Finanças'],
      goals: ['Organizar a rotina'],
      routines: ['Trabalho ou estudo'],
      style: ['Projetos'],
      tracking: ['Hábitos', 'Tarefas'],
      metrics: ['Tarefas concluídas'],
      detail: 1,
    })
    const plan = generatePlan(userAnswers)
    expect(plan.filter((item) => item.selected).map((item) => item.templateKey)).toEqual(['finance'])
    expect(plan.find((item) => item.templateKey === 'projects')?.selected).toBe(false)
    expect(plan.find((item) => item.templateKey === 'finance')?.selected).toBe(true)
  })

  it('keeps every chosen space marked even at the lowest detail level', () => {
    const plan = generatePlan(answers({ organize: ['Estudos', 'Finanças'], detail: 1 }))
    expect(plan.filter((item) => item.selected).map((item) => item.templateKey)).toEqual(['studies', 'finance'])
  })

  it('falls back to keyword scores when no space was chosen directly', () => {
    const plan = generatePlan(answers({ tracking: ['Tarefas'], detail: 3 }))
    expect(plan.find((item) => item.templateKey === 'tasks')?.selected).toBe(true)
  })

  it('scales children and presets with the detail level', () => {
    const simpleAnswers = answers({ organize: ['Estudos'], detail: 1 })
    const defaultAnswers = answers({ organize: ['Estudos'] })
    const detailedAnswers = answers({ organize: ['Estudos'], detail: 5 })
    const simple = generatePlan(simpleAnswers).find((item) => item.templateKey === 'studies')!
    const standard = generatePlan(defaultAnswers).find((item) => item.templateKey === 'studies')!
    const detailed = generatePlan(detailedAnswers).find((item) => item.templateKey === 'studies')!
    expect(defaultAnswers.detail).toBe(3)
    expect(standard.children.length).toBeGreaterThan(simple.children.length)
    expect(detailed.children.length).toBeGreaterThan(standard.children.length)

    const simpleBlocks = materializePlan(generatePlan(simpleAnswers), 1).blocks
    const detailedBlocks = materializePlan(generatePlan(detailedAnswers), 5).blocks
    expect(detailedBlocks.length).toBeGreaterThan(simpleBlocks.length)
  })

  it('adds charts from level 3 and calendars from level 4 in data templates', () => {
    const blocksAt = (level: 2 | 3 | 4 | 5) => materializePlan(
      generatePlan(answers({ organize: ['Finanças'], detail: level })),
      level,
    ).blocks

    expect(blocksAt(2).some((block) => block.type === 'chart')).toBe(false)
    expect(blocksAt(3).some((block) => block.type === 'chart')).toBe(true)
    expect(blocksAt(3).some((block) => block.type === 'calendar')).toBe(false)
    expect(blocksAt(4).some((block) => block.type === 'calendar')).toBe(true)
    expect(blocksAt(5).filter((block) => block.type === 'chart' || block.type === 'calendar').length)
      .toBeGreaterThan(blocksAt(3).filter((block) => block.type === 'chart' || block.type === 'calendar').length)
    expect(blocksAt(5).some((block) => block.type === 'chart' && block.caption === 'manual')).toBe(true)
  })

  it('starts chart and calendar data empty instead of inventing values', () => {
    const blocks = materializePlan(
      generatePlan(answers({ organize: ['Finanças'], detail: 5 })),
      5,
    ).blocks
    const manual = blocks.filter((block) => block.type === 'chart' && block.caption === 'manual')
    const calendars = blocks.filter((block) => block.type === 'calendar')

    expect(manual.length).toBeGreaterThan(0)
    expect(calendars.length).toBeGreaterThan(0)
    expect(manual.every((block) => (block.rows ?? []).slice(1).every((row) => !row[1]))).toBe(true)
    expect(calendars.every((block) => (block.rows ?? []).length === 0)).toBe(true)
  })

  it('starts local routine charts zeroed for routine spaces', () => {
    const blocks = materializePlan(
      generatePlan(answers({ organize: ['Saúde'], detail: 5 })),
      5,
    ).blocks
    const routines = blocks.filter((block) => block.type === 'chart' && block.caption === 'routines')
    expect(routines.length).toBeGreaterThan(0)
    expect(routines.every((block) => (block.rows ?? []).slice(1).every((row) => !row[1]))).toBe(true)
  })

  it('materializes presets only for selected pages with valid hierarchy', () => {
    const plan = generatePlan(null)
    plan[0].selected = true
    plan[0].children[0].selected = true
    plan[0].children[1].selected = false
    const { pages, blocks } = materializePlan(plan)
    expect(pages).toHaveLength(2)
    expect(pages[1].parentId).toBe(pages[0].id)
    expect(blocks.length).toBeGreaterThan(pages.length)
    expect(blocks.every((block) => pages.some((page) => page.id === block.pageId))).toBe(true)
    expect(blocks.some((block) => block.pageId === pages[0].id)).toBe(true)
    expect(blocks.some((block) => block.pageId === pages[1].id)).toBe(true)
    expect(blocks.every((block) => block.example === true)).toBe(true)
  })

  it('infers untouched legacy preset blocks as examples', () => {
    const presetText = 'Um espaço neutro para pensar, registrar e voltar depois.'
    const untouched = makeBlock('page_1', 'paragraph', {
      text: presetText, createdAt: 100, updatedAt: 100,
    })
    expect(inferExampleStatus(untouched)).toBe(true)
    expect(inferExampleStatus({ ...untouched, updatedAt: 101 })).toBe(false)
    expect(inferExampleStatus({ ...untouched, text: 'Minha anotação' })).toBe(false)
  })
})
