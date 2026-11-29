import { useMemo, useState } from 'react'
import type { Block, ChartKind, ID, Page, SetupAnswers } from '../../types/domain'
import {
  chartData, toDateKey, type CalendarEvent, type ChartDatum, type ChartTone,
} from '../../lib/analytics'

const RADIUS = 34
const CIRCUMFERENCE = 2 * Math.PI * RADIUS
const WEEKDAYS = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S']

function toneColor(tone: ChartTone): string {
  if (tone === 'success') return 'var(--success)'
  if (tone === 'warning') return 'var(--warning)'
  if (tone === 'muted') return 'var(--border-strong)'
  return 'var(--accent)'
}

export function DonutChart({ data, center }: { data: ChartDatum[]; center?: string }) {
  const total = data.reduce((sum, item) => sum + Math.max(0, item.value), 0)
  let offset = 0

  return (
    <svg className="chart-donut" viewBox="0 0 96 96" role="img" aria-label={`Total: ${total}`}>
      <circle cx="48" cy="48" r={RADIUS} fill="none" stroke="var(--surface-hover)" strokeWidth="10" />
      {total > 0 && data.map((item, index) => {
        const length = (Math.max(0, item.value) / total) * CIRCUMFERENCE
        const segment = (
          <circle
            key={`${item.label}-${index}`}
            cx="48"
            cy="48"
            r={RADIUS}
            fill="none"
            stroke={toneColor(item.tone)}
            strokeWidth="10"
            strokeDasharray={`${length} ${CIRCUMFERENCE - length}`}
            strokeDashoffset={-offset}
            transform="rotate(-90 48 48)"
          />
        )
        offset += length
        return segment
      })}
      <text x="48" y="53" textAnchor="middle" className="chart-donut__value">{center ?? total}</text>
    </svg>
  )
}

export function BarChart({ data }: { data: ChartDatum[] }) {
  const max = Math.max(1, ...data.map((item) => item.value))
  if (!data.length) return <p className="chart-empty">Sem dados para exibir.</p>

  return (
    <div className="chart-bars">
      {data.map((item, index) => (
        <div className="chart-bar" key={`${item.label}-${index}`}>
          <div className="chart-bar__head">
            <span title={item.label}>{item.label}</span>
            <strong>{item.value}</strong>
          </div>
          <div className="chart-bar__track">
            <span style={{ width: `${Math.max(2, (item.value / max) * 100)}%`, background: toneColor(item.tone) }} />
          </div>
        </div>
      ))}
    </div>
  )
}

/** Séries temporais (atividade) usam colunas; comparações usam barras. */
export function ColumnChart({ data }: { data: ChartDatum[] }) {
  const max = Math.max(1, ...data.map((item) => Math.max(0, item.value)))
  if (!data.length) return <p className="chart-empty">Sem dados para exibir.</p>

  return (
    <div className="chart-columns">
      {data.map((item, index) => (
        <div className="chart-column" key={`${item.label}-${index}`}>
          <strong>{item.value || ''}</strong>
          <div className="chart-column__track">
            <span style={{ height: `${Math.max(2, (Math.max(0, item.value) / max) * 100)}%`, background: toneColor(item.tone) }} />
          </div>
          <span title={item.label}>{item.label}</span>
        </div>
      ))}
    </div>
  )
}

export function ChartLegend({ data }: { data: ChartDatum[] }) {
  return (
    <ul className="chart-legend">
      {data.map((item, index) => (
        <li key={`${item.label}-${index}`}>
          <span style={{ background: toneColor(item.tone) }} />
          <span>{item.label}</span>
          <strong>{item.value}</strong>
        </li>
      ))}
    </ul>
  )
}

interface AutoChartProps {
  kind: ChartKind
  rows: string[][]
  pages: Page[]
  blocks: Block[]
  scopePageId?: ID | null
  answers?: SetupAnswers | null
}

