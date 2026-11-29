import type { Block, ChartKind, ID, Page, SetupAnswers } from '../types/domain'
import { descendantIds } from './tree'

export type ChartTone = 'accent' | 'success' | 'warning' | 'muted'

export interface ChartDatum {
  label: string
  value: number
  tone: ChartTone
}

export interface CalendarEvent {
  date: string
  label: string
  pageId?: string
}

const DATE_KEY = /data|prazo|dia|vencimento|agenda/i
const WEEKDAYS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb']
const TONES: ChartTone[] = ['accent', 'success', 'warning', 'muted']

export interface ChartScope {
  rootId: ID
  pageIds: ID[]
}

/**
 * Um gráfico pertence ao espaço da página onde está: a página raiz e todas
 * as subpáginas. Nunca lê páginas de outros espaços.
 */
export function chartScope(pages: Page[], pageId: ID): ChartScope {
  const pageMap = new Map(pages.map((page) => [page.id, page]))
  let rootId = pageId
  const visited = new Set<ID>()
  let current = pageMap.get(pageId)

  while (current?.parentId && !visited.has(current.id) && pageMap.has(current.parentId)) {
    visited.add(current.id)
    rootId = current.parentId
    current = pageMap.get(rootId)
  }

  return { rootId, pageIds: [rootId, ...descendantIds(pages, rootId).filter((id) => id !== rootId)] }
}

export function scopedPages(pages: Page[], pageId: ID): Page[] {
  const ids = new Set(chartScope(pages, pageId).pageIds)
  return pages.filter((page) => ids.has(page.id))
}

export function scopedBlocks(pages: Page[], blocks: Block[], pageId: ID): Block[] {
  const ids = new Set(chartScope(pages, pageId).pageIds)
  return blocks.filter((block) => ids.has(block.pageId))
}

/** Presets stay visible in their pages, but only edited blocks feed statistics. */
export function countedBlocks(blocks: Block[]): Block[] {
  return blocks.filter((block) => !block.example)
}

function hasWrittenContent(block: Block): boolean {
  if (block.text.trim()) return true
  // A primeira linha de tabelas e gráficos é só o cabeçalho gerado.
  return (block.rows ?? []).slice(1).some((row) => row.some((cell) => cell.trim()))
}

/**
 * O dashboard só mostra espaços onde algo foi escrito. Um espaço gerado que
 * ainda contém apenas presets não aparece em métricas, gráficos ou listas.
 */
export function writtenPages(pages: Page[], blocks: Block[]): Page[] {
  const written = new Set<string>()
  for (const block of countedBlocks(blocks)) {
    if (hasWrittenContent(block)) written.add(block.pageId)
  }
  return pages.filter((page) =>
    written.has(page.id)
    || Boolean(page.description.trim())
    || page.properties.some((property) => property.value.trim())
    || Boolean(page.banner),
  )
}

export function toDateKey(timestamp: number): string {
  const date = new Date(timestamp)
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0'),
  ].join('-')
}

/** Concluídas x pendentes, lidas dos blocos de checklist reais. */
export function taskSeries(blocks: Block[]): ChartDatum[] {
  const tasks = countedBlocks(blocks).filter((block) => block.type === 'todo')
  const completed = tasks.filter((block) => block.checked).length
  return [
    { label: 'Concluídas', value: completed, tone: 'success' },
    { label: 'Pendentes', value: tasks.length - completed, tone: 'warning' },
  ]
}

/**
 * Sem escopo, compara os espaços raiz. Com escopo, compara apenas as páginas
 * do espaço onde o gráfico está — inclusive a página raiz e as subpáginas.
 */
export function spaceSeries(pages: Page[], blocks: Block[], rootId?: ID): ChartDatum[] {
  const realBlocks = countedBlocks(blocks)
  if (rootId) {
    const ids = new Set([rootId, ...descendantIds(pages, rootId)])
    const counts = new Map<ID, number>()
    for (const block of realBlocks) {
      if (ids.has(block.pageId)) counts.set(block.pageId, (counts.get(block.pageId) ?? 0) + 1)
    }
    return pages
      .filter((page) => ids.has(page.id))
      .map((page) => ({ label: page.title || 'Sem título', value: counts.get(page.id) ?? 0, tone: 'accent' as ChartTone }))
      .sort((a, b) => b.value - a.value)
      .slice(0, 6)
  }

  const pageMap = new Map(pages.map((page) => [page.id, page]))
  const counts = new Map<string, number>()

  for (const block of realBlocks) {
    let page = pageMap.get(block.pageId)
    const visited = new Set<string>()
    while (page?.parentId && !visited.has(page.id)) {
      visited.add(page.id)
      page = pageMap.get(page.parentId)
    }
    if (page) counts.set(page.id, (counts.get(page.id) ?? 0) + 1)
  }

  return pages
    .filter((page) => !page.parentId)
    .map((page) => ({ label: page.title || 'Sem título', value: counts.get(page.id) ?? 0, tone: 'accent' as ChartTone }))
    .sort((a, b) => b.value - a.value)
    .slice(0, 6)
}

