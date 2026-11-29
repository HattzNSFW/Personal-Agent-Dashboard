import type { Block, DetailLevel, ID, Page, SetupAnswers, WorkspacePlanItem } from '../types/domain'
import { makeBlock, makePage } from './factory'
import { createId } from './id'
import { presetForChild, presetForOverview } from './presets'
import { DEFAULT_DETAIL } from './setup'

export interface TemplateChild {
  title: string
  icon: string
  hint: string
}

export interface WorkspaceTemplate {
  key: string
  label: string
  description: string
  icon: string
  keywords: string[]
  children: TemplateChild[]
  detailedChildren: TemplateChild[]
}

/**
 * Templates are data, not hard-coded pages. Every generated page comes from one
 * of these definitions, so new templates can be added without touching the UI.
 */
export const TEMPLATES: WorkspaceTemplate[] = [
  {
    key: 'notes',
    label: 'Notas e ideias',
    description: 'Um espaço neutro para pensar, registrar e voltar depois.',
    icon: '✍️',
    keywords: ['notas', 'ideias', 'escrita', 'diário', 'geral', 'outro'],
    children: [
      { title: 'Notas rápidas', icon: '📝', hint: 'Capture ideias sem precisar organizar nada antes.' },
      { title: 'Referências', icon: '🔖', hint: 'Guarde links, livros e materiais que deseja revisitar.' },
    ],
    detailedChildren: [
      { title: 'Diário', icon: '🗓️', hint: 'Registre o que aconteceu e como você se sentiu.' },
    ],
  },
  {
    key: 'tasks',
    label: 'Tarefas',
    description: 'Listas de verificação organizadas por contexto.',
    icon: '✅',
    keywords: ['tarefas', 'afazeres', 'organizar', 'atividades', 'todo'],
    children: [
      { title: 'Para fazer', icon: '📌', hint: 'Use blocos de checklist para acompanhar cada item.' },
      { title: 'Concluídas', icon: '🎉', hint: 'Registre o que já foi finalizado.' },
    ],
    detailedChildren: [
      { title: 'Prioridades', icon: '🎯', hint: 'Separe o que realmente importa nesta semana.' },
    ],
  },
  {
    key: 'projects',
    label: 'Projetos',
    description: 'Projetos, etapas e prazos em um só lugar.',
    icon: '🧩',
    keywords: ['projetos', 'planejamento', 'prazos', 'trabalho', 'entregas'],
    children: [
      { title: 'Projetos ativos', icon: '🚀', hint: 'Descreva o objetivo de cada projeto e seu próximo passo.' },
      { title: 'Planejamento', icon: '🗺️', hint: 'Divida grandes entregas em etapas menores.' },
    ],
    detailedChildren: [
      { title: 'Arquivo', icon: '📦', hint: 'Projetos encerrados, mantidos para consulta.' },
    ],
  },
  {
    key: 'studies',
    label: 'Estudos',
    description: 'Disciplinas, matérias, tarefas e revisões.',
    icon: '📚',
    keywords: ['estudos', 'estudar', 'disciplinas', 'matérias', 'revisões', 'escola', 'faculdade', 'concursos'],
    children: [
      { title: 'Disciplinas', icon: '📖', hint: 'Liste as disciplinas e matérias que deseja acompanhar.' },
      { title: 'Tarefas de estudo', icon: '✏️', hint: 'Anote leituras, exercícios e entregas.' },
    ],
    detailedChildren: [
      { title: 'Revisões', icon: '🔁', hint: 'Monte um calendário de revisões por matéria.' },
      { title: 'Banco de questões', icon: '🧠', hint: 'Registre questões e pontos que precisam de atenção.' },
    ],
  },
  {
    key: 'finance',
    label: 'Finanças',
    description: 'Receitas, despesas, orçamento e acompanhamento.',
    icon: '💼',
    keywords: ['finanças', 'dinheiro', 'receitas', 'despesas', 'orçamento', 'gastos'],
    children: [
      { title: 'Receitas e despesas', icon: '💳', hint: 'Registre entradas e saídas com datas e valores.' },
      { title: 'Orçamento', icon: '🧮', hint: 'Defina limites por categoria.' },
    ],
    detailedChildren: [
      { title: 'Metas financeiras', icon: '🏦', hint: 'Acompanhe objetivos de curto e longo prazo.' },
    ],
  },
  {
    key: 'health',
    label: 'Saúde',
    description: 'Hábitos, registros pessoais e bem-estar.',
    icon: '🌿',
    keywords: ['saúde', 'hábitos', 'exercício', 'sono', 'alimentação', 'bem-estar'],
    children: [
      { title: 'Hábitos', icon: '🔄', hint: 'Acompanhe rotinas com listas de verificação.' },
      { title: 'Registros', icon: '🩺', hint: 'Anote observações importantes sobre seu bem-estar.' },
    ],
    detailedChildren: [
      { title: 'Rotina semanal', icon: '🗓️', hint: 'Planeje uma rotina simples por semana.' },
    ],
  },
  {
    key: 'work',
    label: 'Trabalho',
    description: 'Atividades, compromissos e acompanhamento profissional.',
    icon: '💼',
    keywords: ['trabalho', 'carreira', 'compromissos', 'reuniões', 'clientes'],
    children: [
      { title: 'Atividades', icon: '🧾', hint: 'Liste tarefas profissionais e seus responsáveis.' },
      { title: 'Compromissos', icon: '📅', hint: 'Registre reuniões e prazos.' },
    ],
    detailedChildren: [
      { title: 'Carreira', icon: '📈', hint: 'Acompanhe aprendizados e objetivos profissionais.' },
    ],
  },
  {
    key: 'languages',
    label: 'Idiomas',
    description: 'Vocabulário, prática e acompanhamento de aprendizado.',
    icon: '🗣️',
    keywords: ['idiomas', 'línguas', 'vocabulário', 'inglês', 'espanhol', 'aprendizado'],
    children: [
      { title: 'Vocabulário', icon: '🔤', hint: 'Colete palavras e expressões novas.' },
      { title: 'Prática', icon: '🎧', hint: 'Registre sessões de escuta, leitura e conversação.' },
    ],
    detailedChildren: [
      { title: 'Progresso', icon: '📊', hint: 'Defina marcos de aprendizado.' },
    ],
  },
  {
    key: 'calendar',
    label: 'Calendário',
    description: 'Compromissos e datas importantes em um espaço único.',
    icon: '📆',
    keywords: ['calendário', 'agenda', 'compromissos', 'datas', 'eventos'],
    children: [
      { title: 'Agenda', icon: '🗓️', hint: 'Anote compromissos com data e contexto.' },
      { title: 'Datas importantes', icon: '🎂', hint: 'Registre aniversários e marcos.' },
    ],
    detailedChildren: [],
  },
]

