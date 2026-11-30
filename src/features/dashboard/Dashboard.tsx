import { useMemo } from 'react'
import {
  ArrowRight, CalendarCheck2, CalendarClock, CheckCircle2, Clock3, Compass, LayoutGrid, ListTodo,
  Plus, Sparkles, Star, StickyNote, Target, TrendingUp,
} from 'lucide-react'
import type { Block, DashboardWidgetId, Page } from '../../types/domain'
import { Button } from '../../components/ui/Button'
import { EmptyState } from '../../components/ui/Controls'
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
import type { View } from '../../components/layout/Sidebar'
import { MusicWidget } from './MusicWidget'

type FixedWidgetId = DashboardWidgetId | 'music'
type WidgetSize = 'sm' | 'md' | 'wide'

/** Widgets fixos: mesma ordem e tamanho para todo mundo, sem painel de personalização. */
const FIXED_WIDGETS: Array<{ id: FixedWidgetId; size: WidgetSize }> = [
  { id: 'overview', size: 'wide' },
  { id: 'music', size: 'wide' },
  { id: 'tasks', size: 'md' },
  { id: 'routines', size: 'md' },
  { id: 'agenda', size: 'md' },
  { id: 'goals', size: 'md' },
  { id: 'progress', size: 'md' },
  { id: 'activity-chart', size: 'md' },
  { id: 'spaces-chart', size: 'md' },
  { id: 'calendar', size: 'md' },
  { id: 'upcoming-dates', size: 'md' },
  { id: 'recent', size: 'md' },
  { id: 'quick-access', size: 'md' },
  { id: 'ai', size: 'md' },
]

interface DashboardProps {
  onNavigate: (view: View) => void
  onOpenAI: () => void
}

interface TaskEntry {
  block: Block
  page: Page
}

const dateKeyPattern = /data|prazo|dia|vencimento/i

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
  const layout = state.preferences.dashboard ?? DEFAULT_DASHBOARD_LAYOUT
  const heroAssetUrl = useAssetUrl(layout.hero.imageKind === 'asset' ? layout.hero.imageId : null)
  const heroGallerySrc = layout.hero.imageKind === 'gallery' ? GALLERY.find((item) => item.id === layout.hero.imageId)?.src ?? null : null
  const heroImageSrc = heroAssetUrl ?? heroGallerySrc

  const isVisible = (id: FixedWidgetId) => {
    if (id === 'progress' && !(showMetric('Progresso de hábitos') || showMetric('Tarefas concluídas'))) return false
    if ((id === 'activity-chart' || id === 'recent') && !showMetric('Atividade recente')) return false
    return true
  }

  const renderWidget = (id: FixedWidgetId) => {
    const size = FIXED_WIDGETS.find((widget) => widget.id === id)?.size ?? 'md'
    const sizeClass = `widget--${size}`
    switch (id) {
      case 'music':
        return <MusicWidget key={id} sizeClass={sizeClass} />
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
          <Button variant="primary" icon={<Plus size={16} />} onClick={() => {
            const id = actions.createPage()
            onNavigate({ kind: 'page', id })
          }}>
            Nova página
          </Button>
        </div>
      </header>

      <div className="widget-grid">
        {FIXED_WIDGETS.filter((widget) => isVisible(widget.id)).map((widget) => renderWidget(widget.id))}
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
