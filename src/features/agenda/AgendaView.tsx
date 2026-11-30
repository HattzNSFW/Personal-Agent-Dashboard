import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { CalendarClock, Clock3, Pencil, Plus, Sparkles, Trash2, X } from 'lucide-react'
import type { AgendaEntry, ID } from '../../types/domain'
import { Button, IconButton } from '../../components/ui/Button'
import { EmptyState, Field, Input, Textarea } from '../../components/ui/Controls'
import { ConfirmDialog } from '../../components/ui/Modal'
import { PresetsToolbar } from '../../components/ui/PresetsToolbar'
import { useWorkspace } from '../../state/context'
import {
  dateKey, describeDate, findConflict, formatSlots, freeSlots, isValidDateKey,
  sortAgenda, type AgendaInput,
} from '../../lib/schedule'
import { setWorkWindow, workWindow } from '../../lib/memory'
import { matchesQuery, sortBy, useViewPresets } from '../../lib/viewPresets'

interface AgendaViewProps {
  onOpenAI: () => void
}

interface Draft {
  title: string
  date: string
  start: string
  end: string
  pageId: string
  notes: string
}

const FILTERS = [
  { id: 'all', label: 'Todos' },
  { id: 'today', label: 'Hoje' },
  { id: 'upcoming', label: 'Próximos' },
  { id: 'past', label: 'Passados' },
]

const SORTS = [
  { id: 'date', label: 'Data' },
  { id: 'title', label: 'Título' },
]

function emptyDraft(date = dateKey(new Date())): Draft {
  return { title: '', date, start: '09:00', end: '10:00', pageId: '', notes: '' }
}