export function AutoChart({ kind, rows, pages, blocks, scopePageId = null, answers = null }: AutoChartProps) {
  const data = useMemo(
    () => chartData(kind, pages, blocks, rows, scopePageId, answers),
    [kind, rows, pages, blocks, scopePageId, answers],
  )
  const total = data.reduce((sum, item) => sum + Math.max(0, item.value), 0)
  const completed = kind === 'tasks' ? (data[0]?.value ?? 0) : 0
  const center = kind === 'tasks' && total ? `${Math.round((completed / total) * 100)}%` : undefined

  if (total === 0) {
    return (
      <div className="chart-auto">
        <p className="chart-empty">
          {scopePageId
            ? 'Sem dados neste espaço ainda. Marque uma rotina ou edite os valores do gráfico.'
            : 'Sem dados ainda. Este gráfico usa apenas o que você registra no espaço.'}
        </p>
      </div>
    )
  }

  return (
    <div className="chart-auto">
      {kind === 'tasks' ? (
        <DonutChart data={data} center={center} />
      ) : kind === 'activity' ? (
        <ColumnChart data={data} />
      ) : (
        <BarChart data={data} />
      )}
      <ChartLegend data={data} />
    </div>
  )
}

interface MiniCalendarProps {
  events: CalendarEvent[]
  compact?: boolean
}

export function MiniCalendar({ events, compact = false }: MiniCalendarProps) {
  const [cursor, setCursor] = useState(() => {
    const now = new Date()
    return new Date(now.getFullYear(), now.getMonth(), 1)
  })
  const [selected, setSelected] = useState<string | null>(() => toDateKey(Date.now()))

  const byDate = useMemo(() => {
    const map = new Map<string, CalendarEvent[]>()
    for (const event of events) {
      map.set(event.date, [...(map.get(event.date) ?? []), event])
    }
    return map
  }, [events])

  const year = cursor.getFullYear()
  const month = cursor.getMonth()
  const firstWeekday = new Date(year, month, 1).getDay()
  const daysInMonth = new Date(year, month + 1, 0).getDate()
  const cells = [
    ...Array.from({ length: firstWeekday }, () => null),
    ...Array.from({ length: daysInMonth }, (_, index) => index + 1),
  ]
  const selectedEvents = selected ? (byDate.get(selected) ?? []) : []

  const moveMonth = (delta: number) => {
    const next = new Date(year, month + delta, 1)
    setCursor(next)
    setSelected(toDateKey(next.getTime()))
  }

  return (
    <div className={`mini-calendar ${compact ? 'mini-calendar--compact' : ''}`}>
      <div className="mini-calendar__head">
        <button type="button" aria-label="Mês anterior" onClick={() => moveMonth(-1)}>‹</button>
        <strong>{cursor.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' })}</strong>
        <button type="button" aria-label="Próximo mês" onClick={() => moveMonth(1)}>›</button>
      </div>
      <div className="mini-calendar__weekdays">
        {WEEKDAYS.map((day, index) => <span key={index}>{day}</span>)}
      </div>
      <div className="mini-calendar__grid">
        {cells.map((day, index) => {
          if (day === null) return <span key={`blank-${index}`} />
          const key = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`
          const hasEvents = byDate.has(key)
          return (
            <button
              key={key}
              type="button"
              aria-label={`${day} de ${cursor.toLocaleDateString('pt-BR', { month: 'long' })}${hasEvents ? ', com eventos' : ''}`}
              aria-pressed={selected === key}
              className={`${selected === key ? 'is-selected' : ''} ${hasEvents ? 'has-event' : ''}`}
              onClick={() => setSelected(key)}
            >
              {day}
            </button>
          )
        })}
      </div>
      <div className="mini-calendar__events">
        {selectedEvents.length ? selectedEvents.map((event, index) => (
          <span key={`${event.date}-${index}`}>{event.label}</span>
        )) : (
          <span className="mini-calendar__hint">Nenhum evento nesta data.</span>
        )}
      </div>
    </div>
  )
}
