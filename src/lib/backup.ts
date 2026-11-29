import type {
  AccentColor, BackupFile, BannerConfig, BannerOverlay, BannerRatio, Block, BlockType, CalloutTone,
  DashboardWidgetId, DetailLevel, FontName, ID, Page, PageProperty, Preferences, RecurrenceKind, RecurringTask,
  RoutinesData, SetupState, ThemeName,
} from '../types/domain'
import { normalizeAgentChat, normalizeAgentMemory } from './memory'
import { normalizeAgenda } from './schedule'
import { inferExampleStatus } from './presets'
import { DEFAULT_DETAIL, DETAIL_LEVELS } from './setup'

type UnknownRecord = Record<string, unknown>

const THEMES = new Set<ThemeName>(['dark', 'light', 'midnight', 'pearl', 'lavender', 'sage', 'obsidian'])
const FONTS = new Set<FontName>(['system', 'inter', 'manrope', 'dm-sans', 'serif'])
const ACCENTS = new Set<AccentColor>(['blue', 'silver', 'violet', 'emerald', 'amber', 'rose', 'cyan'])
const DEFAULT_DASHBOARD_WIDGETS: Array<{ id: DashboardWidgetId; size: 'sm' | 'md' | 'wide'; visible: boolean }> = [
  { id: 'overview', size: 'wide', visible: true }, { id: 'tasks', size: 'md', visible: true }, { id: 'routines', size: 'md', visible: true },
  { id: 'agenda', size: 'md', visible: true }, { id: 'goals', size: 'md', visible: true }, { id: 'progress', size: 'md', visible: true },
  { id: 'activity-chart', size: 'md', visible: true }, { id: 'spaces-chart', size: 'md', visible: true }, { id: 'calendar', size: 'md', visible: true },
  { id: 'upcoming-dates', size: 'md', visible: true }, { id: 'recent', size: 'md', visible: true }, { id: 'quick-access', size: 'md', visible: true }, { id: 'ai', size: 'md', visible: true },
  { id: 'focus', size: 'md', visible: false }, { id: 'week-summary', size: 'md', visible: false }, { id: 'quick-note', size: 'md', visible: false },
]
const DASHBOARD_WIDGET_IDS = new Set<DashboardWidgetId>(DEFAULT_DASHBOARD_WIDGETS.map((widget) => widget.id))
const WIDGET_SIZES = new Set(['sm', 'md', 'wide'] as const)
const BLOCK_TYPES = new Set<BlockType>([
  'paragraph', 'heading', 'subheading', 'bulleted', 'numbered', 'todo', 'divider',
  'callout', 'image', 'file', 'link', 'table', 'quote', 'code', 'chart', 'calendar',
])
const CALLOUT_TONES = new Set<CalloutTone>(['info', 'idea', 'warning', 'success'])
const BANNER_RATIOS = new Set<BannerRatio>(['wide', 'standard', 'cinematic'])
const BANNER_OVERLAYS = new Set<BannerOverlay>(['none', 'dark', 'light'])
const RECURRENCES = new Set<RecurrenceKind>(['daily', 'weekly', 'interval'])

const DEFAULT_BANNER: BannerConfig = {
  kind: 'color',
  color: '#6d7fa8',
  galleryId: null,
  assetId: null,
  positionX: 50,
  positionY: 50,
  zoom: 1,
  overlay: 'dark',
  overlayIntensity: 45,
  contrast: 100,
  ratio: 'wide',
}

const DEFAULT_PREFERENCES: Preferences = {
  theme: 'obsidian',
  font: 'system',
  accent: 'blue',
  sidebarCollapsed: false,
  aiPermissions: { readData: true, suggestions: true, writeData: true, destructive: true },
  dashboard: {
    widgets: DEFAULT_DASHBOARD_WIDGETS.map((widget) => ({ ...widget })),
    hero: { enabled: true, title: '', subtitle: '', imageId: null, imageKind: null, overlay: 'dark', overlayIntensity: 45 },
    quickNote: '',
  },
}

