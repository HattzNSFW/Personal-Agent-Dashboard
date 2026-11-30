import type { DashboardWidgetId } from '../types/domain'

export const WIDGET_LABELS: Record<DashboardWidgetId, string> = {
  overview: 'Visão geral',
  music: 'Música',
  tasks: 'Tarefas pendentes',
  routines: 'Rotinas de hoje',
  agenda: 'Agenda de hoje',
  goals: 'Objetivos',
  progress: 'Progresso',
  'activity-chart': 'Atividade (7 dias)',
  'spaces-chart': 'Blocos por espaço',
  calendar: 'Calendário',
  'upcoming-dates': 'Próximas datas',
  recent: 'Atividade recente',
  'quick-access': 'Acesso rápido',
  ai: 'Personal AI',
  focus: 'Foco do dia',
  'week-summary': 'Resumo da semana',
  'quick-note': 'Nota rápida',
}

export type WidgetPresetId = 'complete' | 'essential' | 'focus' | 'minimal'

export interface DashboardPreset {
  id: WidgetPresetId
  name: string
  description: string
  widgets: Array<{ id: DashboardWidgetId; visible: boolean; size: 'sm' | 'md' | 'wide' }>
}

export const ALL_WIDGET_IDS: DashboardWidgetId[] = [
  'overview', 'music', 'tasks', 'routines', 'agenda', 'goals', 'progress',
  'activity-chart', 'spaces-chart', 'calendar', 'upcoming-dates', 'recent', 'quick-access', 'ai',
  'focus', 'week-summary', 'quick-note',
]

export function buildPresetWidgets(visible: Array<{ id: DashboardWidgetId; size?: 'sm' | 'md' | 'wide' }>): DashboardPreset['widgets'] {
  const visibleMap = new Map(visible.map((widget, index) => [widget.id, { size: widget.size ?? 'md' as const, order: index }]))
  const ordered = [...visible.map((widget) => widget.id), ...ALL_WIDGET_IDS.filter((id) => !visibleMap.has(id))]
  return ordered.map((id) => ({
    id,
    visible: visibleMap.has(id),
    size: visibleMap.get(id)?.size ?? (id === 'overview' || id === 'music' ? 'wide' : 'md'),
  }))
}

export const DASHBOARD_PRESETS: DashboardPreset[] = [
  {
    id: 'complete',
    name: 'Completo',
    description: 'Todos os widgets ativos para uma visão total do seu dia.',
    widgets: buildPresetWidgets([
      { id: 'overview', size: 'wide' }, { id: 'music', size: 'wide' }, { id: 'tasks' }, { id: 'routines' }, { id: 'agenda' }, { id: 'goals' }, { id: 'progress' },
      { id: 'activity-chart' }, { id: 'spaces-chart' }, { id: 'calendar' }, { id: 'upcoming-dates' }, { id: 'recent' }, { id: 'quick-access' }, { id: 'ai' },
      { id: 'focus' }, { id: 'week-summary' }, { id: 'quick-note' },
    ]),
  },
  {
    id: 'essential',
    name: 'Essencial',
    description: 'O essencial para acompanhar tarefas, agenda e progresso.',
    widgets: buildPresetWidgets([
      { id: 'overview', size: 'wide' }, { id: 'music', size: 'wide' }, { id: 'tasks' }, { id: 'agenda' }, { id: 'routines' }, { id: 'progress' }, { id: 'recent' }, { id: 'quick-access' },
    ]),
  },
  {
    id: 'focus',
    name: 'Foco',
    description: 'Menos ruído, com foco em execução e prioridades do dia.',
    widgets: buildPresetWidgets([
      { id: 'focus', size: 'wide' }, { id: 'music', size: 'wide' }, { id: 'tasks' }, { id: 'routines' }, { id: 'agenda' }, { id: 'quick-note' }, { id: 'ai' },
    ]),
  },
  {
    id: 'minimal',
    name: 'Minimalista',
    description: 'Limpo e direto, só com o que importa agora.',
    widgets: buildPresetWidgets([
      { id: 'overview', size: 'wide' }, { id: 'quick-access' }, { id: 'ai' },
    ]),
  },
]

export function findDashboardPresetByName(name: string): DashboardPreset | null {
  const query = name.trim().toLocaleLowerCase('pt-BR')
  if (!query) return null
  return DASHBOARD_PRESETS.find((preset) => preset.name.toLocaleLowerCase('pt-BR') === query
    || preset.id === query) ?? null
}
