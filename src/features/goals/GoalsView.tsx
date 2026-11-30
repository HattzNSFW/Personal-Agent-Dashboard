import { useMemo, useState, type FormEvent } from 'react'
import { CheckCircle2, Circle, PauseCircle, Plus, Target, Trash2 } from 'lucide-react'
import type { Goal, GoalStatus } from '../../types/domain'
import { Button, IconButton } from '../../components/ui/Button'
import { EmptyState, Field, Input } from '../../components/ui/Controls'
import { ConfirmDialog } from '../../components/ui/Modal'
import { PresetsToolbar } from '../../components/ui/PresetsToolbar'
import { useWorkspace } from '../../state/context'
import { matchesQuery, sortBy, useViewPresets } from '../../lib/viewPresets'

const STATUS_LABEL: Record<GoalStatus, string> = { active: 'Ativo', paused: 'Pausado', done: 'Concluído' }

const FILTERS = [
  { id: 'all', label: 'Todos' },
  { id: 'active', label: 'Ativos' },
  { id: 'done', label: 'Concluídos' },
  { id: 'paused', label: 'Pausados' },
]

const SORTS = [
  { id: 'recent', label: 'Recentes' },
  { id: 'progress', label: 'Progresso' },
  { id: 'name', label: 'Nome' },
  { id: 'deadline', label: 'Prazo' },
]

export function GoalsView() {
  const { state, actions } = useWorkspace()
  const { filter, sort, query, density } = useViewPresets('goals').view
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [targetDate, setTargetDate] = useState('')
  const [deleteFor, setDeleteFor] = useState<Goal | null>(null)

  const stats = useMemo(() => {
    const total = state.goals.length
    const done = state.goals.filter((g) => g.status === 'done').length
    const active = state.goals.filter((g) => g.status === 'active').length
    return { total, done, active }
  }, [state.goals])

  const visibleGoals = useMemo(() => {
    const filtered = state.goals.filter((goal) => {
      if (filter === 'active' && goal.status !== 'active') return false
      if (filter === 'done' && goal.status !== 'done') return false
      if (filter === 'paused' && goal.status !== 'paused') return false
      return matchesQuery(query, [goal.title, goal.description, goal.targetDate, STATUS_LABEL[goal.status]])
    })
    return sortBy(filtered, sort, {
      recent: (goal) => goal.updatedAt,
      progress: (goal) => goal.progress,
      name: (goal) => goal.title,
      deadline: (goal) => goal.targetDate ?? '9999-12-31',
    })
  }, [state.goals, filter, sort, query])

  const compact = density === 'compact' ? 'is-compact' : ''

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const t = title.trim()
    if (!t) return
    actions.createGoal({ title: t, description: description.trim(), targetDate: targetDate || null })
    setTitle(''); setDescription(''); setTargetDate('')
  }

  return (
    <div className="content-inner module-view">
      <header className="module-view__header">
        <div>
          <span className="eyebrow">Personal OS</span>
          <h1>Objetivos</h1>
          <p>Defina metas reais, acompanhe progresso e mantenha o foco no que importa.</p>
        </div>
        <div className="module-view__summary">
          <span className="module-view__summary-value">{stats.active}</span>
          <span>ativos · {stats.done} concluídos</span>
        </div>
      </header>

      <form className="module-card module-form" onSubmit={submit}>
        <h2>Novo objetivo</h2>
        <div className="module-form__grid">
          <Field label="Objetivo"><Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Ex.: Lançar portfólio" maxLength={120} /></Field>
          <Field label="Data alvo (opcional)"><Input type="date" value={targetDate} onChange={(e) => setTargetDate(e.target.value)} /></Field>
        </div>
        <Field label="Descrição (opcional)"><Input value={description} onChange={(e) => setDescription(e.target.value)} placeholder="O que define sucesso?" maxLength={1000} /></Field>
        <div className="module-form__actions"><Button type="submit" variant="primary" icon={<Plus size={16} />}>Adicionar objetivo</Button></div>
      </form>

      <section className="module-card">
        <div className="module-card__head"><h2><Target size={17} /> Seus objetivos</h2><span className="badge">{visibleGoals.length}</span></div>
        <PresetsToolbar area="goals" filters={FILTERS} sorts={SORTS} placeholder="Buscar objetivos..." />
        {visibleGoals.length ? (
          <ul className={`module-list ${compact}`}>
            {visibleGoals.map((goal) => (
              <li key={goal.id} className={`module-row ${goal.status === 'done' ? 'is-done' : ''}`}>
                <div className="module-row__body">
                  <div className="module-row__title">
                    <strong>{goal.title}</strong>
                    <span className={`status-pill status-pill--${goal.status}`}>{STATUS_LABEL[goal.status]}</span>
                  </div>
                  {goal.description && <p className="module-row__desc">{goal.description}</p>}
                  <div className="goal-meta">
                    <label className="goal-progress">
                      <span>Progresso {goal.progress}%</span>
                      <input type="range" min={0} max={100} value={goal.progress} onChange={(e) => actions.updateGoal(goal.id, { progress: Number(e.target.value) })} />
                    </label>
                    {goal.targetDate && <small className="muted">Alvo: {goal.targetDate}</small>}
                  </div>
                </div>
                <div className="module-row__actions">
                  <IconButton label="Marcar ativo" onClick={() => actions.updateGoal(goal.id, { status: 'active' })}><Circle size={16} /></IconButton>
                  <IconButton label="Pausar" onClick={() => actions.updateGoal(goal.id, { status: 'paused' })}><PauseCircle size={16} /></IconButton>
                  <IconButton label="Concluir" onClick={() => actions.updateGoal(goal.id, { status: 'done', progress: 100 })}><CheckCircle2 size={16} /></IconButton>
                  <IconButton label="Excluir" onClick={() => setDeleteFor(goal)}><Trash2 size={16} /></IconButton>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState
            icon={<Target size={22} />}
            title={state.goals.length ? 'Nenhum objetivo corresponde' : 'Nenhum objetivo ainda'}
            description={state.goals.length ? 'Ajuste os filtros ou a busca para ver seus objetivos.' : 'Crie um objetivo para acompanhar seu progresso de forma real.'}
          />
        )}
      </section>

      <ConfirmDialog open={!!deleteFor} title={`Excluir “${deleteFor?.title ?? ''}”?`} description="Este objetivo será removido deste navegador." confirmLabel="Excluir" onCancel={() => setDeleteFor(null)} onConfirm={() => { if (deleteFor) actions.deleteGoal(deleteFor.id); setDeleteFor(null) }} />
    </div>
  )
}