const DEFAULT_SETUP: SetupState = { completed: false, answers: null }

function isRecord(value: unknown): value is UnknownRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function requireString(value: unknown, field: string): string {
  if (typeof value !== 'string') throw new Error(`Campo inválido no backup: ${field}`)
  return value
}

function requireId(value: unknown, field: string): ID {
  const id = requireString(value, field)
  if (!id.trim()) throw new Error(`Campo inválido no backup: ${field}`)
  return id
}

function requireNumber(value: unknown, field: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) throw new Error(`Campo inválido no backup: ${field}`)
  return value
}

function requireArray(value: unknown, field: string): unknown[] {
  if (!Array.isArray(value)) throw new Error(`Campo inválido no backup: ${field}`)
  return value
}

function optionalString(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback
}

function nullableString(value: unknown): string | null {
  return typeof value === 'string' ? value : null
}

function optionalBoolean(value: unknown, fallback = false): boolean {
  return typeof value === 'boolean' ? value : fallback
}

function optionalNumber(value: unknown, fallback: number, min?: number, max?: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback
  if (min !== undefined && value < min) return min
  if (max !== undefined && value > max) return max
  return value
}

function enumValue<T extends string>(value: unknown, allowed: Set<T>, fallback: T): T {
  return typeof value === 'string' && allowed.has(value as T) ? value as T : fallback
}

function normalizeDetailLevel(value: unknown): DetailLevel {
  if (typeof value === 'number' && DETAIL_LEVELS.includes(value as DetailLevel)) return value as DetailLevel
  if (value === 'simples') return 2
  if (value === 'detalhada') return 4
  return DEFAULT_DETAIL
}

function stringList(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []
}

function numberList(value: unknown): number[] {
  return Array.isArray(value)
    ? value.filter((item): item is number => typeof item === 'number' && Number.isFinite(item))
    : []
}

function normalizeBanner(value: unknown): BannerConfig | null {
  if (value === null || value === undefined) return null
  if (!isRecord(value)) return null
  const color = optionalString(value.color, DEFAULT_BANNER.color)
  const validColor = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(color) || /^(?:rgb|hsl)a?\([^)]*\)$/i.test(color)
  return {
    kind: value.kind === 'image' ? 'image' : 'color',
    color: validColor ? color : DEFAULT_BANNER.color,
    galleryId: nullableString(value.galleryId),
    assetId: nullableString(value.assetId),
    positionX: optionalNumber(value.positionX, DEFAULT_BANNER.positionX, 0, 100),
    positionY: optionalNumber(value.positionY, DEFAULT_BANNER.positionY, 0, 100),
    zoom: optionalNumber(value.zoom, DEFAULT_BANNER.zoom, 1, 2),
    overlay: enumValue(value.overlay, BANNER_OVERLAYS, DEFAULT_BANNER.overlay),
    overlayIntensity: optionalNumber(value.overlayIntensity, DEFAULT_BANNER.overlayIntensity, 0, 90),
    contrast: optionalNumber(value.contrast, DEFAULT_BANNER.contrast, 80, 180),
    ratio: enumValue(value.ratio, BANNER_RATIOS, DEFAULT_BANNER.ratio),
  }
}

function normalizeProperties(value: unknown): PageProperty[] {
  if (!Array.isArray(value)) return []
  return value.flatMap((raw) => {
    if (!isRecord(raw)) return []
    const id = optionalString(raw.id)
    const key = optionalString(raw.key)
    if (!id || !key) return []
    return [{ id, key, value: optionalString(raw.value) }]
  }).slice(0, 200)
}

