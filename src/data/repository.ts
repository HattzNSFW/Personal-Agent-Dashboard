import { db, type AssetRecord } from './db'
import type {
  AgendaEntry, AISuggestion, AgentMemory, AgentMessage, Block, DatabaseDef, FinanceData, Goal, Habit, MediaItem, Page, Preferences,
  Project, RoutinesData, SetupState,
} from '../types/domain'
import {
  EMPTY_AGENT_MEMORY, normalizeAgentChat, normalizeAgentMemory,
} from '../lib/memory'
import { normalizeAgenda } from '../lib/schedule'
import { inferExampleStatus } from '../lib/presets'
import { normalizeColSpan, normalizeRowSpan, spansForSize } from '../lib/dashboard'

export const DEFAULT_DASHBOARD_LAYOUT: Preferences['dashboard'] = {
  widgets: [
    { id: 'overview', visible: true, size: 'wide' },
    { id: 'tasks', visible: true, size: 'md' },
    { id: 'routines', visible: true, size: 'md' },
    { id: 'agenda', visible: true, size: 'md' },
    { id: 'goals', visible: true, size: 'md' },
    { id: 'progress', visible: true, size: 'md' },
    { id: 'activity-chart', visible: true, size: 'md' },
    { id: 'spaces-chart', visible: true, size: 'md' },
    { id: 'calendar', visible: true, size: 'md' },
    { id: 'upcoming-dates', visible: true, size: 'md' },
    { id: 'recent', visible: true, size: 'md' },
    { id: 'quick-access', visible: true, size: 'md' },
    { id: 'ai', visible: true, size: 'md' },
    { id: 'focus', visible: false, size: 'md' },
    { id: 'week-summary', visible: false, size: 'md' },
    { id: 'quick-note', visible: false, size: 'md' },
  ],
  hero: {
    enabled: true,
    title: '',
    subtitle: '',
    imageId: null,
    imageKind: null,
    overlay: 'dark',
    overlayIntensity: 45,
  },
  quickNote: '',
  savedLayouts: [],
}

export const DEFAULT_PREFERENCES: Preferences = {
  theme: 'obsidian',
  font: 'system',
  accent: 'blue',
  accentByArea: {},
  sidebarCollapsed: false,
  aiPermissions: {
    readData: true,
    suggestions: true,
    writeData: true,
    destructive: true,
  },
  dashboard: DEFAULT_DASHBOARD_LAYOUT,
}

/** Campos e segredos da versão antiga que não devem sobreviver à migração. */
const LEGACY_AI_KEYS = new Set([
  'aiEndpoint', 'aiModel', 'aiExternalEnabled', 'aiKeyConfigured', 'apiKey', 'aiCredentials',
])

const FONTS = new Set<Preferences['font']>(['system', 'inter', 'manrope', 'dm-sans', 'serif'])
const THEMES = new Set<Preferences['theme']>(['dark', 'light', 'midnight', 'pearl', 'lavender', 'sage', 'obsidian'])
const ACCENTS = new Set<Preferences['accent']>(['blue', 'silver', 'violet', 'emerald', 'amber', 'rose', 'cyan'])
const AREA_IDS = new Set(['dashboard', 'pages', 'routines', 'agenda', 'goals', 'habits', 'projects', 'databases', 'finance', 'media', 'settings', 'ai'] as const)
const DASHBOARD_WIDGET_IDS = new Set(DEFAULT_DASHBOARD_LAYOUT.widgets.map((widget) => widget.id))
const WIDGET_SIZES = new Set(['sm', 'md', 'wide'] as const)
const HERO_OVERLAYS = new Set(['none', 'dark', 'light'] as const)

