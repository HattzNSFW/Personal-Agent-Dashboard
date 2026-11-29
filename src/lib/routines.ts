import type { ID, Priority, RecurrenceKind, RecurringTask, RoutinesData } from '../types/domain'
import { toDateKey } from './analytics'
import { createId } from './id'

export const RECURRENCE_LABELS: Record<RecurrenceKind, string> = {
  daily: 'Todo dia',
  weekly: 'Semanal',
  interval: 'A cada N dias',
}

export const WEEKDAY_LABELS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'] as const

export interface RoutineInput {
  text: string
  priority?: Priority
  recurrence?: RecurrenceKind
  weekdays?: number[]
  intervalDays?: number
}

export function todayKey(): string {
  return toDateKey(Date.now())
}

function dateOf(key: string): Date {
  return new Date(`${key}T12:00:00`)
}

function keyOf(date: Date): string {
  return toDateKey(date.getTime())
}

function addDays(date: Date, days: number): Date {
  const next = new Date(date)
  next.setDate(next.getDate() + days)
  return next
}

export function daysBetween(fromKey: string, toKey: string): number {
  return Math.round((dateOf(toKey).getTime() - dateOf(fromKey).getTime()) / 86_400_000)
}

export function makeRecurringTask(input: RoutineInput, now = Date.now()): RecurringTask {
  const recurrence = input.recurrence ?? 'daily'
  return {
    id: createId('routine'),
    text: input.text.trim(),
    priority: input.priority ?? 1,
    recurrence,
    weekdays: recurrence === 'weekly'
      ? [...new Set(input.weekdays ?? [])].filter((day) => day >= 0 && day <= 6).sort()
      : [],
    intervalDays: recurrence === 'interval'
      ? Math.max(1, Math.min(365, Math.round(input.intervalDays ?? 2)))
      : 0,
    startDate: toDateKey(now),
    createdAt: now,
    updatedAt: now,
  }
}

/** Revisa uma rotina existente sem perder id, data de origem ou histórico. */
export function reviseRecurringTask(task: RecurringTask, patch: RoutineInput, now = Date.now()): RecurringTask {
  const recurrence = patch.recurrence ?? task.recurrence
  return {
    ...task,
    text: (patch.text ?? task.text).trim(),
    priority: patch.priority ?? task.priority,
    recurrence,
    weekdays: recurrence === 'weekly'
      ? [...new Set(patch.weekdays ?? task.weekdays)]
        .filter((day) => day >= 0 && day <= 6).sort()
      : [],
    intervalDays: recurrence === 'interval'
      ? Math.max(1, Math.min(365, Math.round(patch.intervalDays ?? task.intervalDays ?? 2)))
      : 0,
    updatedAt: now,
  }
}

/** Uma rotina aparece quando o dia satisfaz a recorrência escolhida. */
export function isTaskDue(task: RecurringTask, key: string): boolean {
  if (task.recurrence === 'daily') return true
  if (task.recurrence === 'weekly') return task.weekdays.includes(dateOf(key).getDay())
  const elapsed = daysBetween(task.startDate, key)
  return elapsed >= 0 && task.intervalDays > 0 && elapsed % task.intervalDays === 0
}

export function dueTasks(tasks: RecurringTask[], key = todayKey()): RecurringTask[] {
  return tasks
    .filter((task) => isTaskDue(task, key))
    .sort((a, b) => b.priority - a.priority || a.createdAt - b.createdAt)
}

export function isTaskDone(task: ID | RecurringTask, history: RoutinesData['history'], key: string): boolean {
  const id = typeof task === 'string' ? task : task.id
  return Boolean(history[key]?.includes(id))
}

/** Sequência de dias em que a rotina era devida e foi concluída. */
export function streakFor(task: RecurringTask, history: RoutinesData['history'], key = todayKey()): number {
  let cursor = dateOf(key)
  if (isTaskDue(task, key) && !isTaskDone(task, history, key)) {
    cursor = addDays(cursor, -1)
  }

  let streak = 0
  for (let index = 0; index < 366; index += 1) {
    const currentKey = keyOf(cursor)
    if (!isTaskDue(task, currentKey)) {
      cursor = addDays(cursor, -1)
      continue
    }
    if (!isTaskDone(task, history, currentKey)) break
    streak += 1
    cursor = addDays(cursor, -1)
  }
  return streak
}

export interface RoutineSummary {
  due: number
  done: number
  percent: number
}

export function routineSummary(tasks: RecurringTask[], history: RoutinesData['history'], key = todayKey()): RoutineSummary {
  const due = dueTasks(tasks, key)
  const done = due.filter((task) => isTaskDone(task, history, key)).length
  return { due: due.length, done, percent: due.length ? Math.round((done / due.length) * 100) : 0 }
}

export function formatRecurrence(task: RecurringTask): string {
  if (task.recurrence === 'daily') return RECURRENCE_LABELS.daily
  if (task.recurrence === 'weekly') {
    if (!task.weekdays.length) return 'Semanal · nenhum dia'
    return task.weekdays.map((day) => WEEKDAY_LABELS[day] ?? '').join(', ')
  }
  return `A cada ${task.intervalDays} ${task.intervalDays === 1 ? 'dia' : 'dias'}`
}

/** Mantém o histórico pequeno sem perder os últimos meses de uso. */
export function trimHistory(history: RoutinesData['history']): RoutinesData['history'] {
  const keys = Object.keys(history).filter((key) => /^\d{4}-\d{2}-\d{2}$/.test(key)).sort()
  const kept: RoutinesData['history'] = {}
  for (const key of keys.slice(-180)) {
    const ids = [...new Set(history[key].filter((id) => typeof id === 'string'))]
    if (ids.length) kept[key] = ids
  }
  return kept
}
