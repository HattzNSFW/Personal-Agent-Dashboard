import { describe, expect, it } from 'vitest'
import {
  findConflict, freeSlots, makeAgendaEntry, normalizeAgenda, parseDateExpression,
  parseTimeRange, stripDateExpression, stripTimeExpression,
} from './schedule'

describe('parseTimeRange', () => {
  it('reconhece hora simples, intervalo e duração', () => {
    expect(parseTimeRange('às 14h')).toEqual({ start: '14:00', end: '15:00' })
    expect(parseTimeRange('das 9 às 11')).toEqual({ start: '09:00', end: '11:00' })
    expect(parseTimeRange('às 10 por 1 hora')).toEqual({ start: '10:00', end: '11:00' })
    expect(parseTimeRange('sem horário')).toBeNull()
  })
})

describe('parseDateExpression', () => {
  const now = new Date(2026, 10, 29, 12, 0)

  it('entende hoje, amanhã, dia da semana e dd/mm', () => {
    expect(parseDateExpression('hoje', now)).toBe('2026-11-29')
    expect(parseDateExpression('amanhã', now)).toBe('2026-11-30')
    expect(parseDateExpression('segunda-feira', now)).toBe('2026-11-30')
    expect(parseDateExpression('30/11', now)).toBe('2026-11-30')
  })

  it('remove expressões de data e hora do título', () => {
    expect(stripDateExpression('reunião amanhã às 14h')).toBe('reunião às 14h')
    expect(stripTimeExpression('reunião às 14h')).toBe('reunião')
  })
})

describe('agenda', () => {
  const date = '2026-11-30'
  const busy = makeAgendaEntry({ title: 'Reunião', date, start: '10:00', end: '11:00' })

  it('calcula horários livres dentro da janela', () => {
    expect(freeSlots([busy], date, { start: '08:00', end: '12:00' })).toEqual([
      { start: '08:00', end: '10:00' },
      { start: '11:00', end: '12:00' },
    ])
  })

  it('detecta sobreposição, mas aceita horários consecutivos', () => {
    expect(findConflict([busy], {
      title: 'Consulta', date, start: '10:30', end: '11:30',
    })?.title).toBe('Reunião')
    expect(findConflict([busy], {
      title: 'Consulta', date, start: '11:00', end: '12:00',
    })).toBeNull()
  })

  it('normaliza entradas inválidas e ordena por data e hora', () => {
    const later = makeAgendaEntry({ title: 'Almoço', date, start: '12:00', end: '13:00' })
    const normalized = normalizeAgenda([
      later,
      { id: 'bad', title: '', date, start: '10:00', end: '11:00' },
      busy,
    ])
    expect(normalized.map((entry) => entry.title)).toEqual(['Reunião', 'Almoço'])
  })
})
