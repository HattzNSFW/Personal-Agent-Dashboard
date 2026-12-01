import { useMemo, useState, type FormEvent } from 'react'
import { Check, Flame, Plus, Trash2 } from 'lucide-react'
import type { Habit } from '../../types/domain'
import { Button, IconButton } from '../../components/ui/Button'
import { EmptyState, Field, Input, Segmented } from '../../components/ui/Controls'
import { ConfirmDialog } from '../../components/ui/Modal'
import { useWorkspace } from '../../state/context'

function todayKey() {
  const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
function lastNDays(n: number) {
  const days: string[] = []
  const now = new Date()
  for (let i = n - 1; i >= 0; i--) { const d = new Date(now); d.setDate(now.getDate() - i); days.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`) }
  return days
}
function streak(habit: Habit) {
  let s = 0
  const d = new Date()
  for (;;) {
    const k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
    if (habit.checkins[k]) { s++; d.setDate(d.getDate() - 1) } else break
  }
  return s
}

export function HabitsView() {
  const { state, actions } = useWorkspace()
  const [name, setName] = useState('')
  const [cadence, setCadence] = useState<Habit['cadence']>('daily')
  const [targetPerWeek, setTargetPerWeek] = useState(3)
  const [deleteFor, setDeleteFor] = useState<Habit | null>(null)
  const key = todayKey()
  const days = useMemo(() => lastNDays(7), [])

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const n = name.trim()
    if (!n) return
    actions.createHabit({ name: n, cadence, targetPerWeek: cadence === 'weekly' ? targetPerWeek : 7 })
    setName('')
  }

  return (
    <div className="content-inner module-view">
      <header className="module-view__header">
        <div>
          <span className="eyebrow">Personal OS</span>
          <h1>Hábitos</h1>
          <p>Acompanhe hábitos com check-ins diários e sequência real.</p>
        </div>
        <div className="module-view__summary"><span className="module-view__summary-value">{state.habits.filter((h) => !h.archived).length}</span><span>hábitos ativos</span></div>
      </header>

      <form className="module-card module-form" onSubmit={submit}>
        <h2>Novo hábito</h2>
        <div className="module-form__grid">
          <Field label="Nome do hábito"><Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex.: Ler 20 min" maxLength={120} /></Field>
          <Field label="Cadência">
            <Segmented ariaLabel="Cadência" value={cadence} options={[{ value: 'daily', label: 'Diário' }, { value: 'weekly', label: 'Semanal' }]} onChange={setCadence} />
          </Field>
          {cadence === 'weekly' && <Field label="Meta por semana"><Input type="number" min={1} max={7} value={targetPerWeek} onChange={(e) => setTargetPerWeek(Number(e.target.value) || 1)} /></Field>}
        </div>
        <div className="module-form__actions"><Button type="submit" variant="primary" icon={<Plus size={16} />}>Adicionar hábito</Button></div>
      </form>

      <section className="module-card">
        <div className="module-card__head"><h2><Check size={17} /> Check-ins</h2><span className="badge">{key}</span></div>
        {state.habits.length ? (
          <ul className="module-list">
            {state.habits.map((habit) => {
              const doneToday = !!habit.checkins[key]
              const s = streak(habit)
              return (
                <li key={habit.id} className={`module-row ${doneToday ? 'is-done' : ''}`}>
                  <button type="button" className="routine-check" aria-pressed={doneToday} aria-label={`Marcar ${habit.name}`} onClick={() => actions.toggleHabitCheckin(habit.id, key)}>{doneToday && <Check size={14} />}</button>
                  <div className="module-row__body">
                    <div className="module-row__title"><strong>{habit.name}</strong>{s > 0 && <span className="routine-streak"><Flame size={13} /> {s}</span>}</div>
                    <small className="muted">{habit.cadence === 'daily' ? 'Diário' : `${habit.targetPerWeek}x/semana`}</small>
                    <div className="habit-week" aria-label="Últimos 7 dias">
                      {days.map((d) => <span key={d} className={`habit-dot ${habit.checkins[d] ? 'is-on' : ''}`} title={d} />)}
                    </div>
                  </div>
                  <div className="module-row__actions">
                    <IconButton label="Excluir" onClick={() => setDeleteFor(habit)}><Trash2 size={16} /></IconButton>
                  </div>
                </li>
              )
            })}
          </ul>
        ) : <EmptyState icon={<Check size={22} />} title="Nenhum hábito ainda" description="Crie um hábito e marque seus check-ins diariamente." />}
      </section>

      <ConfirmDialog open={!!deleteFor} title={`Excluir “${deleteFor?.name ?? ''}”?`} description="O hábito e seus check-ins serão removidos." confirmLabel="Excluir" onCancel={() => setDeleteFor(null)} onConfirm={() => { if (deleteFor) actions.deleteHabit(deleteFor.id); setDeleteFor(null) }} />
    </div>
  )
}