function normalizePages(value: unknown): Page[] {
  return requireArray(value, 'pages').map((raw, index) => {
    if (!isRecord(raw)) throw new Error(`Página inválida no backup (índice ${index})`)
    const id = requireId(raw.id, `pages[${index}].id`)
    const title = requireString(raw.title, `pages[${index}].title`)
    const order = requireNumber(raw.order, `pages[${index}].order`)
    return {
      id,
      parentId: nullableString(raw.parentId),
      title,
      icon: optionalString(raw.icon, '📄'),
      description: optionalString(raw.description),
      order,
      favorite: optionalBoolean(raw.favorite),
      banner: normalizeBanner(raw.banner),
      properties: normalizeProperties(raw.properties),
      templateKey: nullableString(raw.templateKey),
      createdAt: optionalNumber(raw.createdAt, Date.now()),
      updatedAt: optionalNumber(raw.updatedAt, Date.now()),
    }
  })
}

function normalizeBlocks(value: unknown): Block[] {
  return requireArray(value, 'blocks').map((raw, index) => {
    if (!isRecord(raw)) throw new Error(`Bloco inválido no backup (índice ${index})`)
    const id = requireId(raw.id, `blocks[${index}].id`)
    const pageId = requireId(raw.pageId, `blocks[${index}].pageId`)
    const type = enumValue(raw.type, BLOCK_TYPES, 'paragraph' as BlockType)
    if (raw.type !== type) throw new Error(`Tipo de bloco desconhecido no backup: ${String(raw.type)}`)
    const order = requireNumber(raw.order, `blocks[${index}].order`)
    const text = requireString(raw.text, `blocks[${index}].text`)
    const rows = Array.isArray(raw.rows)
      ? raw.rows.slice(0, 200).map((row) => stringList(row).slice(0, 50))
      : []
    const createdAt = optionalNumber(raw.createdAt, Date.now())
    const updatedAt = optionalNumber(raw.updatedAt, createdAt)
    return {
      id,
      pageId,
      type,
      order,
      text,
      checked: optionalBoolean(raw.checked),
      example: optionalBoolean(raw.example, inferExampleStatus({ type, text, createdAt, updatedAt })),
      priority: type === 'todo'
        ? (raw.priority === 1 || raw.priority === 2 || raw.priority === 3 ? raw.priority : 1)
        : undefined,
      url: optionalString(raw.url),
      assetId: nullableString(raw.assetId),
      caption: optionalString(raw.caption),
      language: optionalString(raw.language, 'typescript'),
      rows,
      tone: enumValue(raw.tone, CALLOUT_TONES, 'info'),
      createdAt,
      updatedAt,
    }
  })
}

function normalizeAssets(value: unknown): BackupFile['data']['assets'] {
  return requireArray(value, 'assets').map((raw, index) => {
    if (!isRecord(raw)) throw new Error(`Arquivo inválido no backup (índice ${index})`)
    const id = requireId(raw.id, `assets[${index}].id`)
    const data = requireString(raw.data, `assets[${index}].data`)
    if (!data.startsWith('data:') || !data.includes(';base64,')) {
      throw new Error(`Arquivo de mídia corrompido no backup (índice ${index}).`)
    }
    return {
      id,
      name: optionalString(raw.name, 'arquivo'),
      type: optionalString(raw.type, 'application/octet-stream'),
      size: optionalNumber(raw.size, 0, 0),
      createdAt: optionalNumber(raw.createdAt, Date.now()),
      data,
    }
  })
}

