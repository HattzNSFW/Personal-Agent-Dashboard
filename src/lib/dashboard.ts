import type { DashboardWidgetConfig, DashboardWidgetSize } from '../types/domain'

export const DASHBOARD_MIN_COL_SPAN = 2
export const DASHBOARD_MAX_COL_SPAN = 12
export const DASHBOARD_MIN_ROW_SPAN = 1
export const DASHBOARD_MAX_ROW_SPAN = 5

export interface WidgetSpans {
  colSpan: number
  rowSpan: number
}

const SIZE_SPANS: Record<DashboardWidgetSize, WidgetSpans> = {
  sm: { colSpan: 3, rowSpan: 2 },
  md: { colSpan: 4, rowSpan: 3 },
  wide: { colSpan: 6, rowSpan: 3 },
}

/** Spans padrão de cada tamanho semântico (P/M/G). */
export function spansForSize(size: DashboardWidgetSize): WidgetSpans {
  return { ...SIZE_SPANS[size] }
}

function clampSpan(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback
  return Math.min(max, Math.max(min, Math.round(value)))
}

export function normalizeColSpan(value: unknown, fallback: number): number {
  return clampSpan(value, DASHBOARD_MIN_COL_SPAN, DASHBOARD_MAX_COL_SPAN, fallback)
}

export function normalizeRowSpan(value: unknown, fallback: number): number {
  return clampSpan(value, DASHBOARD_MIN_ROW_SPAN, DASHBOARD_MAX_ROW_SPAN, fallback)
}

/** Resolve os spans efetivos, preservando compatibilidade com configs sem `colSpan`/`rowSpan`. */
export function widgetSpans(widget: Pick<DashboardWidgetConfig, 'size' | 'colSpan' | 'rowSpan'>): WidgetSpans {
  const fallback = spansForSize(widget.size)
  return {
    colSpan: normalizeColSpan(widget.colSpan, fallback.colSpan),
    rowSpan: normalizeRowSpan(widget.rowSpan, fallback.rowSpan),
  }
}
