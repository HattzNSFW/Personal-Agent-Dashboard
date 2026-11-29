import { describe, expect, it } from 'vitest'
import { normalizeColSpan, normalizeRowSpan, spansForSize, widgetSpans } from './dashboard'

describe('dashboard spans', () => {
  it('deriva spans dos tamanhos semânticos', () => {
    expect(spansForSize('sm')).toEqual({ colSpan: 3, rowSpan: 2 })
    expect(spansForSize('md')).toEqual({ colSpan: 4, rowSpan: 3 })
    expect(spansForSize('wide')).toEqual({ colSpan: 6, rowSpan: 3 })
  })

  it('mantém configs antigas válidas sem spans explícitos', () => {
    expect(widgetSpans({ size: 'wide' })).toEqual({ colSpan: 6, rowSpan: 3 })
    expect(widgetSpans({ size: 'sm' })).toEqual({ colSpan: 3, rowSpan: 2 })
  })

  it('preserva spans personalizados e limita valores inválidos', () => {
    expect(widgetSpans({ size: 'md', colSpan: 9, rowSpan: 5 })).toEqual({ colSpan: 9, rowSpan: 5 })
    expect(widgetSpans({ size: 'md', colSpan: -2, rowSpan: 99 })).toEqual({ colSpan: 2, rowSpan: 5 })
    expect(normalizeColSpan('12', 4)).toBe(4)
    expect(normalizeRowSpan(2.6, 3)).toBe(3)
  })
})