function normalizeDashboardLayout(value: unknown): Preferences['dashboard'] {
  const widgetsRaw = isRecord(value) && Array.isArray(value.widgets) ? value.widgets : []
  const byId = new Map<DashboardWidgetId, { visible: boolean; size: 'sm' | 'md' | 'wide' }>()
  for (const raw of widgetsRaw) {
    if (!isRecord(raw) || typeof raw.id !== 'string') continue
    if (!DASHBOARD_WIDGET_IDS.has(raw.id as DashboardWidgetId)) continue
    const size = typeof raw.size === 'string' && WIDGET_SIZES.has(raw.size as 'sm' | 'md' | 'wide') ? raw.size as 'sm' | 'md' | 'wide' : 'md'
    byId.set(raw.id as DashboardWidgetId, { visible: optionalBoolean(raw.visible, true), size })
  }
  const heroRaw = isRecord(value) && isRecord(value.hero) ? value.hero : {}
  return {
    widgets: DEFAULT_DASHBOARD_WIDGETS.map((widget) => {
      const found = byId.get(widget.id)
      return { id: widget.id, visible: found?.visible ?? widget.visible, size: found?.size ?? widget.size }
    }),
    hero: {
      enabled: optionalBoolean(heroRaw.enabled, true),
      title: optionalString(heroRaw.title).slice(0, 120),
      subtitle: optionalString(heroRaw.subtitle).slice(0, 200),
      imageId: typeof heroRaw.imageId === 'string' && heroRaw.imageId ? heroRaw.imageId : null,
      imageKind: heroRaw.imageKind === 'gallery' || heroRaw.imageKind === 'asset' ? heroRaw.imageKind : null,
      overlay: enumValue(heroRaw.overlay, BANNER_OVERLAYS, 'dark'),
      overlayIntensity: optionalNumber(heroRaw.overlayIntensity, 45, 0, 100),
    },
    quickNote: isRecord(value) ? optionalString(value.quickNote).slice(0, 2000) : '',
  }
}

function normalizePreferences(value: unknown): Preferences {
  if (!isRecord(value)) throw new Error('Preferências ausentes no backup.')
  const permissions = isRecord(value.aiPermissions) ? value.aiPermissions : {}
  return {
    theme: enumValue(value.theme, THEMES, DEFAULT_PREFERENCES.theme),
    font: enumValue(value.font, FONTS, DEFAULT_PREFERENCES.font),
    accent: enumValue(value.accent, ACCENTS, DEFAULT_PREFERENCES.accent),
    sidebarCollapsed: optionalBoolean(value.sidebarCollapsed),
    // Backups antigos podem conter chave/endpoint/modelo; nada disso é restaurado.
    aiPermissions: {
      readData: optionalBoolean(permissions.readData, DEFAULT_PREFERENCES.aiPermissions.readData),
      suggestions: optionalBoolean(permissions.suggestions, DEFAULT_PREFERENCES.aiPermissions.suggestions),
      writeData: optionalBoolean(permissions.writeData, DEFAULT_PREFERENCES.aiPermissions.writeData),
      destructive: optionalBoolean(permissions.destructive, DEFAULT_PREFERENCES.aiPermissions.destructive),
    },
    dashboard: normalizeDashboardLayout(value.dashboard),
  }
}

function normalizeSetup(value: unknown, hasPages: boolean): SetupState {
  if (!isRecord(value)) throw new Error('Configuração inicial ausente no backup.')
  // A missing flag on a backup that already has pages must not reopen onboarding,
  // otherwise "pular setup" would replace the restored pages with a new plan.
  const completed = optionalBoolean(value.completed, hasPages || DEFAULT_SETUP.completed)
  if (value.answers === null || value.answers === undefined) return { completed, answers: DEFAULT_SETUP.answers }
  if (!isRecord(value.answers)) return { completed, answers: DEFAULT_SETUP.answers }
  const answers = value.answers
  const notes: Record<string, string> = {}
  if (isRecord(answers.notes)) {
    for (const [key, note] of Object.entries(answers.notes)) {
      if (typeof note === 'string') notes[key] = note
    }
  }
  return {
    completed,
    answers: {
      organize: stringList(answers.organize),
      goals: stringList(answers.goals),
      routines: stringList(answers.routines),
      style: stringList(answers.style),
      tracking: stringList(answers.tracking),
      metrics: stringList(answers.metrics),
      detail: normalizeDetailLevel(answers.detail),
      notes,
    },
  }
}

