import type { AgendaEntry, ID } from '../types/domain'
import { createId } from './id'
import { normalizeText, tidy } from './text'

export interface TimeSlot {
  start: string
  end: string
}

export interface AgendaInput extends TimeSlot {
  title: string
  date: string
  pageId?: ID | null
  notes?: string
}

export const DEFAULT_WINDOW: TimeSlot = { start: '08:00', end: '18:00' }

const WEEKDAY_PATTERNS: Array<{ pattern: RegExp; day: number }> = [
  { pattern: /\bdomingos?\b/, day: 0 },
  { pattern: /\bsegundas?(?:-feira)?s?\b/, day: 1 },
  { pattern: /\btercas?(?:-feira)?s?\b/, day: 2 },
  { pattern: /\bquartas?(?:-feira)?s?\b/, day: 3 },
  { pattern: /\bquintas?(?:-feira)?s?\b/, day: 4 },
  { pattern: /\bsextas?(?:-feira)?s?\b/, day: 5 },
  { pattern: /\bsabados?\b/, day: 6 },
]

const WEEKDAY_NAMES = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado']

function pad(value: number): string {
  return String(value).padStart(2, '0')
}

export function toMinutes(value: string): number {
  const match = /^(\d{1,2}):(\d{2})$/.exec(value.trim())
  if (!match) return 0
  const hours = Math.min(23, Math.max(0, Number(match[1])))
  const minutes = Math.min(59, Math.max(0, Number(match[2])))
  return hours * 60 + minutes
}

export function fromMinutes(value: number): string {
  const clamped = Math.min(1440, Math.max(0, Math.round(value)))
  return `${pad(Math.floor(clamped / 60))}:${pad(clamped % 60)}`
}

export function normalizeTime(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const match = /^(\d{1,2}):(\d{2})$/.exec(value.trim())
  if (!match) return null
  const hours = Number(match[1])
  const minutes = Number(match[2])
  if (hours > 23 || minutes > 59) return null
  return `${pad(hours)}:${pad(minutes)}`
}

export function isValidDateKey(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const [year, month, day] = value.split('-').map(Number)
  const date = new Date(year, month - 1, day)
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day
}