const OFFERED_BY_LEVEL: Record<DetailLevel, number> = { 1: 3, 2: 4, 3: 5, 4: 7, 5: 9 }
const CHILDREN_BY_LEVEL: Record<DetailLevel, number> = { 1: 1, 2: 1, 3: 2, 4: 3, 5: 99 }

export function childrenForTemplate(template: WorkspaceTemplate, level: DetailLevel): TemplateChild[] {
  const all = [...template.children, ...template.detailedChildren]
  return all.slice(0, Math.min(CHILDREN_BY_LEVEL[level], all.length))
}

function allAnswers(answers: SetupAnswers | null): string[] {
  if (!answers) return []
  return [
    ...answers.organize,
    ...answers.goals,
    ...answers.routines,
    ...answers.style,
    ...answers.tracking,
    ...answers.metrics,
    ...Object.values(answers.notes).filter(Boolean),
  ].map((value) => value.toLocaleLowerCase('pt-BR'))
}

export function scoreTemplate(template: WorkspaceTemplate, answers: SetupAnswers | null): number {
  const values = allAnswers(answers)
  let score = 0
  for (const value of values) {
    for (const keyword of template.keywords) {
      if (value.includes(keyword) || keyword.includes(value)) score += 1
    }
  }
  if (template.key === 'tasks' && answers?.tracking.length) score += 2
  if (template.key === 'calendar' && answers?.routines.length) score += 1
  return score
}

/** Respostas abertas e "Vida pessoal" não têm modelo próprio: viram notas. */
const ORGANIZE_FALLBACK: Record<string, string> = {
  'vida pessoal': 'notes',
  outro: 'notes',
}

