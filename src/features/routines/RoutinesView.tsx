import { useMemo, useState, type FormEvent } from 'react'
import { CalendarCheck2, Check, Flame, Pencil, Plus, Repeat2, Trash2, X } from 'lucide-react'
import type { ID, Priority, RecurringTask, RecurrenceKind } from '../../types/domain'
import { Button, IconButton } from '../../components/ui/Button'
import { EmptyState, Field, Input, Segmented } from '../../components/ui/Controls'
import { ConfirmDialog } from '../../components/ui/Modal'
import { PresetsToolbar } from '../../components/ui/PresetsToolbar'
import { useWorkspace } from '../../state/context'
import type { RoutineInput } from '../../lib/routines'
import {
  dueTasks, formatRecurrence, isTaskDone, RECURRENCE_LABELS, routineSummary,
  streakFor, todayKey, WEEKDAY_LABELS,
} from '../../lib/routines'
import { matchesQuery, sortBy, useViewPresets } from '../../lib/viewPresets'

const PRIORITY_LABELS: Record<Priority, string> = { 1: 'Padrão', 2: 'Média', 3: 'Maior' }

const PRIORITIES: Array<{ value: Priority; label: string }> = [
  { value: 1, label: 'Padrão' },
  { value: 2, label: 'Média' },
  { value: 3, label: 'Maior' },
]

const RECURRENCES: Array<{ value: RecurrenceKind; label: string }> = [
  { value: 'daily', label: 'Todo dia' },
  { value: 'weekly', label: 'Semanal' },
  { value: 'interval', label: 'A cada N dias' },
]

const FILTERS = [
  { id: 'all', label: 'Todas' },
  { id: 'today', label: 'Hoje' },
  { id: 'done', label: 'Concluídas' },
  { id: 'pending', label: 'Pendentes' },
]

const SORTS = [
  { id: 'name', label: 'Nome' },
  { id: 'recurrence', label: 'Recorrência' },
]