export function dateKey(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

export function shiftDate(key: string, days: number): string {
  const [year, month, day] = key.split('-').map(Number)
  const date = new Date(year, month - 1, day)
  date.setDate(date.getDate() + days)
  return dateKey(date)
}

export function weekdayOf(key: string): number {
  const [year, month, day] = key.split('-').map(Number)
  return new Date(year, month - 1, day).getDay()
}

/** Resolve “hoje”, “amanhã”, dias da semana, dd/mm e AAAA-MM-DD para uma data local. */
export function parseDateExpression(text: string, now = new Date()): string | null {
  const value = normalizeText(text)
  const today = dateKey(now)

  if (/\bdepois de amanha\b/.test(value)) return shiftDate(today, 2)
  if (/\bamanha\b/.test(value)) return shiftDate(today, 1)
  if (/\bhoje\b/.test(value)) return today

  const iso = value.match(/\b(\d{4})-(\d{2})-(\d{2})\b/)
  if (iso && isValidDateKey(iso[0])) return iso[0]

  const slash = value.match(/\b(\d{1,2})\/(\d{1,2})\b/)
  if (slash) {
    const day = Number(slash[1])
    const month = Number(slash[2])
    if (day >= 1 && day <= 31 && month >= 1 && month <= 12) {
      const current = `${now.getFullYear()}-${pad(month)}-${pad(day)}`
      const year = current < today ? now.getFullYear() + 1 : now.getFullYear()
      return `${year}-${pad(month)}-${pad(day)}`
    }
  }

  for (const { pattern, day } of WEEKDAY_PATTERNS) {
    if (!pattern.test(value)) continue
    const current = new Date(now.getFullYear(), now.getMonth(), now.getDate())
    let delta = (day - current.getDay() + 7) % 7
    if (/\b(proxima|proximo)\b/.test(value) && delta === 0) delta = 7
    return shiftDate(today, delta)
  }

  return null
}

export function stripDateExpression(text: string): string {
  return tidy(text
    .replace(/(^|\s)(?:depois de amanh[ãa]|amanh[ãa]|hoje)(?=\s|$)/gi, '$1')
    .replace(/\b(?:proxima|proximo)?\s*(?:domingos?|segundas?(?:-feira)?s?|ter[cç]as?(?:-feira)?s?|quartas?(?:-feira)?s?|quintas?(?:-feira)?s?|sextas?(?:-feira)?s?|s[aá]bados?)\b/gi, '')
    .replace(/\b\d{4}-\d{2}-\d{2}\b/g, '')
    .replace(/\b\d{1,2}\/\d{1,2}\b/g, ''))
}

interface TimeToken {
  minutes: number
  index: number
  end: number
  weight: number
}

function collectTimeTokens(value: string): TimeToken[] {
  const tokens: TimeToken[] = []
  const pattern = /\b(?:(as|ate)\s+)?(\d{1,2})(?::(\d{2}))?\s*(h|horas)?\b/gi
  let match: RegExpExecArray | null
  while ((match = pattern.exec(value)) !== null) {
    const [, prefix, rawHour, rawMinute, hourWord] = match
    const hasColon = rawMinute !== undefined
    const hasHour = Boolean(hourWord)
    if (!prefix && !hasColon && !hasHour) continue
    const before = value.slice(Math.max(0, match.index - 14), match.index)
    if (/\b(?:por|durante)\s*$/.test(before)) continue
    let hour = Number(rawHour)
    const minute = hasColon ? Number(rawMinute) : 0
    if (hour > 23 || minute > 59) continue
    if (/\bmanha\b/.test(value) && hour === 12) hour = 0
    if (/\b(tarde|noite)\b/.test(value) && hour < 8) hour += 12
    tokens.push({
      minutes: hour * 60 + minute,
      index: match.index,
      end: pattern.lastIndex,
      weight: match[0].replace(/\s/g, '').length,
    })
  }
  return tokens.filter((token, index) => !tokens.some((other, otherIndex) =>
    otherIndex !== index && other.index < token.end && token.index < other.end && other.weight > token.weight))
}

function parseDuration(value: string): number | null {
  const match = value.match(/\b(?:por|durante)\s+(\d+)\s*(h|hora|horas|min|minuto|minutos)\b/)
  if (!match) return null
  const amount = Number(match[1])
  if (!Number.isFinite(amount) || amount <= 0) return 60
  return /^h/.test(match[2]) ? amount * 60 : amount
}

/** Reconhece “às 14h”, “das 14 às 15”, “às 10 por 1 hora” etc. */
export function parseTimeRange(text: string): TimeSlot | null {
  const value = normalizeText(text)
  const explicitRange = value.match(/\b(?:das?|de)\s+(\d{1,2})(?::(\d{2}))?\s*(?:h|horas)?\s*(?:as|ate)\s+(\d{1,2})(?::(\d{2}))?\s*(?:h|horas)?\b/)
  if (explicitRange) {
    let startHour = Number(explicitRange[1])
    let endHour = Number(explicitRange[3])
    if (/\bmanha\b/.test(value)) {
      if (startHour === 12) startHour = 0
      if (endHour === 12) endHour = 0
    }
    if (/\b(tarde|noite)\b/.test(value)) {
      if (startHour < 8) startHour += 12
      if (endHour < 8) endHour += 12
    }
    const start = startHour * 60 + Number(explicitRange[2] ?? 0)
    const end = endHour * 60 + Number(explicitRange[4] ?? 0)
    if (end > start) return { start: fromMinutes(start), end: fromMinutes(end) }
  }
  const tokens = collectTimeTokens(value)
  if (!tokens.length) {
    if (/\bmeio dia\b/.test(value)) return { start: '12:00', end: '13:00' }
    if (/\bmeia noite\b/.test(value)) return { start: '00:00', end: '01:00' }
    return null
  }
  const start = tokens[0].minutes
  const duration = parseDuration(value)
  if (duration) return { start: fromMinutes(start), end: fromMinutes(start + duration) }
  const next = tokens.find((token) => token.minutes > start && token.minutes - start >= 15)
  return { start: fromMinutes(start), end: fromMinutes(next ? next.minutes : start + 60) }
}

export function stripTimeExpression(text: string): string {
  return tidy(text
    .replace(/\b(?:de|das|dos)\s+\d{1,2}(?::\d{2})?\s*(?:h|horas)?\s*(?:a|as|às|ate|até)\s+\d{1,2}(?::\d{2})?\s*(?:h|horas)?\b/gi, '')
    .replace(/(^|\s)(?:a|as|às|ate|até)\s+\d{1,2}(?::\d{2})?\s*(?:h|horas)?\b/gi, '$1')
    .replace(/\b(?:por|durante)\s+\d+\s*(?:h|hora|horas|min|minuto|minutos)\b/gi, '')
    .replace(/\b\d{1,2}:\d{2}\b/g, '')
    .replace(/\b\d{1,2}\s*(?:h|horas)\b/gi, '')
    .replace(/\b(?:meio dia|meia noite)\b/gi, ''))
}

export function makeAgendaEntry(input: AgendaInput, now = Date.now()): AgendaEntry {
  const start = normalizeTime(input.start) ?? DEFAULT_WINDOW.start
  let end = normalizeTime(input.end) ?? fromMinutes(toMinutes(start) + 60)
  if (toMinutes(end) <= toMinutes(start)) end = fromMinutes(toMinutes(start) + 60)
  return {
    id: createId('agenda'),
    title: input.title.trim().slice(0, 200) || 'Compromisso',
    date: isValidDateKey(input.date) ? input.date : dateKey(new Date()),
    start,
    end,
    pageId: input.pageId ?? null,
    notes: (input.notes ?? '').trim().slice(0, 2000),
    createdAt: now,
    updatedAt: now,
  }
}

export function normalizeAgendaEntry(value: unknown, now = Date.now()): AgendaEntry | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const raw = value as Record<string, unknown>
  if (typeof raw.id !== 'string' || !raw.id.trim()) return null
  if (typeof raw.title !== 'string' || !raw.title.trim()) return null
  if (!isValidDateKey(raw.date)) return null
  const start = normalizeTime(raw.start) ?? DEFAULT_WINDOW.start
  let end = normalizeTime(raw.end) ?? fromMinutes(toMinutes(start) + 60)
  if (toMinutes(end) <= toMinutes(start)) end = fromMinutes(toMinutes(start) + 60)
  return {
    id: raw.id.trim(),
    title: raw.title.trim().slice(0, 200),
    date: raw.date,
    start,
    end,
    pageId: typeof raw.pageId === 'string' && raw.pageId.trim() ? raw.pageId : null,
    notes: typeof raw.notes === 'string' ? raw.notes.slice(0, 2000) : '',
    createdAt: typeof raw.createdAt === 'number' && Number.isFinite(raw.createdAt) ? raw.createdAt : now,
    updatedAt: typeof raw.updatedAt === 'number' && Number.isFinite(raw.updatedAt) ? raw.updatedAt : now,
  }
}

