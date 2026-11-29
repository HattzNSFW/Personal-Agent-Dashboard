import { useMemo, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react'
import {
  ArrowDown, ArrowRight, ArrowUp, CalendarCheck2, CalendarClock, CheckCircle2, Clock3, Compass, EyeOff, LayoutGrid, LayoutTemplate, ListTodo,
  Maximize2, Plus, RotateCcw, Save, Settings2, Sparkles, Star, StickyNote, Target, Trash2, TrendingUp,
} from 'lucide-react'
import type { Block, DashboardWidgetConfig, DashboardWidgetId, Page } from '../../types/domain'
import { Button, IconButton } from '../../components/ui/Button'
import { EmptyState, Toggle } from '../../components/ui/Controls'
import { AutoChart, DonutChart, MiniCalendar } from '../../components/charts/Charts'
import { useWorkspace } from '../../state/context'
import { useAssetUrl } from '../../hooks/useAssetUrl'
import { DEFAULT_DASHBOARD_LAYOUT } from '../../data/repository'
import { GALLERY } from '../../lib/gallery'
import { countedBlocks, collectEvents, taskSeries, writtenPages } from '../../lib/analytics'
import { freeSlots, formatSlots, sortAgenda } from '../../lib/schedule'
import { workWindow } from '../../lib/memory'
import { comparePriority, PRIORITY_LABELS, priorityOf } from '../../lib/priority'
import { dueTasks, formatRecurrence, isTaskDone, routineSummary, todayKey } from '../../lib/routines'
import { formatRelative, formatToday, greetingForHour } from '../../lib/date'
import { createId } from '../../lib/id'
import {
  DASHBOARD_MAX_COL_SPAN, DASHBOARD_MAX_ROW_SPAN, DASHBOARD_MIN_COL_SPAN, DASHBOARD_MIN_ROW_SPAN,
  normalizeColSpan, normalizeRowSpan, spansForSize, widgetSpans, type WidgetSpans,
} from '../../lib/dashboard'
import type { View } from '../../components/layout/Sidebar'

const WIDGET_LABELS: Record<DashboardWidgetId, string> = {
  overview: 'Visão geral',
  tasks: 'Tarefas pendentes',
  routines: 'Rotinas de hoje',
  agenda: 'Agenda de hoje',
  goals: 'Objetivos',
  progress: 'Progresso',
  'activity-chart': 'Atividade (7 dias)',
  'spaces-chart': 'Blocos por espaço',
  calendar: 'Calendário',
  'upcoming-dates': 'Próximas datas',
  recent: 'Atividade recente',
  'quick-access': 'Acesso rápido',
  ai: 'Personal AI',
  focus: 'Foco do dia',
  'week-summary': 'Resumo da semana',
  'quick-note': 'Nota rápida',
}

type WidgetPresetId = 'complete' | 'essential' | 'focus' | 'minimal'

interface DashboardPreset {
  id: WidgetPresetId
  name: string
  description: string
  widgets: Array<{ id: DashboardWidgetId; visible: boolean; size: 'sm' | 'md' | 'wide' }>
}

const ALL_WIDGET_IDS: DashboardWidgetId[] = [
  'overview', 'tasks', 'routines', 'agenda', 'goals', 'progress',
  'activity-chart', 'spaces-chart', 'calendar', 'upcoming-dates', 'recent', 'quick-access', 'ai',
  'focus', 'week-summary', 'quick-note',
]

function buildPresetWidgets(visible: Array<{ id: DashboardWidgetId; size?: 'sm' | 'md' | 'wide' }>): DashboardPreset['widgets'] {
  const visibleMap = new Map(visible.map((w, i) => [w.id, { size: w.size ?? 'md', order: i }]))
  const ordered = [...visible.map((w) => w.id), ...ALL_WIDGET_IDS.filter((id) => !visibleMap.has(id))]
  return ordered.map((id) => ({
    id,
    visible: visibleMap.has(id),
    size: visibleMap.get(id)?.size ?? (id === 'overview' ? 'wide' : 'md'),
  }))
}

const DASHBOARD_PRESETS: DashboardPreset[] = [
  {
    id: 'complete',
    name: 'Completo',
    description: 'Todos os widgets ativos para uma visão total do seu dia.',
    widgets: buildPresetWidgets([
      { id: 'overview', size: 'wide' }, { id: 'tasks' }, { id: 'routines' }, { id: 'agenda' }, { id: 'goals' }, { id: 'progress' },
      { id: 'activity-chart' }, { id: 'spaces-chart' }, { id: 'calendar' }, { id: 'upcoming-dates' }, { id: 'recent' }, { id: 'quick-access' }, { id: 'ai' },
      { id: 'focus' }, { id: 'week-summary' }, { id: 'quick-note' },
    ]),
  },
  {
    id: 'essential',
    name: 'Essencial',
    description: 'O essencial para acompanhar tarefas, agenda e progresso.',
    widgets: buildPresetWidgets([
      { id: 'overview', size: 'wide' }, { id: 'tasks' }, { id: 'agenda' }, { id: 'routines' }, { id: 'progress' }, { id: 'recent' }, { id: 'quick-access' },
    ]),
  },
  {
    id: 'focus',
    name: 'Foco',
    description: 'Menos ruído, com foco em execução e prioridades do dia.',
    widgets: buildPresetWidgets([
      { id: 'focus', size: 'wide' }, { id: 'tasks' }, { id: 'routines' }, { id: 'agenda' }, { id: 'quick-note' }, { id: 'ai' },
    ]),
  },
  {
    id: 'minimal',
    name: 'Minimalista',
    description: 'Limpo e direto, só com o que importa agora.',
    widgets: buildPresetWidgets([
      { id: 'overview', size: 'wide' }, { id: 'quick-access' }, { id: 'ai' },
    ]),
  },
]

interface DashboardProps {
  onNavigate: (view: View) => void
  onOpenAI: () => void
}

interface TaskEntry {
  block: Block
  page: Page
}

type ResizeStart = WidgetSpans & {
  id: DashboardWidgetId
  startX: number
  startY: number
  colStep: number
  rowStep: number
}

const dateKeyPattern = /data|prazo|dia|vencimento/i
const COLUMN_OPTIONS = Array.from(
  { length: DASHBOARD_MAX_COL_SPAN - DASHBOARD_MIN_COL_SPAN + 1 },
  (_, index) => DASHBOARD_MIN_COL_SPAN + index,
)
const ROW_OPTIONS = Array.from(
  { length: DASHBOARD_MAX_ROW_SPAN - DASHBOARD_MIN_ROW_SPAN + 1 },
  (_, index) => DASHBOARD_MIN_ROW_SPAN + index,
)

function parseDate(value: string): number | null {
  const parsed = Date.parse(value)
  return Number.isNaN(parsed) ? null : parsed
}

export function Dashboard({ onNavigate, onOpenAI }: DashboardProps) {
  const { state, actions } = useWorkspace()
  const { blocks, setup, routines } = state
  // Só entram no dashboard os espaços onde algo foi escrito pelo usuário.
  const pages = useMemo(() => writtenPages(state.pages, blocks), [state.pages, blocks])
  const visibleIds = useMemo(() => new Set(pages.map((page) => page.id)), [pages])
  const visibleBlocks = useMemo(() => blocks.filter((block) => visibleIds.has(block.pageId)), [blocks, visibleIds])
  const pageMap = useMemo(() => new Map(pages.map((page) => [page.id, page])), [pages])
  const realBlocks = useMemo(() => countedBlocks(visibleBlocks), [visibleBlocks])
  const exampleCount = visibleBlocks.length - realBlocks.length

  const tasks = useMemo<TaskEntry[]>(
    () => realBlocks
      .filter((block) => block.type === 'todo')
      .map((block) => ({ block, page: pageMap.get(block.pageId) }))
      .filter((entry): entry is TaskEntry => Boolean(entry.page)),
    [realBlocks, pageMap],
  )
  const pending = tasks
    .filter((entry) => !entry.block.checked)
    .sort((a, b) => comparePriority(a.block, b.block))
  const completed = tasks.length - pending.length
  const progress = tasks.length ? Math.round((completed / tasks.length) * 100) : 0

  const routineKey = todayKey()
  const todayRoutines = useMemo(() => dueTasks(routines.tasks, routineKey), [routines.tasks, routineKey])
  const routineInfo = useMemo(
    () => routineSummary(routines.tasks, routines.history, routineKey),
    [routines.tasks, routines.history, routineKey],
  )
  const todayAgenda = useMemo(
    () => sortAgenda(state.agenda.filter((entry) => entry.date === routineKey)),
    [state.agenda, routineKey],
  )
  const freeToday = useMemo(
    () => freeSlots(state.agenda, routineKey, workWindow(state.agentMemory)),
    [state.agenda, routineKey, state.agentMemory],
  )

  const commitments = useMemo(() => pages
    .flatMap((page) => page.properties
      .filter((property) => dateKeyPattern.test(property.key))
      .map((property) => ({ page, timestamp: parseDate(property.value), label: property.key, value: property.value })))
    .filter((entry) => entry.timestamp !== null && entry.timestamp >= Date.now() - 86_400_000)
    .sort((a, b) => (a.timestamp ?? 0) - (b.timestamp ?? 0))
    .slice(0, 4), [pages])

  const events = useMemo(() => collectEvents(pages), [pages])
  const goalItems = state.goals.slice(0, 5)
  const showMetric = (key: string) => !setup.answers || setup.answers.metrics.length === 0 || setup.answers.metrics.includes(key)
  const recent = [...pages].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 5)
  const quickAccess = pages.filter((page) => page.favorite).slice(0, 4)
  const generalQuick = quickAccess.length ? quickAccess : pages.slice(0, 4)
  const [customizing, setCustomizing] = useState(false)
  const [savedLayoutName, setSavedLayoutName] = useState('')
  const [dragWidgetId, setDragWidgetId] = useState<DashboardWidgetId | null>(null)
  const [resizePreview, setResizePreview] = useState<(WidgetSpans & { id: DashboardWidgetId }) | null>(null)
  const gridRef = useRef<HTMLDivElement | null>(null)
  const resizeStartRef = useRef<ResizeStart | null>(null)
  const layout = state.preferences.dashboard ?? DEFAULT_DASHBOARD_LAYOUT
  const heroAssetUrl = useAssetUrl(layout.hero.imageKind === 'asset' ? layout.hero.imageId : null)
  const heroGallerySrc = layout.hero.imageKind === 'gallery' ? GALLERY.find((item) => item.id === layout.hero.imageId)?.src ?? null : null
  const heroImageSrc = heroAssetUrl ?? heroGallerySrc

  const updateLayout = (widgets: typeof layout.widgets) => {
    actions.updatePreferences({ dashboard: { ...layout, widgets } })
  }

  const moveWidget = (id: DashboardWidgetId, direction: 'up' | 'down') => {
    const visibleIds = layout.widgets.filter((widget) => widget.visible).map((widget) => widget.id)
    const visibleIndex = visibleIds.indexOf(id)
    const swapVisibleIndex = direction === 'up' ? visibleIndex - 1 : visibleIndex + 1
    if (visibleIndex < 0 || swapVisibleIndex < 0 || swapVisibleIndex >= visibleIds.length) return
    const swapId = visibleIds[swapVisibleIndex]
    const index = layout.widgets.findIndex((widget) => widget.id === id)
    const swapIndex = layout.widgets.findIndex((widget) => widget.id === swapId)
    if (index < 0 || swapIndex < 0) return
    const next = [...layout.widgets]
    const [item] = next.splice(index, 1)
    const targetIndex = next.findIndex((widget) => widget.id === swapId)
    next.splice(direction === 'up' ? targetIndex : targetIndex + 1, 0, item)
    updateLayout(next)
  }

  const restoreLayout = () => actions.updatePreferences({ dashboard: DEFAULT_DASHBOARD_LAYOUT })

  const applyPreset = (preset: DashboardPreset) => {
    actions.updatePreferences({ dashboard: { ...layout, widgets: preset.widgets } })
  }

  const cycleSize = (id: DashboardWidgetId) => {
    const order: Array<'sm' | 'md' | 'wide'> = ['sm', 'md', 'wide']
    updateLayout(layout.widgets.map((widget) => {
      if (widget.id !== id) return widget
      const nextSize = order[(order.indexOf(widget.size) + 1) % order.length]
      return { ...widget, size: nextSize, ...spansForSize(nextSize) }
    }))
  }

  const updateHero = (patch: Partial<typeof layout.hero>) => {
    actions.updatePreferences({ dashboard: { ...layout, hero: { ...layout.hero, ...patch } } })
  }

  const removeWidget = (id: DashboardWidgetId) => {
    updateLayout(layout.widgets.map((widget) => widget.id === id ? { ...widget, visible: false } : widget))
  }

  const addWidget = (id: DashboardWidgetId) => {
    const next = layout.widgets.map((widget) => widget.id === id ? { ...widget, visible: true } : widget)
    const addedIndex = next.findIndex((widget) => widget.id === id)
    if (addedIndex >= 0) {
      const [added] = next.splice(addedIndex, 1)
      let insertAt = next.length
      for (let i = next.length - 1; i >= 0; i -= 1) {
        if (next[i].visible) { insertAt = i + 1; break }
      }
      if (!next.some((w) => w.visible)) insertAt = 0
      next.splice(insertAt, 0, added)
    }
    updateLayout(next)
  }

  const activePresetId = DASHBOARD_PRESETS.find((preset) => preset.widgets.every((pw, index) => {
    const current = layout.widgets[index]
    if (!current || current.id !== pw.id || current.visible !== pw.visible || current.size !== pw.size) return false
    const currentSpans = widgetSpans(current)
    const presetSpans = widgetSpans(pw)
    return currentSpans.colSpan === presetSpans.colSpan && currentSpans.rowSpan === presetSpans.rowSpan
  }))?.id ?? null

  const hiddenWidgets = layout.widgets.filter((widget) => !widget.visible)

  const saveCurrentLayout = () => {
    const name = savedLayoutName.trim().slice(0, 60)
    if (!name) return
    const now = Date.now()
    const entry = {
      id: createId(),
      name,
      widgets: layout.widgets.map((widget) => ({ ...widget })),
      hero: { ...layout.hero },
      quickNote: layout.quickNote,
      createdAt: now,
      updatedAt: now,
    }
    actions.updatePreferences({
      dashboard: { ...layout, savedLayouts: [entry, ...layout.savedLayouts].slice(0, 12) },
    })
    setSavedLayoutName('')
  }

  const applySavedLayout = (id: string) => {
    const saved = layout.savedLayouts.find((item) => item.id === id)
    if (!saved) return
    actions.updatePreferences({
      dashboard: {
        ...layout,
        widgets: saved.widgets.map((widget) => ({ ...widget })),
        hero: { ...saved.hero },
        quickNote: saved.quickNote,
      },
    })
  }

  const deleteSavedLayout = (id: string) => {
    actions.updatePreferences({
      dashboard: { ...layout, savedLayouts: layout.savedLayouts.filter((item) => item.id !== id) },
    })
  }

  const renameSavedLayout = (id: string, name: string) => {
    const trimmed = name.trim().slice(0, 60)
    if (!trimmed) return
    actions.updatePreferences({
      dashboard: {
        ...layout,
        savedLayouts: layout.savedLayouts.map((item) => item.id === id ? { ...item, name: trimmed, updatedAt: Date.now() } : item),
      },
    })
  }

  const reorderWidgetsById = (fromId: DashboardWidgetId, toId: DashboardWidgetId) => {
    if (fromId === toId) return
    const ids = layout.widgets.map((w) => w.id)
    const from = ids.indexOf(fromId)
    const to = ids.indexOf(toId)
    if (from < 0 || to < 0) return
    ids.splice(from, 1)
    ids.splice(to, 0, fromId)
    const byId = new Map(layout.widgets.map((w) => [w.id, w]))
    actions.updatePreferences({ dashboard: { ...layout, widgets: ids.map((id) => byId.get(id)!).filter(Boolean) } })
  }

  const resizeWidget = (id: DashboardWidgetId, size: 'sm' | 'md' | 'wide') => {
    actions.updatePreferences({
      dashboard: { ...layout, widgets: layout.widgets.map((w) => w.id === id ? { ...w, size, ...spansForSize(size) } : w) },
    })
  }

  const updateWidgetSpans = (id: DashboardWidgetId, patch: Partial<WidgetSpans>) => {
    updateLayout(layout.widgets.map((widget) => {
      if (widget.id !== id) return widget
      const current = widgetSpans(widget)
      return {
        ...widget,
        colSpan: normalizeColSpan(patch.colSpan ?? current.colSpan, current.colSpan),
        rowSpan: normalizeRowSpan(patch.rowSpan ?? current.rowSpan, current.rowSpan),
      }
    }))
  }

  const gridMetrics = () => {
    const grid = gridRef.current
    if (!grid) return { colStep: 120, rowStep: 92 }
    const styles = window.getComputedStyle(grid)
    const columns = styles.gridTemplateColumns.split(' ').filter(Boolean).length || 12
    const columnGap = Number.parseFloat(styles.columnGap) || 0
    const rowGap = Number.parseFloat(styles.rowGap) || 0
    const columnWidth = Math.max(24, (grid.clientWidth - columnGap * (columns - 1)) / columns)
    const autoRow = Number.parseFloat(styles.gridAutoRows.match(/(\d+(?:\.\d+)?)px/)?.[1] ?? '') || 76
    return { colStep: columnWidth + columnGap, rowStep: autoRow + rowGap }
  }

  const startResize = (event: ReactPointerEvent<HTMLButtonElement>, widget: DashboardWidgetConfig) => {
    event.preventDefault()
    event.stopPropagation()
    const spans = widgetSpans(widget)
    const { colStep, rowStep } = gridMetrics()
    resizeStartRef.current = {
      id: widget.id,
      ...spans,
      startX: event.clientX,
      startY: event.clientY,
      colStep,
      rowStep,
    }
    setResizePreview({ id: widget.id, ...spans })
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  const spansFromPointer = (start: ResizeStart, event: ReactPointerEvent<HTMLButtonElement>): WidgetSpans => {
    const deltaColumns = Math.round((event.clientX - start.startX) / start.colStep)
    const deltaRows = Math.round((event.clientY - start.startY) / start.rowStep)
    return {
      colSpan: normalizeColSpan(start.colSpan + deltaColumns, start.colSpan),
      rowSpan: normalizeRowSpan(start.rowSpan + deltaRows, start.rowSpan),
    }
  }

  const moveResize = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const start = resizeStartRef.current
    if (!start) return
    setResizePreview({ id: start.id, ...spansFromPointer(start, event) })
  }

  const endResize = (event: ReactPointerEvent<HTMLButtonElement>, commit: boolean) => {
    const start = resizeStartRef.current
    if (!start) return
    if (commit) {
      const finalSpans = spansFromPointer(start, event)
      const changed = finalSpans.colSpan !== start.colSpan || finalSpans.rowSpan !== start.rowSpan
      if (changed) updateWidgetSpans(start.id, finalSpans)
    }
    resizeStartRef.current = null
    setResizePreview(null)
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId)
    }
  }

  const isVisible = (id: DashboardWidgetId) => {
    if (id === 'progress' && !(showMetric('Progresso de hábitos') || showMetric('Tarefas concluídas'))) return false
    if ((id === 'activity-chart' || id === 'recent') && !showMetric('Atividade recente')) return false
    return layout.widgets.find((widget) => widget.id === id)?.visible ?? true
  }

  const renderWidget = (id: DashboardWidgetId) => {
    const size = layout.widgets.find((w) => w.id === id)?.size ?? 'md'
    const sizeClass = `widget--${size}`
    switch (id) {
      case 'overview':
        return (
          <section key={id} className={`widget ${sizeClass}`}>
            <div className="widget__head">
              <span className="widget__icon"><Compass size={17} /></span>
              <h2>Visão geral</h2>
            </div>
            <div className="stat-row">
              <Stat label="Páginas" value={pages.length} />
              <Stat label="Blocos" value={realBlocks.length} />
              <Stat label="Tarefas pendentes" value={pending.length} />
              <Stat label="Favoritos" value={pages.filter((page) => page.favorite).length} />
            </div>
            {exampleCount > 0 && (
              <p className="widget__note">
                {exampleCount} {exampleCount === 1 ? 'bloco de exemplo está visível nas páginas, mas só conta' : 'blocos de exemplo estão visíveis nas páginas, mas só contam'} quando você edita cada um.
              </p>
            )}
          </section>
        )
      case 'tasks':
        return (
          <section key={id} className={`widget ${sizeClass}`}>
            <div className="widget__head">
              <span className="widget__icon"><ListTodo size={17} /></span>
              <h2>Tarefas pendentes</h2>
              <small>{pending.length}</small>
            </div>
            {pending.length ? (
              <ul className="task-list">
                {pending.slice(0, 5).map((entry) => (
                  <li key={entry.block.id}>
                    <button type="button" className="task-list__check" aria-label={`Concluir ${entry.block.text}`} onClick={() => actions.completeTask(entry.block.id)} />
                    <span className={`task-list__priority task-list__priority--${priorityOf(entry.block)}`} title={`Prioridade ${PRIORITY_LABELS[priorityOf(entry.block)]}`}>{priorityOf(entry.block)}</span>
                    <button type="button" className="task-list__text" onClick={() => onNavigate({ kind: 'page', id: entry.page.id })}>
                      <span>{entry.block.text || 'Sem descrição'}</span>
                      <small>{entry.page.icon} {entry.page.title}</small>
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState compact icon={<CheckCircle2 size={20} />} title="Tudo em dia" description="Adicione blocos de checklist em uma página para acompanhar tarefas por aqui." />
            )}
          </section>
        )
      case 'routines':
        return (
          <section key={id} className={`widget ${sizeClass}`}>
            <div className="widget__head">
              <span className="widget__icon"><CalendarCheck2 size={17} /></span>
              <h2>Rotinas de hoje</h2>
              <small>{routineInfo.done}/{routineInfo.due}</small>
            </div>
            {todayRoutines.length ? (
              <>
                <ul className="routine-list routine-list--compact">
                  {todayRoutines.slice(0, 4).map((task) => {
                    const done = isTaskDone(task, routines.history, routineKey)
                    return (
                      <li key={task.id} className={`routine-row routine-row--compact ${done ? 'is-done' : ''}`}>
                        <button type="button" className="routine-check" aria-label={done ? `Desmarcar ${task.text}` : `Concluir ${task.text}`} aria-pressed={done} onClick={() => actions.toggleRoutineDone(task.id)}>
                          {done && <CheckCircle2 size={14} />}
                        </button>
                        <div className="routine-row__body">
                          <strong>{task.text}</strong>
                          <small>{formatRecurrence(task)}</small>
                        </div>
                      </li>
                    )
                  })}
                </ul>
                <button type="button" className="text-action" onClick={() => onNavigate({ kind: 'routines' })}>Abrir rotinas <ArrowRight size={14} /></button>
              </>
            ) : (
              <EmptyState compact icon={<CalendarCheck2 size={20} />} title="Sem rotinas para hoje" description="Crie tarefas recorrentes na área de Rotinas." />
            )}
          </section>
        )
      case 'agenda':
        return (
          <section key={id} className={`widget ${sizeClass}`}>
            <div className="widget__head">
              <span className="widget__icon"><CalendarClock size={17} /></span>
              <h2>Agenda de hoje</h2>
              <small>{todayAgenda.length}</small>
            </div>
            {todayAgenda.length ? (
              <ul className="agenda-widget__list">
                {todayAgenda.slice(0, 4).map((entry) => {
                  const linkedPage = state.pages.find((item) => item.id === entry.pageId)
                  return (
                    <li key={entry.id}>
                      <div className="agenda-widget__time"><strong>{entry.start}</strong><span>{entry.end}</span></div>
                      <div className="agenda-widget__body">
                        <strong>{entry.title}</strong>
                        <small>{linkedPage ? `${linkedPage.icon} ${linkedPage.title}` : 'Sem espaço associado'}</small>
                      </div>
                    </li>
                  )
                })}
              </ul>
            ) : (
              <EmptyState compact icon={<CalendarClock size={20} />} title="Sem compromissos hoje" description={`Horários livres: ${formatSlots(freeToday) || 'nenhum horário disponível na janela padrão'}.`} />
            )}
            <button type="button" className="text-action" onClick={() => onNavigate({ kind: 'agenda' })}>Abrir agenda <ArrowRight size={14} /></button>
          </section>
        )
      case 'goals':
        return (
          <section key={id} className={`widget ${sizeClass}`}>
            <div className="widget__head"><span className="widget__icon"><Target size={17} /></span><h2>Objetivos</h2><button type="button" className="text-action" onClick={() => onNavigate({ kind: 'goals' })}>Abrir</button></div>
            {goalItems.length ? (
              <ul className="item-list">
                {goalItems.map((goal) => (
                  <li key={goal.id}>
                    <span className={`dot ${goal.status === 'done' ? 'is-green' : goal.status === 'paused' ? 'is-amber' : 'is-blue'}`} />
                    <span className="item-list__text"><strong>{goal.title}</strong><small>{goal.progress}% · {goal.status === 'done' ? 'Concluído' : goal.status === 'paused' ? 'Pausado' : 'Ativo'}</small></span>
                  </li>
                ))}
              </ul>
            ) : <EmptyState compact icon={<Target size={20} />} title="Nenhum objetivo ainda" description="Crie objetivos reais no módulo Objetivos." />}
          </section>
        )
      case 'progress':
        return (
          <section key={id} className={`widget ${sizeClass}`}>
            <div className="widget__head"><span className="widget__icon"><CheckCircle2 size={17} /></span><h2>Progresso</h2></div>
            {tasks.length ? (
              <div className="progress-body">
                <DonutChart data={taskSeries(realBlocks)} center={`${progress}%`} />
                <div className="progress-body__info">
                  <div className="progress-value">{progress}<span>%</span></div>
                  <div className="progress-track"><span style={{ width: `${progress}%` }} /></div>
                  <p className="widget__note">{completed} de {tasks.length} itens concluídos em todas as páginas.</p>
                </div>
              </div>
            ) : <EmptyState compact icon={<CheckCircle2 size={20} />} title="Sem dados ainda" description="O progresso é calculado a partir dos seus checklists." />}
          </section>
        )
      case 'activity-chart':
        return (
          <section key={id} className={`widget ${sizeClass}`}>
            <div className="widget__head"><span className="widget__icon"><Clock3 size={17} /></span><h2>Atividade (7 dias)</h2></div>
            <AutoChart kind="activity" rows={[]} pages={pages} blocks={realBlocks} />
          </section>
        )
      case 'spaces-chart':
        return (
          <section key={id} className={`widget ${sizeClass}`}>
            <div className="widget__head"><span className="widget__icon"><LayoutGrid size={17} /></span><h2>Blocos por espaço</h2></div>
            <AutoChart kind="spaces" rows={[]} pages={pages} blocks={realBlocks} />
          </section>
        )
      case 'calendar':
        return (
          <section key={id} className={`widget ${sizeClass} widget--calendar`}>
            <div className="widget__head"><span className="widget__icon"><CalendarClock size={17} /></span><h2>Calendário</h2></div>
            <MiniCalendar events={events} />
          </section>
        )
      case 'upcoming-dates':
        return (
          <section key={id} className={`widget ${sizeClass}`}>
            <div className="widget__head"><span className="widget__icon"><CalendarClock size={17} /></span><h2>Próximas datas</h2></div>
            {commitments.length ? (
              <ul className="date-list">
                {commitments.map((entry, index) => (
                  <li key={`${entry.page.id}-${index}`}>
                    <button type="button" onClick={() => onNavigate({ kind: 'page', id: entry.page.id })}>
                      <strong>{entry.page.title}</strong>
                      <small>{entry.label}: {entry.value}</small>
                    </button>
                  </li>
                ))}
              </ul>
            ) : <EmptyState compact icon={<CalendarClock size={20} />} title="Nenhuma data cadastrada" description="Adicione uma propriedade “Prazo” com uma data em qualquer página." />}
          </section>
        )
      case 'recent':
        return (
          <section key={id} className={`widget ${sizeClass}`}>
            <div className="widget__head"><span className="widget__icon"><Clock3 size={17} /></span><h2>Atividade recente</h2></div>
            {recent.length ? (
              <ul className="recent-list">
                {recent.map((recentPage) => (
                  <li key={recentPage.id}>
                    <button type="button" onClick={() => onNavigate({ kind: 'page', id: recentPage.id })}>
                      <span>{recentPage.icon}</span>
                      <strong>{recentPage.title}</strong>
                      <small>{formatRelative(recentPage.updatedAt)}</small>
                    </button>
                  </li>
                ))}
              </ul>
            ) : <p className="widget__note">Crie sua primeira página para ver atividade aqui.</p>}
          </section>
        )
      case 'quick-access':
        return (
          <section key={id} className={`widget ${sizeClass}`}>
            <div className="widget__head"><span className="widget__icon"><LayoutGrid size={17} /></span><h2>Acesso rápido</h2></div>
            {generalQuick.length ? (
              <div className="quick-grid">
                {generalQuick.map((quickPage) => (
                  <button key={quickPage.id} type="button" onClick={() => onNavigate({ kind: 'page', id: quickPage.id })}>
                    <span>{quickPage.icon}</span>
                    <strong>{quickPage.title}</strong>
                  </button>
                ))}
              </div>
            ) : <EmptyState compact icon={<Star size={20} />} title="Sem atalhos" description="Favoritize páginas ou crie uma página para ter acesso rápido." />}
          </section>
        )
      case 'ai':
        return (
          <section key={id} className={`widget ${sizeClass} widget--ai`}>
            <div className="widget__head">
              <span className="widget__icon"><Sparkles size={17} /></span>
              <h2>Personal AI</h2>
              <span className="badge">Ativa</span>
            </div>
            <p className="widget__note">O Personal AI transforma checklists de rotina concluídos em dados de gráfico e sugere remover tarefas cuja cópia já esteja em “Concluídas”. Nada é alterado sem sua confirmação.</p>
            {state.aiSuggestions.length > 0 && (
              <p className="widget__note">{state.aiSuggestions.length} {state.aiSuggestions.length === 1 ? 'sugestão pendente' : 'sugestões pendentes'} para revisar no painel.</p>
            )}
            <button type="button" className="text-action" onClick={onOpenAI}>Ver painel <ArrowRight size={14} /></button>
          </section>
        )
      case 'focus':
        return (
          <section key={id} className={`widget ${sizeClass}`}>
            <div className="widget__head"><span className="widget__icon"><Target size={17} /></span><h2>Foco do dia</h2><small>{Math.min(pending.length, 3)}</small></div>
            {pending.length ? (
              <ul className="task-list">
                {pending.slice(0, 3).map((entry) => (
                  <li key={entry.block.id}>
                    <button type="button" className="task-list__check" aria-label={`Concluir ${entry.block.text}`} onClick={() => actions.completeTask(entry.block.id)} />
                    <span className={`task-list__priority task-list__priority--${priorityOf(entry.block)}`} title={`Prioridade ${PRIORITY_LABELS[priorityOf(entry.block)]}`}>{priorityOf(entry.block)}</span>
                    <button type="button" className="task-list__text" onClick={() => onNavigate({ kind: 'page', id: entry.page.id })}>
                      <span>{entry.block.text || 'Sem descrição'}</span>
                      <small>{entry.page.icon} {entry.page.title}</small>
                    </button>
                  </li>
                ))}
              </ul>
            ) : <EmptyState compact icon={<CheckCircle2 size={20} />} title="Sem foco pendente" description="Quando houver tarefas pendentes, as mais importantes aparecem aqui." />}
          </section>
        )
      case 'week-summary':
        return (
          <section key={id} className={`widget ${sizeClass}`}>
            <div className="widget__head"><span className="widget__icon"><TrendingUp size={17} /></span><h2>Resumo da semana</h2></div>
            <div className="stat-row">
              <Stat label="Concluídas" value={completed} />
              <Stat label="Pendentes" value={pending.length} />
              <Stat label="Rotinas hoje" value={routineInfo.done} />
              <Stat label="Agenda hoje" value={todayAgenda.length} />
            </div>
          </section>
        )
      case 'quick-note':
        return (
          <section key={id} className={`widget ${sizeClass}`}>
            <div className="widget__head"><span className="widget__icon"><StickyNote size={17} /></span><h2>Nota rápida</h2></div>
            <textarea
              className="dashboard-quick-note"
              placeholder="Escreva um lembrete rápido..."
              defaultValue={layout.quickNote}
              onBlur={(e) => {
                if (e.target.value !== layout.quickNote) actions.updatePreferences({ dashboard: { ...layout, quickNote: e.target.value.slice(0, 2000) } })
              }}
            />
          </section>
        )
      default:
        return null
    }
  }

  return (
    <div className="content-inner dashboard">
      <header className={`dashboard__hero ${layout.hero.enabled && heroImageSrc ? 'dashboard__hero--image' : ''} ${!layout.hero.enabled ? 'dashboard__hero--compact' : ''}`}>
        {layout.hero.enabled && heroImageSrc && (
          <>
            <div className="dashboard__hero-bg" style={{ backgroundImage: `url("${heroImageSrc}")` }} />
            <div className={`dashboard__hero-overlay dashboard__hero-overlay--${layout.hero.overlay}`} style={{ opacity: layout.hero.overlay === 'none' ? 0 : layout.hero.overlayIntensity / 100 }} />
          </>
        )}
        <div className="dashboard__hero-content">
          <span className="eyebrow">{formatToday()}</span>
          <h1>{layout.hero.title?.trim() || `${greetingForHour(new Date().getHours())}.`}</h1>
          <p>
            {layout.hero.subtitle?.trim() || (pages.length === 0
              ? 'Nenhum espaço com conteúdo escrito ainda. Crie uma página e comece a escrever.'
              : `Você tem ${pending.length} ${pending.length === 1 ? 'item pendente' : 'itens pendentes'} em ${pages.length} ${pages.length === 1 ? 'espaço escrito' : 'espaços escritos'}.`)}
          </p>
        </div>
        <div className="dashboard__hero-actions">
          <Button variant="secondary" icon={<Settings2 size={16} />} onClick={() => setCustomizing((value) => !value)}>
            Personalizar
          </Button>
          <Button variant="primary" icon={<Plus size={16} />} onClick={() => {
            const id = actions.createPage()
            onNavigate({ kind: 'page', id })
          }}>
            Nova página
          </Button>
        </div>
      </header>

      {customizing && (
        <section className="dashboard-customize" aria-label="Personalizar dashboard">
          <div className="dashboard-customize__head">
            <div>
              <h2>Personalizar dashboard</h2>
              <p>Escolha um preset, ajuste o hero e adicione ou remova widgets. Tudo é salvo automaticamente.</p>
            </div>
            <Button variant="ghost" icon={<RotateCcw size={15} />} onClick={restoreLayout}>Restaurar padrão</Button>
          </div>

          <div className="dashboard-customize__section">
            <h3><LayoutTemplate size={15} /> Presets de layout</h3>
            <p className="dashboard-customize__hint">Presets mudam quais widgets aparecem, a ordem e o tamanho. Seu hero e sua nota rápida são mantidos.</p>
            <div className="dashboard-preset-grid">
              {DASHBOARD_PRESETS.map((preset) => {
                const active = activePresetId === preset.id
                return (
                  <button
                    key={preset.id}
                    type="button"
                    className={`dashboard-preset-card ${active ? 'is-active' : ''}`}
                    onClick={() => applyPreset(preset)}
                    aria-pressed={active}
                  >
                    <span className="dashboard-preset-card__name">{preset.name}</span>
                    <span className="dashboard-preset-card__desc">{preset.description}</span>
                    <span className="dashboard-preset-card__meta">{preset.widgets.filter((w) => w.visible).length} widgets</span>
                  </button>
                )
              })}
            </div>
          </div>

          <div className="dashboard-customize__section">
            <h3><Save size={15} /> Layouts salvos</h3>
            <p className="dashboard-customize__hint">Salve sua combinação atual de widgets, hero e nota rápida para reaplicar depois.</p>
            <div className="dashboard-saved-layouts__create">
              <input
                className="dashboard-saved-layouts__input"
                value={savedLayoutName}
                onChange={(e) => setSavedLayoutName(e.target.value)}
                placeholder="Nome do layout (ex.: Trabalho, Estudo...)"
                maxLength={60}
              />
              <Button variant="secondary" icon={<Save size={15} />} onClick={saveCurrentLayout} disabled={!savedLayoutName.trim()}>
                Salvar layout atual
              </Button>
            </div>
            {layout.savedLayouts.length > 0 ? (
              <div className="dashboard-saved-layouts__list">
                {layout.savedLayouts.map((item) => (
                  <div key={item.id} className="dashboard-saved-layouts__item">
                    <div className="dashboard-saved-layouts__info">
                      <strong>{item.name}</strong>
                      <small>{item.widgets.filter((w) => w.visible).length} widgets</small>
                    </div>
                    <div className="dashboard-customize__actions">
                      <Button variant="ghost" onClick={() => applySavedLayout(item.id)}>Aplicar</Button>
                      <Button variant="ghost" onClick={() => {
                        const nextName = window.prompt('Novo nome do layout:', item.name)
                        if (nextName) renameSavedLayout(item.id, nextName)
                      }}>Renomear</Button>
                      <button type="button" className="dashboard-customize__remove" onClick={() => deleteSavedLayout(item.id)} title="Excluir layout">
                        <Trash2 size={14} />
                        <span>Excluir</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="dashboard-customize__hint">Nenhum layout salvo ainda.</p>
            )}
          </div>

          <div className="dashboard-customize__section">
            <h3>Hero</h3>
            <div className="dashboard-customize__hero-grid">
              <Toggle label="Mostrar hero" checked={layout.hero.enabled} onChange={(enabled) => updateHero({ enabled })} />
              <label className="dashboard-customize__field">
                <span>Título (opcional)</span>
                <input value={layout.hero.title} onChange={(e) => updateHero({ title: e.target.value })} placeholder="Deixe vazio para usar a saudação" />
              </label>
              <label className="dashboard-customize__field">
                <span>Subtítulo (opcional)</span>
                <input value={layout.hero.subtitle} onChange={(e) => updateHero({ subtitle: e.target.value })} placeholder="Deixe vazio para usar o resumo padrão" />
              </label>
              <label className="dashboard-customize__field">
                <span>Imagem de capa</span>
                <select
                  value={layout.hero.imageKind && layout.hero.imageId ? `${layout.hero.imageKind}:${layout.hero.imageId}` : ''}
                  onChange={(e) => {
                    const value = e.target.value
                    if (!value) { updateHero({ imageKind: null, imageId: null }); return }
                    const [kind, id] = value.split(':') as ['gallery' | 'asset', string]
                    updateHero({ imageKind: kind, imageId: id })
                  }}
                >
                  <option value="">Sem imagem</option>
                  <optgroup label="Galeria">
                    {GALLERY.map((item) => <option key={item.id} value={`gallery:${item.id}`}>{item.name}</option>)}
                  </optgroup>
                  {state.assets.filter((a) => a.type.startsWith('image/')).length > 0 && (
                    <optgroup label="Seus assets">
                      {state.assets.filter((a) => a.type.startsWith('image/')).map((asset) => <option key={asset.id} value={`asset:${asset.id}`}>{asset.name}</option>)}
                    </optgroup>
                  )}
                </select>
              </label>
              <label className="dashboard-customize__field">
                <span>Overlay</span>
                <select value={layout.hero.overlay} onChange={(e) => updateHero({ overlay: e.target.value as typeof layout.hero.overlay })}>
                  <option value="dark">Escuro</option>
                  <option value="light">Claro</option>
                  <option value="none">Nenhum</option>
                </select>
              </label>
              <label className="dashboard-customize__field">
                <span>Intensidade do overlay ({layout.hero.overlayIntensity}%)</span>
                <input type="range" min={0} max={100} value={layout.hero.overlayIntensity} onChange={(e) => updateHero({ overlayIntensity: Number(e.target.value) })} />
              </label>
            </div>
          </div>

          <div className="dashboard-customize__section">
            <h3>Widgets ativos</h3>
            <p className="dashboard-customize__hint">
              Reordene, ajuste o tamanho ou remova widgets. Também é possível definir largura/altura em colunas e linhas; nos cards, arraste o canto inferior direito.
            </p>
            <div className="dashboard-customize__list">
              {layout.widgets.filter((widget) => widget.visible).map((widget, index, visibleList) => {
                const spans = widgetSpans(widget)
                return (
                  <div key={widget.id} className="dashboard-customize__item">
                    <div className="dashboard-customize__item-info">
                      <span className="dashboard-customize__item-name">{WIDGET_LABELS[widget.id]}</span>
                      <span className="dashboard-customize__item-size">
                        {widget.size === 'sm' ? 'Pequeno' : widget.size === 'wide' ? 'Grande' : 'Médio'} · {spans.colSpan} col × {spans.rowSpan} lin
                      </span>
                    </div>
                    <div className="dashboard-customize__actions">
                      <button type="button" className="dashboard-customize__size" onClick={() => cycleSize(widget.id)} title="Alterar tamanho">
                        {widget.size === 'sm' ? 'P' : widget.size === 'wide' ? 'G' : 'M'}
                      </button>
                      <label className="dashboard-customize__span">
                        <span>L</span>
                        <select
                          aria-label={`Largura de ${WIDGET_LABELS[widget.id]} em colunas`}
                          value={spans.colSpan}
                          onChange={(event) => updateWidgetSpans(widget.id, { colSpan: Number(event.target.value) })}
                        >
                          {COLUMN_OPTIONS.map((value) => <option key={value} value={value}>{value}</option>)}
                        </select>
                      </label>
                      <label className="dashboard-customize__span">
                        <span>A</span>
                        <select
                          aria-label={`Altura de ${WIDGET_LABELS[widget.id]} em linhas`}
                          value={spans.rowSpan}
                          onChange={(event) => updateWidgetSpans(widget.id, { rowSpan: Number(event.target.value) })}
                        >
                          {ROW_OPTIONS.map((value) => <option key={value} value={value}>{value}</option>)}
                        </select>
                      </label>
                      <IconButton label="Mover para cima" disabled={index === 0} onClick={() => moveWidget(widget.id, 'up')}><ArrowUp size={15} /></IconButton>
                      <IconButton label="Mover para baixo" disabled={index === visibleList.length - 1} onClick={() => moveWidget(widget.id, 'down')}><ArrowDown size={15} /></IconButton>
                      <button type="button" className="dashboard-customize__remove" onClick={() => removeWidget(widget.id)} title="Remover widget">
                        <EyeOff size={14} />
                        <span>Remover</span>
                      </button>
                    </div>
                  </div>
                )
              })}
            </div>

            {hiddenWidgets.length > 0 && (
              <div className="dashboard-customize__add">
                <h4>Adicionar widgets</h4>
                <p className="dashboard-customize__hint">Widgets disponíveis para colocar no seu dashboard.</p>
                <div className="dashboard-customize__add-grid">
                  {hiddenWidgets.map((widget) => (
                    <button key={widget.id} type="button" className="dashboard-customize__add-card" onClick={() => addWidget(widget.id)}>
                      <span className="dashboard-customize__add-name">{WIDGET_LABELS[widget.id]}</span>
                      <span className="dashboard-customize__add-action"><Plus size={14} /> Adicionar</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </section>
      )}

      <div className="widget-grid" ref={gridRef}>
        {layout.widgets.filter((w) => isVisible(w.id)).map((w) => {
          const spans = widgetSpans(w)
          const preview = resizePreview?.id === w.id ? resizePreview : null
          const colSpan = preview?.colSpan ?? spans.colSpan
          const rowSpan = preview?.rowSpan ?? spans.rowSpan
          const shellStyle = {
            '--col-span': colSpan,
            '--col-span-md': Math.min(colSpan, 6),
            '--row-span': rowSpan,
          } as CSSProperties
          return (
            <div
              key={w.id}
              className={`widget-shell ${dragWidgetId === w.id ? 'is-dragging' : ''} ${preview ? 'is-resizing' : ''}`}
              style={shellStyle}
              draggable
              onDragStart={(e) => {
                const target = e.target as HTMLElement
                if (target.closest('button, a, input, textarea, select, [contenteditable="true"]')) { e.preventDefault(); return }
                setDragWidgetId(w.id)
              }}
              onDragEnd={() => setDragWidgetId(null)}
              onDragOver={(e) => { if (dragWidgetId) e.preventDefault() }}
              onDrop={(e) => { e.preventDefault(); if (dragWidgetId) reorderWidgetsById(dragWidgetId, w.id); setDragWidgetId(null) }}
            >
              {renderWidget(w.id)}
              <div className="widget-shell__resize" aria-label="Redimensionar widget">
                <button
                  type="button"
                  className="widget-shell__grip"
                  aria-label={`Arraste para redimensionar ${WIDGET_LABELS[w.id]}`}
                  title={`Arraste para redimensionar · ${colSpan} col × ${rowSpan} lin`}
                  onPointerDown={(event) => startResize(event, w)}
                  onPointerMove={moveResize}
                  onPointerUp={(event) => endResize(event, true)}
                  onPointerCancel={(event) => endResize(event, false)}
                >
                  <Maximize2 size={13} />
                </button>
                <button type="button" className={w.size === 'sm' ? 'is-active' : ''} onClick={() => resizeWidget(w.id, 'sm')} title="Pequeno">P</button>
                <button type="button" className={w.size === 'md' ? 'is-active' : ''} onClick={() => resizeWidget(w.id, 'md')} title="Médio">M</button>
                <button type="button" className={w.size === 'wide' ? 'is-active' : ''} onClick={() => resizeWidget(w.id, 'wide')} title="Largo">G</button>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="stat">
      <strong>{value}</strong>
      <span>{label}</span>
    </div>
  )
}