/** Só a pergunta "O que você deseja organizar?" define o que vem marcado na prévia. */
function templateKeyForAnswer(value: string): string | null {
  const normalized = value.trim().toLocaleLowerCase('pt-BR')
  if (ORGANIZE_FALLBACK[normalized]) return ORGANIZE_FALLBACK[normalized]

  const byLabel = TEMPLATES.find((template) => template.label.toLocaleLowerCase('pt-BR') === normalized)
  if (byLabel) return byLabel.key
  const byKey = TEMPLATES.find((template) => template.key === normalized)
  if (byKey) return byKey.key
  const byKeyword = TEMPLATES.find((template) => template.keywords.includes(normalized))
  return byKeyword?.key ?? null
}

export function generatePlan(answers: SetupAnswers | null): WorkspacePlanItem[] {
  const level = answers?.detail ?? DEFAULT_DETAIL
  const chosen = new Set(
    (answers?.organize ?? [])
      .map(templateKeyForAnswer)
      .filter((key): key is string => Boolean(key)),
  )

  const ranked = TEMPLATES.map((template) => ({
    template,
    score: scoreTemplate(template, answers),
    chosen: chosen.has(template.key),
  })).sort((a, b) =>
    Number(b.chosen) - Number(a.chosen)
    || b.score - a.score
    || a.template.label.localeCompare(b.template.label, 'pt-BR'),
  )
  const ordered = answers
    ? ranked
    : [
        ...ranked.filter((item) => item.template.key === 'notes'),
        ...ranked.filter((item) => item.template.key !== 'notes'),
      ]

  const scoredCount = ranked.filter((item) => item.score > 0).length
  const fallbackCount = Math.min(level, Math.max(1, scoredCount))
  // Nível controla a quantidade de sugestões e a profundidade dos modelos,
  // mas nunca remove um espaço que a pessoa escolheu no questionário.
  const offeredCount = answers ? Math.max(OFFERED_BY_LEVEL[level], chosen.size) : 4

  return ordered.slice(0, offeredCount).map(({ template, chosen: isChosen, score }, index) => ({
    id: createId('plan'),
    templateKey: template.key,
    title: template.label,
    icon: template.icon,
    selected: answers
      ? chosen.size > 0 ? isChosen : score > 0 && index < fallbackCount
      : template.key === 'notes',
    children: childrenForTemplate(template, level).map((child) => ({
      id: createId('plan-child'),
      title: child.title,
      icon: child.icon,
      selected: true,
    })),
  }))
}

export function materializePlan(
  plan: WorkspacePlanItem[],
  level: DetailLevel = DEFAULT_DETAIL,
): { pages: Page[]; blocks: Block[] } {
  const pages: Page[] = []
  const blocks: Block[] = []
  let order = 0

  for (const item of plan) {
    if (!item.selected) continue
    const template = findTemplate(item.templateKey)
    const root = makePage({
      title: item.title.trim() || 'Sem título',
      icon: item.icon,
      templateKey: item.templateKey,
      order: order++,
    })
    pages.push(root)
    presetForOverview(item.templateKey, template?.description ?? '', level).forEach((preset, index) => {
      blocks.push(makeBlock(root.id, preset.type, { ...preset, order: index, example: true }))
    })

    let childOrder = 0
    for (const child of item.children) {
      if (!child.selected) continue
      const page = makePage({
        parentId: root.id,
        title: child.title.trim() || 'Sem título',
        icon: child.icon,
        templateKey: item.templateKey,
        order: childOrder++,
      })
      pages.push(page)
      const hint = [...(template?.children ?? []), ...(template?.detailedChildren ?? [])]
        .find((entry) => entry.title === child.title)?.hint
      presetForChild(item.templateKey, child.title, hint ?? '', level).forEach((preset, index) => {
        blocks.push(makeBlock(page.id, preset.type, { ...preset, order: index, example: true }))
      })
    }
  }

  return { pages, blocks }
}

export function findTemplate(key: string | null): WorkspaceTemplate | undefined {
  return TEMPLATES.find((template) => template.key === key)
}

export function nextSiblingOrder(pages: Page[], parentId: ID | null): number {
  const siblings = pages.filter((page) => page.parentId === parentId)
  return siblings.length ? Math.max(...siblings.map((page) => page.order)) + 1 : 0
}

export function nextBlockOrder(blocks: Block[], pageId: ID): number {
  const own = blocks.filter((block) => block.pageId === pageId)
  return own.length ? Math.max(...own.map((block) => block.order)) + 1 : 0
}