export function normalizeAgenda(value: unknown, now = Date.now()): AgendaEntry[] {
  if (!Array.isArray(value)) return []
  return value
    .slice(0, 2000)
    .map((entry) => normalizeAgendaEntry(entry, now))
    .filter((entry): entry is AgendaEntry => entry !== null)
    .sort((a, b) => `${a.date}${a.start}`.localeCompare(`${b.date}${b.start}`))
}

export function sortAgenda(entries: AgendaEntry[]): AgendaEntry[] {
  return [...entries].sort((a, b) => `${a.date} ${a.start}`.localeCompare(`${b.date} ${b.start}`))
}

export function freeSlots(
  entries: AgendaEntry[],
  date: string,
  window: TimeSlot = DEFAULT_WINDOW,
  minMinutes = 30,
): TimeSlot[] {
  const start = toMinutes(window.start)
  const end = toMinutes(window.end)
  if (end <= start) return []
  const busy = sortAgenda(entries.filter((entry) => entry.date === date))
    .map((entry) => ({ start: toMinutes(entry.start), end: toMinutes(entry.end) }))
    .filter((slot) => slot.end > slot.start)

  const slots: TimeSlot[] = []
  let cursor = start
  for (const interval of busy) {
    const from = Math.max(cursor, interval.start)
    if (from > cursor && from - cursor >= minMinutes) {
      slots.push({ start: fromMinutes(cursor), end: fromMinutes(from) })
    }
    cursor = Math.max(cursor, interval.end)
  }
  if (end > cursor && end - cursor >= minMinutes) {
    slots.push({ start: fromMinutes(cursor), end: fromMinutes(end) })
  }
  return slots
}

export function formatSlots(slots: TimeSlot[]): string {
  return slots.map((slot) => `${slot.start}–${slot.end}`).join(', ')
}

export function findConflict(entries: AgendaEntry[], candidate: AgendaInput): AgendaEntry | null {
  const start = toMinutes(candidate.start)
  const end = toMinutes(candidate.end)
  return sortAgenda(entries).find((entry) => {
    if (entry.date !== candidate.date) return false
    return toMinutes(entry.start) < end && toMinutes(entry.end) > start
  }) ?? null
}

export function describeDate(key: string, now = new Date()): string {
  const today = dateKey(now)
  if (key === today) return 'hoje'
  if (key === shiftDate(today, 1)) return 'amanhã'
  const [year, month, day] = key.split('-').map(Number)
  return `${WEEKDAY_NAMES[weekdayOf(`${year}-${pad(month)}-${pad(day)}`)]}, ${pad(day)}/${pad(month)}`
}