function normalizeDashboardWidgets(rawWidgets: unknown): Preferences['dashboard']['widgets'] {
  const list = Array.isArray(rawWidgets) ? rawWidgets : []
  type RawWidget = { id: string; visible?: boolean; size?: string; colSpan?: unknown; rowSpan?: unknown }
  const byId = new Map(
    list
      .filter((widget): widget is RawWidget => Boolean(widget) && typeof widget === 'object'
        && typeof (widget as { id?: unknown }).id === 'string'
        && DASHBOARD_WIDGET_IDS.has((widget as { id: string }).id as never))
      .map((widget) => [widget.id, widget]),
  )
  return DEFAULT_DASHBOARD_LAYOUT.widgets.map((widget) => {
    const found = byId.get(widget.id)
    const size = found && typeof found.size === 'string' && WIDGET_SIZES.has(found.size as 'sm' | 'md' | 'wide')
      ? (found.size as 'sm' | 'md' | 'wide')
      : widget.size
    const fallback = spansForSize(size)
    const result: Preferences['dashboard']['widgets'][number] = {
      id: widget.id,
      visible: found?.visible ?? widget.visible,
      size,
    }
    if (found && ('colSpan' in found || 'rowSpan' in found)) {
      result.colSpan = normalizeColSpan(found.colSpan, fallback.colSpan)
      result.rowSpan = normalizeRowSpan(found.rowSpan, fallback.rowSpan)
    }
    return result
  })
}

function normalizeDashboardHero(rawHero: unknown): Preferences['dashboard']['hero'] {
  const hero = rawHero && typeof rawHero === 'object' ? rawHero as Partial<Preferences['dashboard']['hero']> : undefined
  return {
    enabled: hero?.enabled ?? DEFAULT_DASHBOARD_LAYOUT.hero.enabled,
    title: typeof hero?.title === 'string' ? hero.title.slice(0, 120) : DEFAULT_DASHBOARD_LAYOUT.hero.title,
    subtitle: typeof hero?.subtitle === 'string' ? hero.subtitle.slice(0, 200) : DEFAULT_DASHBOARD_LAYOUT.hero.subtitle,
    imageId: typeof hero?.imageId === 'string' && hero.imageId ? hero.imageId : null,
    imageKind: hero?.imageKind === 'gallery' || hero?.imageKind === 'asset' ? hero.imageKind : null,
    overlay: hero?.overlay && HERO_OVERLAYS.has(hero.overlay) ? hero.overlay : DEFAULT_DASHBOARD_LAYOUT.hero.overlay,
    overlayIntensity: typeof hero?.overlayIntensity === 'number' ? Math.min(100, Math.max(0, Math.round(hero.overlayIntensity))) : DEFAULT_DASHBOARD_LAYOUT.hero.overlayIntensity,
  }
}

function normalizeDashboardLayout(stored: Preferences['dashboard'] | undefined): Preferences['dashboard'] {
  const raw = stored as (Partial<Preferences['dashboard']> & { savedLayouts?: unknown }) | undefined
  const quickNote = typeof raw?.quickNote === 'string' ? raw.quickNote.slice(0, 2000) : DEFAULT_DASHBOARD_LAYOUT.quickNote
  const savedLayoutsRaw = Array.isArray(raw?.savedLayouts) ? raw.savedLayouts : []
  const savedLayouts = savedLayoutsRaw.flatMap((entry) => {
    if (!entry || typeof entry !== 'object') return []
    const item = entry as unknown as Record<string, unknown>
    const id = typeof item.id === 'string' && item.id ? item.id : null
    const name = typeof item.name === 'string' ? item.name.trim().slice(0, 60) : ''
    if (!id || !name) return []
    const createdAt = typeof item.createdAt === 'number' ? item.createdAt : Date.now()
    const updatedAt = typeof item.updatedAt === 'number' ? item.updatedAt : createdAt
    return [{
      id,
      name,
      widgets: normalizeDashboardWidgets(item.widgets),
      hero: normalizeDashboardHero(item.hero),
      quickNote: typeof item.quickNote === 'string' ? item.quickNote.slice(0, 2000) : '',
      createdAt,
      updatedAt,
    }]
  }).slice(0, 12)
  return {
    widgets: normalizeDashboardWidgets(raw?.widgets),
    hero: normalizeDashboardHero(raw?.hero),
    quickNote,
    savedLayouts,
  }
}

function normalizeAccentByArea(raw: unknown): Preferences['accentByArea'] {
  if (!raw || typeof raw !== 'object') return {}
  const entries = Object.entries(raw as Record<string, unknown>)
  const result: Preferences['accentByArea'] = {}
  for (const [key, value] of entries) {
    if (AREA_IDS.has(key as never) && ACCENTS.has(value as Preferences['accent'])) {
      result[key as keyof Preferences['accentByArea']] = value as Preferences['accent']
    }
  }
  return result
}