export function RoutinesView() {
  const { state, actions } = useWorkspace()
  const { filter, sort, query, density } = useViewPresets('routines').view
  const { routines } = state
  const [text, setText] = useState('')
  const [priority, setPriority] = useState<Priority>(1)
  const [recurrence, setRecurrence] = useState<RecurrenceKind>('daily')
  const [weekdays, setWeekdays] = useState<number[]>([1, 2, 3, 4, 5])
  const [intervalDays, setIntervalDays] = useState(2)
  const [editingId, setEditingId] = useState<ID | null>(null)
  const [deleteFor, setDeleteFor] = useState<RecurringTask | null>(null)

  const key = todayKey()
  const today = useMemo(() => dueTasks(routines.tasks, key), [routines.tasks, key])
  const summary = useMemo(() => routineSummary(routines.tasks, routines.history, key), [routines.tasks, routines.history, key])
  const todayIds = useMemo(() => new Set(today.map((task) => task.id)), [today])

  const filteredTasks = useMemo(() => {
    const filtered = routines.tasks.filter((task) => {
      const doneToday = isTaskDone(task, routines.history, key)
      if (filter === 'today' && !todayIds.has(task.id)) return false
      if (filter === 'done' && !doneToday) return false
      if (filter === 'pending' && (!todayIds.has(task.id) || doneToday)) return false
      return matchesQuery(query, [
        task.text,
        RECURRENCE_LABELS[task.recurrence],
        formatRecurrence(task),
        PRIORITY_LABELS[task.priority],
        task.weekdays.join(','),
        task.intervalDays,
      ])
    })
    return sortBy(filtered, sort, {
      recent: (task) => task.createdAt,
      name: (task) => task.text,
      recurrence: (task) => RECURRENCE_LABELS[task.recurrence],
    })
  }, [routines.tasks, routines.history, filter, sort, query, key, todayIds])

  const visibleToday = filteredTasks.filter((task) => todayIds.has(task.id))
  const visibleOther = filteredTasks.filter((task) => !todayIds.has(task.id))
  const visibleDone = visibleToday.filter((task) => isTaskDone(task, routines.history, key)).length
  const noCriteria = filter === 'all' && !query.trim()
  const compact = density === 'compact' ? 'is-compact' : ''

  const resetForm = () => {
    setText('')
    setPriority(1)
    setRecurrence('daily')
    setWeekdays([1, 2, 3, 4, 5])
    setIntervalDays(2)
    setEditingId(null)
  }

  const startEdit = (task: RecurringTask) => {
    setText(task.text)
    setPriority(task.priority)
    setRecurrence(task.recurrence)
    setWeekdays(task.weekdays)
    setIntervalDays(task.intervalDays || 2)
    setEditingId(task.id)
    document.querySelector('.routines__form input')?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }

  const submit = (event: FormEvent) => {
    event.preventDefault()
    const trimmed = text.trim()
    if (!trimmed) return
    if (recurrence === 'weekly' && weekdays.length === 0) {
      actions.notify('Escolha pelo menos um dia da semana.')
      return
    }
    const input: RoutineInput = {
      text: trimmed,
      priority,
      recurrence,
      weekdays: recurrence === 'weekly' ? weekdays : [],
      intervalDays: recurrence === 'interval' ? intervalDays : undefined,
    }
    if (editingId) actions.updateRoutine(editingId, input)
    else actions.addRoutine(input)
    resetForm()
  }

  const toggleWeekday = (day: number) => {
    setWeekdays((current) => current.includes(day)
      ? current.filter((entry) => entry !== day)
      : [...current, day].sort())
  }

  const renderActions = (task: RecurringTask) => (
    <div className="routine-row__actions">
      <IconButton label={`Editar ${task.text}`} onClick={() => startEdit(task)}><Pencil size={15} /></IconButton>
      <IconButton label={`Excluir ${task.text}`} onClick={() => setDeleteFor(task)}><Trash2 size={15} /></IconButton>
    </div>
  )

  const streakBadge = (task: RecurringTask) => {
    const streak = streakFor(task, routines.history, key)
    if (!streak) return null
    return (
      <span className="routine-streak" title={`${streak} ${streak === 1 ? 'dia seguido' : 'dias seguidos'}`}>
        <Flame size={13} /> {streak}
      </span>
    )
  }

  return (
    <div className="content-inner routines">
      <header className="routines__header">
        <div>
          <span className="eyebrow">Personal OS</span>
          <h1>Rotinas</h1>
          <p>Tarefas que voltam em ciclos. Tudo é salvo apenas neste navegador.</p>
        </div>
        <div className="routines__summary" aria-label="Resumo de hoje">
          <span className="routines__summary-value">{summary.done}/{summary.due}</span>
          <span>concluídas hoje</span>
          <div className="routines__progress"><i style={{ width: `${summary.percent}%` }} /></div>
        </div>
      </header>

      <form className="routines__form" onSubmit={submit}>
        <div className="routines__form-head">
          <h2>{editingId ? 'Editar rotina' : 'Nova rotina'}</h2>
          {editingId && (
            <Button type="button" variant="ghost" size="sm" icon={<X size={14} />} onClick={resetForm}>Cancelar</Button>
          )}
        </div>
        <Field label="O que você quer repetir?" hint="Ex.: caminhar, revisar finanças, ler antes de dormir.">
          <Input
            value={text}
            onChange={(event) => setText(event.target.value)}
            placeholder="Nome da rotina"
            maxLength={160}
          />
        </Field>
        <div className="routines__form-grid">
          <Field label="Prioridade">
            <Segmented
              ariaLabel="Prioridade da rotina"
              value={priority}
              options={PRIORITIES}
              onChange={setPriority}
            />
          </Field>
          <Field label="Recorrência">
            <Segmented
              ariaLabel="Recorrência da rotina"
              value={recurrence}
              options={RECURRENCES}
              onChange={setRecurrence}
            />
          </Field>
          {recurrence === 'weekly' && (
            <Field label="Dias da semana" hint="Selecione um ou mais dias.">
              <div className="weekday-grid">
                {WEEKDAY_LABELS.map((label, day) => (
                  <button
                    key={label}
                    type="button"
                    className={weekdays.includes(day) ? 'is-active' : ''}
                    aria-pressed={weekdays.includes(day)}
                    onClick={() => toggleWeekday(day)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </Field>
          )}
          {recurrence === 'interval' && (
            <Field label="Intervalo em dias" hint="O ciclo começa no dia da criação.">
              <Input
                type="number"
                min={1}
                max={365}
                value={intervalDays}
                onChange={(event) => setIntervalDays(Number(event.target.value) || 1)}
              />
            </Field>
          )}
        </div>
        <div className="routines__form-actions">
          <Button type="submit" variant="primary" icon={editingId ? <Check size={16} /> : <Plus size={16} />}>
            {editingId ? 'Salvar alterações' : 'Adicionar rotina'}
          </Button>
          <span className="muted">{RECURRENCE_LABELS[recurrence]} · prioridade {PRIORITY_LABELS[priority]}</span>
        </div>
      </form>

      <PresetsToolbar area="routines" filters={FILTERS} sorts={SORTS} placeholder="Buscar rotinas..." />

      <section className="routines__section">
        <div className="routines__section-head">
          <div>
            <h2><CalendarCheck2 size={17} /> Hoje</h2>
            <p>Rotinas que devem ser feitas hoje.</p>
          </div>
          <span className="badge">{visibleDone} de {visibleToday.length}</span>
        </div>
        {visibleToday.length ? (
          <ul className={`routine-list ${compact}`}>
            {visibleToday.map((task) => {
              const done = isTaskDone(task, routines.history, key)
              return (
                <li key={task.id} className={`routine-row ${done ? 'is-done' : ''}`}>
                  <button
                    type="button"
                    className="routine-check"
                    aria-label={done ? `Desmarcar ${task.text}` : `Concluir ${task.text}`}
                    aria-pressed={done}
                    onClick={() => actions.toggleRoutineDone(task.id)}
                  >
                    {done && <Check size={14} />}
                  </button>
                  <div className="routine-row__body">
                    <strong>{task.text}</strong>
                    <small>{formatRecurrence(task)} · prioridade {PRIORITY_LABELS[task.priority]}</small>
                  </div>
                  <span className={`routine-priority routine-priority--${task.priority}`} title={`Prioridade ${PRIORITY_LABELS[task.priority]}`}>
                    {task.priority}
                  </span>
                  {streakBadge(task)}
                  {renderActions(task)}
                </li>
              )
            })}
          </ul>
        ) : (
          <EmptyState
            icon={<Repeat2 size={22} />}
            title={routines.tasks.length ? (noCriteria ? 'Nenhuma rotina para hoje' : 'Nenhuma rotina corresponde') : 'Nenhuma rotina ainda'}
            description={routines.tasks.length
              ? (noCriteria
                ? 'Suas rotinas semanais ou de intervalo voltam em outros dias.'
                : 'Ajuste os filtros ou a busca para ver suas rotinas.')
              : 'Crie uma rotina acima para acompanhar seus ciclos aqui.'}
          />
        )}
      </section>

      {visibleOther.length > 0 && (
        <section className="routines__section">
          <div className="routines__section-head">
            <div>
              <h2><Repeat2 size={17} /> Outras rotinas</h2>
              <p>Fora do ciclo de hoje.</p>
            </div>
          </div>
          <ul className={`routine-list ${compact}`}>
            {visibleOther.map((task) => (
              <li key={task.id} className="routine-row">
                <span className="routine-check is-empty" aria-hidden="true" />
                <div className="routine-row__body">
                  <strong>{task.text}</strong>
                  <small>{formatRecurrence(task)} · prioridade {PRIORITY_LABELS[task.priority]}</small>
                </div>
                <span className={`routine-priority routine-priority--${task.priority}`}>{task.priority}</span>
                {streakBadge(task)}
                {renderActions(task)}
              </li>
            ))}
          </ul>
        </section>
      )}

      <ConfirmDialog
        open={deleteFor !== null}
        title={`Excluir “${deleteFor?.text ?? ''}”?`}
        description="A rotina e todo o seu histórico de conclusões serão removidos deste navegador."
        confirmLabel="Excluir"
        onCancel={() => setDeleteFor(null)}
        onConfirm={() => {
          if (deleteFor) {
            actions.deleteRoutine(deleteFor.id)
            if (editingId === deleteFor.id) resetForm()
          }
          setDeleteFor(null)
        }}
      />
    </div>
  )
}
