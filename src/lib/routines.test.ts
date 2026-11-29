import { describe, expect, it } from 'vitest'
import type { RecurringTask, RoutinesData } from '../types/domain'
import {
  daysBetween, dueTasks, formatRecurrence, isTaskDone, isTaskDue, makeRecurringTask,
  reviseRecurringTask, routineSummary, streakFor, trimHistory,
} from './routines'

const baseTask: RecurringTask = {
  id: 'routine_1',
  text: 'Caminhar',
  priority: 1,
  recurrence: 'daily',
  weekdays: [],
  intervalDays: 0,
  startDate: '2026-11-20',
  createdAt: 10,
  updatedAt: 10,
}

function withOverrides(patch: Partial<RecurringTask>): RecurringTask {
  return { ...baseTask, ...patch }
}

const history: RoutinesData['history'] = {
  '2026-11-27': ['routine_1'],
  '2026-11-28': ['routine_1'],
}

describe('routines', () => {
  it('creates routines with safe recurrence values', () => {
    const now = new Date('2026-11-28T12:00:00').getTime()
    const daily = makeRecurringTask({ text: '  Beber água  ' }, now)
    expect(daily.text).toBe('Beber água')
    expect(daily.priority).toBe(1)
    expect(daily.startDate).toBe('2026-11-28')
    expect(daily.weekdays).toEqual([])

    const weekly = makeRecurringTask({
      text: 'Revisar', recurrence: 'weekly', weekdays: [5, 1, 1, 9, -2],
    }, now)
    expect(weekly.weekdays).toEqual([1, 5])

    const interval = makeRecurringTask({
      text: 'Limpar', recurrence: 'interval', intervalDays: 999,
    }, now)
    expect(interval.intervalDays).toBe(365)
  })

  it('honors daily, weekly and interval schedules', () => {
    expect(isTaskDue(baseTask, '2026-12-25')).toBe(true)
    const weekly = withOverrides({ recurrence: 'weekly', weekdays: [0, 6] })
    expect(isTaskDue(weekly, '2026-11-28')).toBe(true) // sábado
    expect(isTaskDue(weekly, '2026-11-30')).toBe(false) // segunda
    const interval = withOverrides({ recurrence: 'interval', intervalDays: 3 })
    expect(isTaskDue(interval, '2026-11-23')).toBe(true)
    expect(isTaskDue(interval, '2026-11-24')).toBe(false)
    expect(isTaskDue(interval, '2026-11-19')).toBe(false)
  })

  it('sorts due routines by priority, then by creation order', () => {
    const first = withOverrides({ id: 'routine_2', priority: 1, createdAt: 1 })
    const last = withOverrides({ id: 'routine_3', priority: 3, createdAt: 30 })
    expect(dueTasks([first, last], '2026-11-28').map((task) => task.id)).toEqual(['routine_3', 'routine_2'])
  })

  it('reads completions by date and builds streaks only on due days', () => {
    expect(isTaskDone(baseTask, history, '2026-11-28')).toBe(true)
    expect(isTaskDone('routine_1', history, '2026-11-26')).toBe(false)
    expect(streakFor(baseTask, history, '2026-11-28')).toBe(2)

    const weekly = withOverrides({ recurrence: 'weekly', weekdays: [6] })
    const weeklyHistory = { '2026-11-21': ['routine_1'], '2026-11-28': ['routine_1'] }
    expect(streakFor(weekly, weeklyHistory, '2026-11-28')).toBe(2)
  })

  it('summarizes only the routines due today', () => {
    const due = withOverrides({ id: 'routine_2' })
    const notDue = withOverrides({ id: 'routine_3', recurrence: 'weekly', weekdays: [0] })
    const doneHistory = { ...history, '2026-11-28': ['routine_2'] }
    expect(routineSummary([due, notDue], doneHistory, '2026-11-28')).toEqual({ due: 1, done: 1, percent: 100 })
    expect(routineSummary([notDue], history, '2026-11-28')).toEqual({ due: 0, done: 0, percent: 0 })
  })

  it('describes each recurrence and keeps revisions consistent', () => {
    expect(formatRecurrence(baseTask)).toBe('Todo dia')
    expect(formatRecurrence(withOverrides({ recurrence: 'weekly', weekdays: [1, 3] }))).toBe('Seg, Qua')
    expect(formatRecurrence(withOverrides({ recurrence: 'interval', intervalDays: 3 }))).toBe('A cada 3 dias')

    const revised = reviseRecurringTask(baseTask, {
      text: ' Correr ', priority: 3, recurrence: 'interval', intervalDays: 4,
    })
    expect(revised).toMatchObject({
      id: baseTask.id, text: 'Correr', priority: 3, recurrence: 'interval',
      intervalDays: 4, weekdays: [],
    })
    expect(daysBetween('2026-11-20', '2026-11-24')).toBe(4)
  })

  it('trims old and empty history entries', () => {
    const longHistory: RoutinesData['history'] = { '2026-11-28': ['routine_1', 'routine_1'] }
    for (let day = 1; day <= 200; day += 1) {
      const date = new Date(2026, 0, day).toISOString().slice(0, 10)
      longHistory[date] = ['routine_1']
    }
    longHistory['invalid'] = ['routine_1']
    longHistory['2025-01-01'] = []
    const trimmed = trimHistory(longHistory)
    expect(Object.keys(trimmed)).toHaveLength(180)
    expect(trimmed['2026-11-28']).toEqual(['routine_1'])
    expect(trimmed.invalid).toBeUndefined()
    expect(trimmed['2025-01-01']).toBeUndefined()
  })
})