function normalizeStoredPreferences(stored: Partial<Preferences> | undefined): Preferences {
  if (!stored) return {
    ...DEFAULT_PREFERENCES,
    accentByArea: {},
    aiPermissions: { ...DEFAULT_PREFERENCES.aiPermissions },
    dashboard: normalizeDashboardLayout(undefined),
  }
  const font = FONTS.has(stored.font as Preferences['font']) ? stored.font as Preferences['font'] : DEFAULT_PREFERENCES.font
  const theme = THEMES.has(stored.theme as Preferences['theme']) ? stored.theme as Preferences['theme'] : DEFAULT_PREFERENCES.theme
  const accent = ACCENTS.has(stored.accent as Preferences['accent']) ? stored.accent as Preferences['accent'] : DEFAULT_PREFERENCES.accent
  return {
    theme,
    font,
    accent,
    accentByArea: normalizeAccentByArea((stored as Record<string, unknown>).accentByArea),
    sidebarCollapsed: stored.sidebarCollapsed ?? DEFAULT_PREFERENCES.sidebarCollapsed,
    aiPermissions: { ...DEFAULT_PREFERENCES.aiPermissions, ...stored.aiPermissions },
    dashboard: normalizeDashboardLayout(stored.dashboard),
  }
}

export const DEFAULT_SETUP: SetupState = { completed: false, answers: null }

export const DEFAULT_ROUTINES: RoutinesData = { tasks: [], history: {} }
export const DEFAULT_AGENDA: AgendaEntry[] = []
export const DEFAULT_AGENT_MEMORY: AgentMemory = EMPTY_AGENT_MEMORY
export const DEFAULT_GOALS: Goal[] = []
export const DEFAULT_HABITS: Habit[] = []
export const DEFAULT_PROJECTS: Project[] = []
export const DEFAULT_DATABASES: DatabaseDef[] = []
export const DEFAULT_FINANCE: FinanceData = { transactions: [] }
export const DEFAULT_MEDIA: MediaItem[] = []

function normalizeGoals(raw: unknown): Goal[] {
  if (!Array.isArray(raw)) return []
  return raw.flatMap((entry) => {
    if (!entry || typeof entry !== 'object') return []
    const item = entry as Record<string, unknown>
    const id = typeof item.id === 'string' && item.id ? item.id : null
    const title = typeof item.title === 'string' ? item.title.trim().slice(0, 120) : ''
    if (!id || !title) return []
    const status: Goal['status'] = item.status === 'done' || item.status === 'paused' ? item.status : 'active'
    const progressRaw = typeof item.progress === 'number' ? item.progress : 0
    const progress = Math.min(100, Math.max(0, Math.round(progressRaw)))
    return [{
      id,
      title,
      description: typeof item.description === 'string' ? item.description.slice(0, 1000) : '',
      status,
      targetDate: typeof item.targetDate === 'string' && item.targetDate ? item.targetDate.slice(0, 10) : null,
      progress,
      createdAt: typeof item.createdAt === 'number' ? item.createdAt : Date.now(),
      updatedAt: typeof item.updatedAt === 'number' ? item.updatedAt : Date.now(),
    }]
  }).slice(0, 200)
}

function normalizeHabits(raw: unknown): Habit[] {
  if (!Array.isArray(raw)) return []
  return raw.flatMap((entry) => {
    if (!entry || typeof entry !== 'object') return []
    const item = entry as Record<string, unknown>
    const id = typeof item.id === 'string' && item.id ? item.id : null
    const name = typeof item.name === 'string' ? item.name.trim().slice(0, 120) : ''
    if (!id || !name) return []
    const cadence: Habit['cadence'] = item.cadence === 'weekly' ? 'weekly' : 'daily'
    const targetPerWeek = typeof item.targetPerWeek === 'number' ? Math.min(7, Math.max(1, Math.round(item.targetPerWeek))) : (cadence === 'daily' ? 7 : 3)
    const checkinsRaw = item.checkins && typeof item.checkins === 'object' ? item.checkins as Record<string, unknown> : {}
    const checkins: Record<string, boolean> = {}
    for (const [k, v] of Object.entries(checkinsRaw)) {
      if (/^\d{4}-\d{2}-\d{2}$/.test(k) && v === true) checkins[k] = true
    }
    return [{
      id, name, cadence, targetPerWeek, checkins,
      archived: item.archived === true,
      createdAt: typeof item.createdAt === 'number' ? item.createdAt : Date.now(),
      updatedAt: typeof item.updatedAt === 'number' ? item.updatedAt : Date.now(),
    }]
  }).slice(0, 300)
}

