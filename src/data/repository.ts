import { db, type AssetRecord } from './db'
import type {
  AgendaEntry, AISuggestion, AgentMemory, AgentMessage, Block, Page, Preferences,
  RoutinesData, SetupState,
} from '../types/domain'
import {
  EMPTY_AGENT_MEMORY, normalizeAgentChat, normalizeAgentMemory,
} from '../lib/memory'
import { normalizeAgenda } from '../lib/schedule'
import { inferExampleStatus } from '../lib/presets'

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
}

export const DEFAULT_PREFERENCES: Preferences = {
  theme: 'obsidian',
  font: 'system',
  accent: 'blue',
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
const DASHBOARD_WIDGET_IDS = new Set(DEFAULT_DASHBOARD_LAYOUT.widgets.map((widget) => widget.id))
const WIDGET_SIZES = new Set(['sm', 'md', 'wide'] as const)
const HERO_OVERLAYS = new Set(['none', 'dark', 'light'] as const)

function normalizeDashboardLayout(stored: Preferences['dashboard'] | undefined): Preferences['dashboard'] {
  const byId = new Map((stored?.widgets ?? []).filter((widget) => DASHBOARD_WIDGET_IDS.has(widget.id)).map((widget) => [widget.id, widget]))
  const rawHero = (stored as { hero?: Partial<Preferences['dashboard']['hero']> } | undefined)?.hero
  const quickNote = typeof (stored as { quickNote?: unknown } | undefined)?.quickNote === 'string'
    ? ((stored as { quickNote?: string }).quickNote ?? '').slice(0, 2000)
    : DEFAULT_DASHBOARD_LAYOUT.quickNote
  return {
    widgets: DEFAULT_DASHBOARD_LAYOUT.widgets.map((widget) => {
      const found = byId.get(widget.id)
      const size = found && WIDGET_SIZES.has(found.size as typeof widget.size) ? found.size : widget.size
      return { id: widget.id, visible: found?.visible ?? widget.visible, size }
    }),
    hero: {
      enabled: rawHero?.enabled ?? DEFAULT_DASHBOARD_LAYOUT.hero.enabled,
      title: typeof rawHero?.title === 'string' ? rawHero.title.slice(0, 120) : DEFAULT_DASHBOARD_LAYOUT.hero.title,
      subtitle: typeof rawHero?.subtitle === 'string' ? rawHero.subtitle.slice(0, 200) : DEFAULT_DASHBOARD_LAYOUT.hero.subtitle,
      imageId: typeof rawHero?.imageId === 'string' && rawHero.imageId ? rawHero.imageId : null,
      imageKind: rawHero?.imageKind === 'gallery' || rawHero?.imageKind === 'asset' ? rawHero.imageKind : null,
      overlay: rawHero?.overlay && HERO_OVERLAYS.has(rawHero.overlay) ? rawHero.overlay : DEFAULT_DASHBOARD_LAYOUT.hero.overlay,
      overlayIntensity: typeof rawHero?.overlayIntensity === 'number' ? Math.min(100, Math.max(0, Math.round(rawHero.overlayIntensity))) : DEFAULT_DASHBOARD_LAYOUT.hero.overlayIntensity,
    },
    quickNote,
  }
}

function normalizeStoredPreferences(stored: Partial<Preferences> | undefined): Preferences {
  if (!stored) return {
    ...DEFAULT_PREFERENCES,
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
    sidebarCollapsed: stored.sidebarCollapsed ?? DEFAULT_PREFERENCES.sidebarCollapsed,
    aiPermissions: { ...DEFAULT_PREFERENCES.aiPermissions, ...stored.aiPermissions },
    dashboard: normalizeDashboardLayout(stored.dashboard),
  }
}

export const DEFAULT_SETUP: SetupState = { completed: false, answers: null }

export const DEFAULT_ROUTINES: RoutinesData = { tasks: [], history: {} }
export const DEFAULT_AGENDA: AgendaEntry[] = []
export const DEFAULT_AGENT_MEMORY: AgentMemory = EMPTY_AGENT_MEMORY

export interface PersistedData {
  pages: Page[]
  blocks: Block[]
  assets: AssetRecord[]
  aiSuggestions: AISuggestion[]
  routines: RoutinesData
  agenda: AgendaEntry[]
  agentMemory: AgentMemory
  agentChat: AgentMessage[]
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
    agendaRecord, memoryRecord, chatRecord,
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
      ]),
    ])
  })
}