function normalizeRoutines(value: unknown): RoutinesData {
  const empty: RoutinesData = { tasks: [], history: {} }
  if (value === undefined || value === null) return empty
  if (!isRecord(value)) throw new Error('Rotinas inválidas no backup.')

  const tasks: RecurringTask[] = (Array.isArray(value.tasks) ? value.tasks : [])
    .slice(0, 500)
    .flatMap((raw): RecurringTask[] => {
      if (!isRecord(raw)) return []
      const id = requireId(raw.id, 'routines.tasks[].id')
      const text = optionalString(raw.text).trim()
      if (!text) return []
      const recurrence = enumValue(raw.recurrence, RECURRENCES, 'daily')
      const now = Date.now()
      return [{
        id,
        text,
        priority: raw.priority === 1 || raw.priority === 2 || raw.priority === 3 ? raw.priority : 1,
        recurrence,
        weekdays: recurrence === 'weekly'
          ? [...new Set(numberList(raw.weekdays))].filter((day) => Number.isInteger(day) && day >= 0 && day <= 6)
          : [],
        intervalDays: recurrence === 'interval'
          ? optionalNumber(raw.intervalDays, 2, 1, 365)
          : 0,
        startDate: /^\d{4}-\d{2}-\d{2}$/.test(optionalString(raw.startDate))
          ? optionalString(raw.startDate)
          : new Date(now).toISOString().slice(0, 10),
        createdAt: optionalNumber(raw.createdAt, now),
        updatedAt: optionalNumber(raw.updatedAt, now),
      }]
    })

  const history: RoutinesData['history'] = {}
  if (isRecord(value.history)) {
    for (const [key, ids] of Object.entries(value.history)) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) continue
      const list = [...new Set(stringList(ids))]
      if (list.length) history[key] = list
    }
  }

  return { tasks, history }
}

/** Validates and normalizes untrusted JSON before it is allowed to touch local storage. */
export function validateBackup(input: unknown): BackupFile {
  if (!isRecord(input)) throw new Error('O arquivo não contém um objeto JSON válido.')
  if (input.format !== 'personal-os-backup') throw new Error('Este arquivo não é um backup do Personal OS.')
  if (input.version !== 1) throw new Error('Versão de backup não suportada.')
  const exportedAt = requireString(input.exportedAt, 'exportedAt')
  if (!isRecord(input.data)) throw new Error('Dados do backup ausentes.')

  const pages = normalizePages(input.data.pages)
  return {
    format: 'personal-os-backup',
    version: 1,
    exportedAt,
    data: {
      pages,
      blocks: normalizeBlocks(input.data.blocks),
      assets: normalizeAssets(input.data.assets),
      preferences: normalizePreferences(input.data.preferences),
      setup: normalizeSetup(input.data.setup, pages.length > 0),
      routines: normalizeRoutines(input.data.routines),
      agenda: normalizeAgenda(input.data.agenda),
      agentMemory: normalizeAgentMemory(input.data.agentMemory),
      agentChat: normalizeAgentChat(input.data.agentChat),
    },
  }
}

export function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(new Error('Não foi possível ler o arquivo.'))
    reader.readAsDataURL(blob)
  })
}

export function base64ToBlob(dataUrl: string): Blob {
  const [header, payload] = dataUrl.split(',')
  const mime = header.match(/data:([^;]+)/)?.[1] ?? 'application/octet-stream'
  const binary = atob(payload)
  const bytes = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index)
  return new Blob([bytes], { type: mime })
}

export async function readBackupFile(file: File): Promise<BackupFile> {
  if (file.size > 100 * 1024 * 1024) throw new Error('O backup é maior que 100 MB.')
  const text = await file.text()
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    throw new Error('Não foi possível ler o JSON do backup.')
  }
  return validateBackup(parsed)
}

export function downloadBackup(backup: BackupFile): void {
  const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = `personal-os-backup-${new Date().toISOString().slice(0, 10)}.json`
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}