function normalizeProjects(raw: unknown): Project[] {
  if (!Array.isArray(raw)) return []
  return raw.flatMap((entry) => {
    if (!entry || typeof entry !== 'object') return []
    const item = entry as Record<string, unknown>
    const id = typeof item.id === 'string' && item.id ? item.id : null
    const name = typeof item.name === 'string' ? item.name.trim().slice(0, 120) : ''
    if (!id || !name) return []
    const status: Project['status'] = item.status === 'done' || item.status === 'paused' ? item.status : 'active'
    const tasksRaw = Array.isArray(item.tasks) ? item.tasks : []
    const tasks = tasksRaw.flatMap((t) => {
      if (!t || typeof t !== 'object') return []
      const tt = t as Record<string, unknown>
      const tid = typeof tt.id === 'string' && tt.id ? tt.id : null
      const text = typeof tt.text === 'string' ? tt.text.trim().slice(0, 200) : ''
      if (!tid || !text) return []
      return [{ id: tid, text, done: tt.done === true }]
    }).slice(0, 200)
    return [{
      id, name,
      description: typeof item.description === 'string' ? item.description.slice(0, 2000) : '',
      status,
      dueDate: typeof item.dueDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(item.dueDate) ? item.dueDate : null,
      tasks,
      createdAt: typeof item.createdAt === 'number' ? item.createdAt : Date.now(),
      updatedAt: typeof item.updatedAt === 'number' ? item.updatedAt : Date.now(),
    }]
  }).slice(0, 200)
}

function normalizeDatabases(raw: unknown): DatabaseDef[] {
  if (!Array.isArray(raw)) return []
  return raw.flatMap((entry) => {
    if (!entry || typeof entry !== 'object') return []
    const item = entry as Record<string, unknown>
    const id = typeof item.id === 'string' && item.id ? item.id : null
    const name = typeof item.name === 'string' ? item.name.trim().slice(0, 120) : ''
    if (!id || !name) return []
    const colsRaw = Array.isArray(item.columns) ? item.columns : []
    const columns = colsRaw.flatMap((c) => {
      if (!c || typeof c !== 'object') return []
      const cc = c as Record<string, unknown>
      const cid = typeof cc.id === 'string' && cc.id ? cc.id : null
      const cname = typeof cc.name === 'string' ? cc.name.trim().slice(0, 80) : ''
      const type = ['text','number','select','date','checkbox'].includes(cc.type as string) ? cc.type as DatabaseDef['columns'][number]['type'] : 'text'
      if (!cid || !cname) return []
      const options = Array.isArray(cc.options) ? cc.options.filter((o): o is string => typeof o === 'string').map((o) => o.slice(0, 60)).slice(0, 50) : undefined
      return [{ id: cid, name: cname, type, ...(options ? { options } : {}) }]
    }).slice(0, 30)
    const colIds = new Set(columns.map((c) => c.id))
    const rowsRaw = Array.isArray(item.rows) ? item.rows : []
    const rows = rowsRaw.flatMap((r) => {
      if (!r || typeof r !== 'object') return []
      const rr = r as Record<string, unknown>
      const rid = typeof rr.id === 'string' && rr.id ? rr.id : null
      if (!rid) return []
      const cellsRaw = rr.cells && typeof rr.cells === 'object' ? rr.cells as Record<string, unknown> : {}
      const cells: DatabaseDef['rows'][number]['cells'] = {}
      for (const [k, v] of Object.entries(cellsRaw)) {
        if (!colIds.has(k)) continue
        if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean' || v === null) cells[k] = v as string | number | boolean | null
      }
      return [{ id: rid, cells }]
    }).slice(0, 500)
    return [{
      id, name,
      description: typeof item.description === 'string' ? item.description.slice(0, 1000) : '',
      columns, rows,
      createdAt: typeof item.createdAt === 'number' ? item.createdAt : Date.now(),
      updatedAt: typeof item.updatedAt === 'number' ? item.updatedAt : Date.now(),
    }]
  }).slice(0, 50)
}