export function AgendaView({ onOpenAI }: AgendaViewProps) {
  const { state, actions } = useWorkspace()
  const { filter, sort, query, density } = useViewPresets('agenda').view
  const [draft, setDraft] = useState<Draft>(() => emptyDraft())
  const [editingId, setEditingId] = useState<ID | null>(null)
  const [deleteFor, setDeleteFor] = useState<AgendaEntry | null>(null)
  const [windowStart, setWindowStart] = useState(() => workWindow(state.agentMemory).start)
  const [windowEnd, setWindowEnd] = useState(() => workWindow(state.agentMemory).end)

  useEffect(() => {
    const current = workWindow(state.agentMemory)
    setWindowStart(current.start)
    setWindowEnd(current.end)
  }, [state.agentMemory])

  const pageMap = useMemo(() => new Map(state.pages.map((page) => [page.id, page])), [state.pages])
  const allEntries = useMemo(() => sortAgenda(state.agenda), [state.agenda])
  const today = dateKey(new Date())
  const todayCount = allEntries.filter((entry) => entry.date === today).length

  const entries = useMemo(() => {
    const filtered = allEntries.filter((entry) => {
      if (filter === 'today' && entry.date !== today) return false
      if (filter === 'upcoming' && entry.date <= today) return false
      if (filter === 'past' && entry.date >= today) return false
      return matchesQuery(query, [
        entry.title,
        entry.date,
        entry.start,
        entry.end,
        entry.notes,
        pageMap.get(entry.pageId ?? '')?.title,
      ])
    })
    return sortBy(filtered, sort, {
      date: (entry) => -new Date(`${entry.date}T${entry.start}:00`).getTime(),
      title: (entry) => entry.title,
    })
  }, [allEntries, filter, sort, query, today, pageMap])

  const candidate: AgendaInput = {
    title: draft.title.trim() || 'Compromisso',
    date: isValidDateKey(draft.date) ? draft.date : today,
    start: draft.start,
    end: draft.end,
    pageId: draft.pageId || null,
    notes: draft.notes.trim(),
  }
  const conflict = findConflict(
    state.agenda.filter((entry) => entry.id !== editingId),
    candidate,
  )
  const slots = useMemo(
    () => freeSlots(state.agenda, candidate.date, { start: windowStart, end: windowEnd }),
    [state.agenda, candidate.date, windowStart, windowEnd],
  )
  const groups = useMemo(() => {
    const byDate = new Map<string, AgendaEntry[]>()
    for (const entry of entries) {
      byDate.set(entry.date, [...(byDate.get(entry.date) ?? []), entry])
    }
    return [...byDate.entries()]
  }, [entries])

  const compact = density === 'compact' ? 'is-compact' : ''

  const saveWindow = () => {
    const next = setWorkWindow(state.agentMemory, windowStart, windowEnd)
    if (next === state.agentMemory) {
      actions.notify('A janela precisa terminar depois do início.')
      return
    }
    actions.setAgentMemory(next)
    actions.notify(`Janela de horários livres: ${next.window.start} às ${next.window.end}.`)
  }

  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (!draft.title.trim() || !isValidDateKey(draft.date)) {
      actions.notify('Preencha o título e escolha uma data válida.')
      return
    }
    if (conflict) {
      actions.notify(`Horário já ocupado por “${conflict.title}”. Escolha outro intervalo.`)
      return
    }
    if (editingId) actions.updateAgendaEntry(editingId, candidate)
    else actions.addAgendaEntry(candidate)
    setDraft(emptyDraft(draft.date))
    setEditingId(null)
  }

  const startEdit = (entry: AgendaEntry) => {
    setEditingId(entry.id)
    setDraft({
      title: entry.title,
      date: entry.date,
      start: entry.start,
      end: entry.end,
      pageId: entry.pageId ?? '',
      notes: entry.notes,
    })
  }

  const resetForm = () => {
    setEditingId(null)
    setDraft(emptyDraft())
  }

  return (
    <div className="content-inner agenda">
      <header className="agenda__header">
        <div>
          <span className="eyebrow">Organização local</span>
          <h1>Agenda</h1>
          <p>
            Compromissos com data, horário e duração. Tudo fica neste navegador e entra no seu backup.
          </p>
        </div>
        <div className="agenda__summary">
          <span>Hoje</span>
          <strong>{todayCount}</strong>
          <small>{todayCount === 1 ? 'compromisso' : 'compromissos'}</small>
        </div>
      </header>

      <div className="agenda__grid">
        <section className="agenda-card">
          <div className="agenda-card__head">
            <span className="agenda-card__icon"><CalendarClock size={17} /></span>
            <div>
              <h2>{editingId ? 'Editar compromisso' : 'Novo compromisso'}</h2>
              <p>Escolha o espaço para ligar o horário a um projeto.</p>
            </div>
          </div>
          <form className="agenda-form" onSubmit={submit}>
            <Field label="O que você vai fazer">
              <Input
                value={draft.title}
                onChange={(event) => setDraft((current) => ({ ...current, title: event.target.value }))}
                placeholder="Ex.: reunião de planejamento"
                maxLength={200}
              />
            </Field>
            <div className="agenda-form__row">
              <Field label="Data">
                <Input
                  type="date"
                  value={draft.date}
                  onChange={(event) => setDraft((current) => ({ ...current, date: event.target.value }))}
                />
              </Field>
              <Field label="Início">
                <Input
                  type="time"
                  value={draft.start}
                  onChange={(event) => setDraft((current) => ({ ...current, start: event.target.value }))}
                />
              </Field>
              <Field label="Fim">
                <Input
                  type="time"
                  value={draft.end}
                  onChange={(event) => setDraft((current) => ({ ...current, end: event.target.value }))}
                />
              </Field>
            </div>
            <Field label="Espaço" hint="Opcional. Ajuda a Personal AI a entender onde esse horário se encaixa.">
              <select
                className="input"
                value={draft.pageId}
                onChange={(event) => setDraft((current) => ({ ...current, pageId: event.target.value }))}
              >
                <option value="">Sem espaço associado</option>
                {state.pages.map((page) => (
                  <option key={page.id} value={page.id}>{page.icon} {page.title}</option>
                ))}
              </select>
            </Field>
            <Field label="Notas" hint="Opcional.">
              <Textarea
                rows={2}
                value={draft.notes}
                onChange={(event) => setDraft((current) => ({ ...current, notes: event.target.value }))}
                placeholder="Detalhes, local ou participantes"
                maxLength={2000}
              />
            </Field>
            {conflict && (
              <p className="agenda-form__warning" role="status">
                Conflito com “{conflict.title}” ({conflict.start}–{conflict.end}). Escolha outro horário.
              </p>
            )}
            <div className="agenda-form__actions">
              <Button type="submit" variant="primary" icon={editingId ? <Clock3 size={15} /> : <Plus size={15} />}>
                {editingId ? 'Salvar alterações' : 'Adicionar à agenda'}
              </Button>
              {editingId && (
                <Button type="button" icon={<X size={15} />} onClick={resetForm}>Cancelar edição</Button>
              )}
            </div>
          </form>
        </section>

        <section className="agenda-card agenda-card--slots">
          <div className="agenda-card__head">
            <span className="agenda-card__icon"><Clock3 size={17} /></span>
            <div>
              <h2>Horários livres</h2>
              <p>Use sua janela padrão para saber quando há tempo disponível.</p>
            </div>
          </div>
          <div className="agenda-window">
            <Field label="Janela começa">
              <Input type="time" value={windowStart} onChange={(event) => setWindowStart(event.target.value)} />
            </Field>
            <Field label="Janela termina">
              <Input type="time" value={windowEnd} onChange={(event) => setWindowEnd(event.target.value)} />
            </Field>
            <Button type="button" onClick={saveWindow}>Salvar janela</Button>
          </div>
          <p className="agenda-card__date">
            {describeDate(candidate.date)} · {formatSlots(slots) || 'sem horários livres de 30 minutos'}
          </p>
          {slots.length ? (
            <div className="agenda-slots">
              {slots.map((slot) => (
                <button
                  key={`${slot.start}-${slot.end}`}
                  type="button"
                  onClick={() => setDraft((current) => ({ ...current, start: slot.start, end: slot.end }))}
                >
                  {slot.start}–{slot.end}
                </button>
              ))}
            </div>
          ) : (
            <p className="agenda-card__note">Ajuste a janela ou remova um compromisso para abrir espaço.</p>
          )}
          <Button type="button" variant="ghost" icon={<Sparkles size={15} />} onClick={onOpenAI}>
            Perguntar à Personal AI
          </Button>
        </section>
      </div>

      <section className="agenda-section">
        <div className="agenda-section__head">
          <h2>Compromissos</h2>
          <small>{entries.length}</small>
        </div>
        <PresetsToolbar area="agenda" filters={FILTERS} sorts={SORTS} placeholder="Buscar compromissos..." />
        {groups.length ? groups.map(([date, items]) => (
          <div className="agenda-day" key={date}>
            <div className="agenda-day__head">
              <strong>{describeDate(date)}</strong>
              <small>{items.length} {items.length === 1 ? 'compromisso' : 'compromissos'}</small>
            </div>
            <ul className={`agenda-list ${compact}`}>
              {items.map((entry) => {
                const page = entry.pageId ? pageMap.get(entry.pageId) : undefined
                return (
                  <li key={entry.id} className="agenda-entry">
                    <div className="agenda-entry__time">
                      <strong>{entry.start}</strong>
                      <span>{entry.end}</span>
                    </div>
                    <div className="agenda-entry__body">
                      <strong>{entry.title}</strong>
                      <small>
                        {page ? `${page.icon} ${page.title}` : 'Sem espaço associado'}
                        {entry.notes ? ` · ${entry.notes}` : ''}
                      </small>
                    </div>
                    <div className="agenda-entry__actions">
                      <IconButton label={`Editar ${entry.title}`} onClick={() => startEdit(entry)}>
                        <Pencil size={14} />
                      </IconButton>
                      <IconButton label={`Cancelar ${entry.title}`} onClick={() => setDeleteFor(entry)}>
                        <Trash2 size={14} />
                      </IconButton>
                    </div>
                  </li>
                )
              })}
            </ul>
          </div>
        )) : (
          <EmptyState
            icon={<CalendarClock size={22} />}
            title={state.agenda.length ? 'Nenhum compromisso corresponde' : 'Nenhum compromisso'}
            description={state.agenda.length
              ? 'Ajuste os filtros ou a busca para ver os compromissos.'
              : 'Adicione um horário acima ou peça à Personal AI para agendar algo por você.'}
          />
        )}
      </section>

      <ConfirmDialog
        open={deleteFor !== null}
        title="Cancelar compromisso?"
        description={`“${deleteFor?.title ?? ''}” será removido da agenda local. Essa ação não pode ser desfeita.`}
        confirmLabel="Cancelar compromisso"
        onCancel={() => setDeleteFor(null)}
        onConfirm={() => {
          if (deleteFor) actions.deleteAgendaEntry(deleteFor.id)
          setDeleteFor(null)
        }}
      />
    </div>
  )
}