/** Páginas e blocos atualizados em cada um dos últimos dias. */
export function activitySeries(pages: Page[], blocks: Block[], days = 7): ChartDatum[] {
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const counts = new Map<string, number>()

  for (let offset = days - 1; offset >= 0; offset -= 1) {
    const date = new Date(today)
    date.setDate(date.getDate() - offset)
    counts.set(toDateKey(date.getTime()), 0)
  }

  for (const item of [...pages, ...countedBlocks(blocks)]) {
    const key = toDateKey(item.updatedAt)
    if (counts.has(key)) counts.set(key, (counts.get(key) ?? 0) + 1)
  }

  return [...counts.entries()].map(([date, value]) => {
    const weekday = new Date(`${date}T12:00:00`).getDay()
    return { label: WEEKDAYS[weekday], value, tone: 'accent' as ChartTone }
  })
}

/** A primeira linha contém os cabeçalhos; as seguintes são label/valor. */
export function manualSeries(rows: string[][]): ChartDatum[] {
  return rows
    .slice(1)
    .map((row, index) => ({
      label: row[0] || `Item ${index + 1}`,
      value: Number(String(row[1] ?? '').replace(',', '.')),
      tone: TONES[index % TONES.length],
    }))
    // Linhas vazias ou zeradas não viram barras falsas.
    .filter((item) => Number.isFinite(item.value) && item.value > 0)
}

const ROUTINE_TERMS: Record<string, string[]> = {
  manha: ['manha', 'cafe', 'acordar'],
  'trabalho ou estudo': ['trabalho', 'estudo', 'reuniao', 'aula', 'projeto'],
  tarde: ['tarde'],
  noite: ['noite', 'dormir', 'leitura'],
  'fim de semana': ['fim de semana', 'final de semana', 'sabado', 'domingo'],
}

function normalizeText(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR')
}

function routineTerms(label: string): string[] {
  const normalized = normalizeText(label.trim())
  return ROUTINE_TERMS[normalized]
    ?? normalized.split(/\s+/).filter((term) => term.length > 2 && term !== 'outro')
}

/**
 * Rotinas concluídas por categoria, lidas dos checklists do próprio espaço.
 * Os rótulos vêm das respostas do setup; os números nunca são inventados.
 */
export function routineSeries(
  pages: Page[],
  blocks: Block[],
  answers: SetupAnswers | null,
  scopePageId?: ID | null,
): ChartDatum[] {
  const localPages = scopePageId ? scopedPages(pages, scopePageId) : pages
  const localBlocks = countedBlocks(scopePageId ? scopedBlocks(pages, blocks, scopePageId) : blocks)
  const labels = [...new Set((answers?.routines ?? []).filter((value) => {
    const normalized = normalizeText(value)
    return Boolean(normalized) && normalized !== 'outro'
  }))]
  if (!labels.length) return []

  const pageMap = new Map(localPages.map((page) => [page.id, page]))
  const records = localBlocks
    .filter((block) => ['todo', 'bulleted', 'numbered', 'paragraph'].includes(block.type))
    .map((block) => ({
      block,
      text: normalizeText(`${block.text} ${pageMap.get(block.pageId)?.title ?? ''}`),
    }))

  return labels.map((label, index) => {
    const terms = routineTerms(label)
    const value = records.filter((record) =>
      record.block.type === 'todo'
      && Boolean(record.block.checked)
      && terms.some((term) => record.text.includes(term)),
    ).length
    return { label, value, tone: TONES[index % TONES.length] }
  })
}

/** Snapshot editável do gráfico de rotinas; a fonte viva continua em `routineSeries`. */
export function routineRows(
  pages: Page[],
  blocks: Block[],
  answers: SetupAnswers | null,
  scopePageId?: ID | null,
): string[][] {
  const series = routineSeries(pages, blocks, answers, scopePageId)
  if (!series.length) return [['Rotina', 'Concluídas'], ['', '']]
  return [['Rotina', 'Concluídas'], ...series.map((item) => [item.label, String(item.value)])]
}

export function chartData(
  kind: ChartKind,
  pages: Page[],
  blocks: Block[],
  rows: string[][],
  scopePageId?: ID | null,
  answers: SetupAnswers | null = null,
): ChartDatum[] {
  const scope = scopePageId ? chartScope(pages, scopePageId) : null
  const localPages = scope ? pages.filter((page) => scope.pageIds.includes(page.id)) : pages
  const localBlocks = scope ? blocks.filter((block) => scope.pageIds.includes(block.pageId)) : blocks

  switch (kind) {
    case 'tasks': return taskSeries(localBlocks)
    case 'spaces': return spaceSeries(localPages, localBlocks, scope?.rootId)
    case 'activity': return activitySeries(localPages, localBlocks)
    case 'routines': return routineSeries(localPages, localBlocks, answers)
    case 'manual': return manualSeries(rows)
  }
}

function parseDateKey(value: string): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value
  const timestamp = Date.parse(value)
  return Number.isNaN(timestamp) ? '' : toDateKey(timestamp)
}

/** Eventos escritos à mão em um bloco de calendário. */
export function eventsFromRows(rows: string[][]): CalendarEvent[] {
  return rows
    .map((row) => ({ date: parseDateKey(row[0] ?? ''), label: row[1] || 'Evento' }))
    .filter((event) => Boolean(event.date))
}

/** Propriedades de data das páginas + eventos manuais do bloco. */
export function collectEvents(pages: Page[], extra: CalendarEvent[] = []): CalendarEvent[] {
  const fromPages = pages.flatMap((page) => page.properties
    .filter((property) => DATE_KEY.test(property.key))
    .map((property) => ({ date: parseDateKey(property.value), label: page.title || page.icon, pageId: page.id })))

  return [...extra, ...fromPages]
    .filter((event) => Boolean(event.date))
    .sort((a, b) => a.date.localeCompare(b.date))
}