function normalizeFinance(raw: unknown): FinanceData {
  if (!raw || typeof raw !== 'object') return { transactions: [] }
  const obj = raw as Record<string, unknown>
  const txRaw = Array.isArray(obj.transactions) ? obj.transactions : []
  const transactions = txRaw.flatMap((entry) => {
    if (!entry || typeof entry !== 'object') return []
    const t = entry as Record<string, unknown>
    const id = typeof t.id === 'string' && t.id ? t.id : null
    if (!id) return []
    const kind: FinanceData['transactions'][number]['kind'] = t.kind === 'income' ? 'income' : 'expense'
    const amountCents = typeof t.amountCents === 'number' && Number.isFinite(t.amountCents) ? Math.max(0, Math.round(t.amountCents)) : 0
    const date = typeof t.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(t.date) ? t.date : new Date().toISOString().slice(0, 10)
    return [{
      id, kind, amountCents,
      category: typeof t.category === 'string' ? t.category.slice(0, 60) : 'Outros',
      note: typeof t.note === 'string' ? t.note.slice(0, 200) : '',
      date,
      createdAt: typeof t.createdAt === 'number' ? t.createdAt : Date.now(),
    }]
  }).slice(0, 2000)
  return { transactions }
}

function normalizeMedia(raw: unknown): MediaItem[] {
  if (!Array.isArray(raw)) return []
  const kinds = new Set(['music','video','podcast','book','article','other'])
  const statuses = new Set(['planned','doing','done'])
  return raw.flatMap((entry) => {
    if (!entry || typeof entry !== 'object') return []
    const item = entry as Record<string, unknown>
    const id = typeof item.id === 'string' && item.id ? item.id : null
    const title = typeof item.title === 'string' ? item.title.trim().slice(0, 160) : ''
    if (!id || !title) return []
    const kind = kinds.has(item.kind as string) ? item.kind as MediaItem['kind'] : 'other'
    const status = statuses.has(item.status as string) ? item.status as MediaItem['status'] : 'planned'
    const url = typeof item.url === 'string' ? item.url.slice(0, 1000) : ''
    return [{
      id, title, kind, url, status,
      notes: typeof item.notes === 'string' ? item.notes.slice(0, 2000) : '',
      createdAt: typeof item.createdAt === 'number' ? item.createdAt : Date.now(),
      updatedAt: typeof item.updatedAt === 'number' ? item.updatedAt : Date.now(),
    }]
  }).slice(0, 500)
}

export interface PersistedData {
  pages: Page[]
  blocks: Block[]
  assets: AssetRecord[]
  aiSuggestions: AISuggestion[]
  routines: RoutinesData
  agenda: AgendaEntry[]
  agentMemory: AgentMemory
  agentChat: AgentMessage[]
  goals: Goal[]
  habits: Habit[]
  projects: Project[]
  databases: DatabaseDef[]
  finance: FinanceData
  media: MediaItem[]
  preferences: Preferences
  setup: SetupState
}

export async function loadAll(): Promise<PersistedData> {
  // A versão antiga guardava a chave no IndexedDB. Ela não é mais usada: removemos
  // o registro e os campos obsoletos antes de carregar qualquer preferência.
  const storedPreferences = (await db.settings.get('preferences'))?.value as
    | (Partial<Preferences> & Record<string, unknown>)
    | undefined
  const preferences = normalizeStoredPreferences(storedPreferences)
  const hasLegacyData = Boolean(
    storedPreferences && Object.keys(storedPreferences).some((key) => LEGACY_AI_KEYS.has(key)),
  )
  await Promise.all([
    db.settings.delete('ai-credentials'),
    hasLegacyData ? putSetting('preferences', preferences) : Promise.resolve(),
  ])

  const [
    pages, blocks, assets, setupRecord, suggestionRecord, routineRecord,
    agendaRecord, memoryRecord, chatRecord, goalsRecord,
    habitsRecord, projectsRecord, databasesRecord, financeRecord, mediaRecord,
  ] = await Promise.all([
    db.pages.toArray(),
    db.blocks.toArray(),
    db.assets.toArray(),
    db.settings.get('setup'),
    db.settings.get('ai-suggestions'),
    db.settings.get('routines'),
    db.settings.get('agenda'),
    db.settings.get('agent-memory'),
    db.settings.get('agent-chat'),
    db.settings.get('goals'),
    db.settings.get('habits'),
    db.settings.get('projects'),
    db.settings.get('databases'),
    db.settings.get('finance'),
    db.settings.get('media'),
  ])
  return {
    pages,
    blocks: blocks.map((block) => block.example === undefined
      ? { ...block, example: inferExampleStatus(block) }
      : block),
    assets,
    aiSuggestions: Array.isArray(suggestionRecord?.value)
      ? suggestionRecord.value as AISuggestion[]
      : [],
    routines: {
      tasks: Array.isArray((routineRecord?.value as RoutinesData | undefined)?.tasks)
        ? (routineRecord?.value as RoutinesData).tasks
        : [],
      history: (routineRecord?.value as RoutinesData | undefined)?.history ?? {},
    },
    agenda: normalizeAgenda(agendaRecord?.value),
    agentMemory: normalizeAgentMemory(memoryRecord?.value),
    agentChat: normalizeAgentChat(chatRecord?.value),
    goals: normalizeGoals(goalsRecord?.value),
    habits: normalizeHabits(habitsRecord?.value),
    projects: normalizeProjects(projectsRecord?.value),
    databases: normalizeDatabases(databasesRecord?.value),
    finance: normalizeFinance(financeRecord?.value),
    media: normalizeMedia(mediaRecord?.value),
    preferences,
    setup: { ...DEFAULT_SETUP, ...(setupRecord?.value as Partial<SetupState> | undefined) },
  }
}

export const savePage = (page: Page) => db.pages.put(page)
export const savePages = (pages: Page[]) => db.pages.bulkPut(pages)
export const deletePages = (ids: string[]) => db.pages.bulkDelete(ids)
export const saveBlock = (block: Block) => db.blocks.put(block)
export const saveBlocks = (blocks: Block[]) => db.blocks.bulkPut(blocks)
export const deleteBlocks = (ids: string[]) => db.blocks.bulkDelete(ids)

/** Replaces every page and block with a fresh workspace, keeping other settings. */
export async function replaceWorkspace(pages: Page[], blocks: Block[]): Promise<void> {
  await db.transaction('rw', db.pages, db.blocks, async () => {
    await Promise.all([db.pages.clear(), db.blocks.clear()])
    await Promise.all([
      pages.length ? db.pages.bulkAdd(pages) : Promise.resolve(),
      blocks.length ? db.blocks.bulkAdd(blocks) : Promise.resolve(),
    ])
  })
}
export const putAsset = (asset: AssetRecord) => db.assets.put(asset)
export const deleteAsset = (id: string) => db.assets.delete(id)

export async function getAssetBlob(id: string): Promise<Blob | undefined> {
  const asset = await db.assets.get(id)
  return asset?.blob
}

export async function putSetting(key: string, value: unknown): Promise<void> {
  await db.settings.put({ key, value })
}

export async function replaceAll(data: PersistedData): Promise<void> {
  await db.transaction('rw', db.pages, db.blocks, db.assets, db.settings, async () => {
    await Promise.all([
      db.pages.clear(),
      db.blocks.clear(),
      db.assets.clear(),
      db.settings.clear(),
    ])
    await Promise.all([
      data.pages.length ? db.pages.bulkAdd(data.pages) : Promise.resolve(),
      data.blocks.length ? db.blocks.bulkAdd(data.blocks) : Promise.resolve(),
      data.assets.length ? db.assets.bulkAdd(data.assets) : Promise.resolve(),
      db.settings.bulkAdd([
        { key: 'preferences', value: data.preferences },
        { key: 'setup', value: data.setup },
        { key: 'ai-suggestions', value: data.aiSuggestions },
        { key: 'routines', value: data.routines },
        { key: 'agenda', value: data.agenda },
        { key: 'agent-memory', value: data.agentMemory },
        { key: 'agent-chat', value: data.agentChat },
        { key: 'goals', value: data.goals },
        { key: 'habits', value: data.habits },
        { key: 'projects', value: data.projects },
        { key: 'databases', value: data.databases },
        { key: 'finance', value: data.finance },
        { key: 'media', value: data.media },
      ]),
    ])
  })
}
