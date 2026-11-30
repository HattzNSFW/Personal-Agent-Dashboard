import { useCallback, useEffect, useState } from 'react'
import { db } from '../data/db'
import { createId } from './id'

/**
 * Presets de filtro/visualização por área. Ficam em uma chave separada do
 * IndexedDB e nunca guardam credenciais — apenas preferências de interface.
 */

export type PresetArea =
  | 'pages' | 'routines' | 'agenda' | 'goals' | 'habits'
  | 'projects' | 'databases' | 'finance' | 'media'

export interface ViewState {
  filter: string
  sort: string
  density: 'comfortable' | 'compact'
  query: string
}

export interface ViewPreset {
  id: string
  name: string
  area: PresetArea
  view: ViewState
  createdAt: number
  updatedAt: number
}

export interface AreaViewConfig {
  current: ViewState
  activeId: string | null
  presets: ViewPreset[]
}

export type ViewPresetsData = Partial<Record<PresetArea, AreaViewConfig>>

export const DEFAULT_VIEW: ViewState = { filter: 'all', sort: 'recent', density: 'comfortable', query: '' }

export const DEFAULT_VIEWS: Partial<Record<PresetArea, Partial<ViewState>>> = {
  pages: { sort: 'recent' },
  routines: { sort: 'name' },
  agenda: { sort: 'date' },
  goals: { sort: 'recent' },
  habits: { sort: 'name' },
  projects: { sort: 'recent' },
  databases: { sort: 'name' },
  finance: { sort: 'date' },
  media: { sort: 'recent' },
}

const AREAS = new Set<PresetArea>([
  'pages', 'routines', 'agenda', 'goals', 'habits', 'projects', 'databases', 'finance', 'media',
])
const STORAGE_KEY = 'view-presets'
const CHANGE_EVENT = 'view-presets-changed'
const MAX_PRESETS = 16

function text(value: unknown, max: number): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : ''
}

export function normalizeViewState(raw: unknown, area?: PresetArea): ViewState {
  const value = raw && typeof raw === 'object' ? raw as Partial<ViewState> : {}
  const defaults = { ...DEFAULT_VIEW, ...(area ? DEFAULT_VIEWS[area] ?? {} : {}) }
  return {
    filter: text(value.filter, 40) || defaults.filter,
    sort: text(value.sort, 40) || defaults.sort,
    density: value.density === 'compact' ? 'compact' : 'comfortable',
    query: text(value.query, 120),
  }
}

function normalizePreset(raw: unknown, area: PresetArea): ViewPreset | null {
  if (!raw || typeof raw !== 'object') return null
  const item = raw as Partial<ViewPreset>
  const id = text(item.id, 120)
  const name = text(item.name, 60)
  if (!id || !name) return null
  const now = Date.now()
  return {
    id,
    name,
    area,
    view: normalizeViewState(item.view, area),
    createdAt: typeof item.createdAt === 'number' ? item.createdAt : now,
    updatedAt: typeof item.updatedAt === 'number' ? item.updatedAt : now,
  }
}

export function normalizeViewPresets(raw: unknown): ViewPresetsData {
  if (!raw || typeof raw !== 'object') return {}
  const source = raw as Record<string, unknown>
  const result: ViewPresetsData = {}
  for (const area of AREAS) {
    const entry = source[area]
    if (!entry || typeof entry !== 'object') continue
    const value = entry as Partial<AreaViewConfig>
    const presets = Array.isArray(value.presets)
      ? value.presets.map((preset) => normalizePreset(preset, area)).filter((item): item is ViewPreset => item !== null).slice(0, MAX_PRESETS)
      : []
    result[area] = {
      current: normalizeViewState(value.current, area),
      activeId: presets.some((preset) => preset.id === value.activeId) ? value.activeId! : null,
      presets,
    }
  }
  return result
}

export function defaultAreaConfig(area: PresetArea): AreaViewConfig {
  return { current: normalizeViewState(undefined, area), activeId: null, presets: [] }
}

/** Busca simples e sem caixa sensível, usada pelos filtros de cada área. */
export function matchesQuery(query: string, values: Array<string | number | null | undefined>): boolean {
  const term = query.trim().toLocaleLowerCase('pt-BR')
  if (!term) return true
  return values.some((value) => String(value ?? '').toLocaleLowerCase('pt-BR').includes(term))
}

/** Ordenação genérica: o módulo informa como extrair cada chave de ordenação. */
export function sortBy<T>(items: T[], sort: string, getters: Record<string, (item: T) => string | number>): T[] {
  const getter = getters[sort] ?? getters.recent ?? getters.date ?? getters.name
  if (!getter) return items
  return [...items].sort((a, b) => {
    const left = getter(a)
    const right = getter(b)
    if (typeof left === 'number' && typeof right === 'number') return right - left
    return String(left).localeCompare(String(right), 'pt-BR')
  })
}

let cache: ViewPresetsData | null = null
let loading: Promise<ViewPresetsData> | null = null

function readCache(): ViewPresetsData {
  return cache ?? {}
}

async function load(): Promise<ViewPresetsData> {
  if (cache) return cache
  if (!loading) {
    loading = db.settings.get(STORAGE_KEY)
      .then((record) => {
        cache = normalizeViewPresets(record?.value)
        loading = null
        return cache
      })
      .catch(() => {
        cache = {}
        loading = null
        return cache
      })
  }
  return loading
}

/** Cópia somente leitura usada pelo contexto da Personal AI. */
export async function getViewPresetsSnapshot(): Promise<ViewPresetsData> {
  return { ...(await load()) }
}

async function commit(next: ViewPresetsData): Promise<void> {
  cache = next
  try {
    await db.settings.put({ key: STORAGE_KEY, value: next })
  } finally {
    if (typeof window !== 'undefined') window.dispatchEvent(new Event(CHANGE_EVENT))
  }
}

export async function updateAreaView(area: PresetArea, patch: Partial<ViewState>): Promise<void> {
  const data = { ...readCache(), ...(await load()) }
  const config = data[area] ?? defaultAreaConfig(area)
  data[area] = { ...config, current: normalizeViewState({ ...config.current, ...patch }, area) }
  await commit(data)
}

export async function applyAreaPreset(area: PresetArea, presetId: string | null): Promise<boolean> {
  const data = { ...readCache(), ...(await load()) }
  const config = data[area] ?? defaultAreaConfig(area)
  const preset = presetId ? config.presets.find((item) => item.id === presetId) : null
  if (presetId && !preset) return false
  data[area] = {
    ...config,
    activeId: preset?.id ?? null,
    current: preset ? { ...preset.view } : config.current,
  }
  await commit(data)
  return true
}

export async function createAreaPreset(area: PresetArea, name: string, view?: Partial<ViewState>): Promise<string | null> {
  const cleanName = text(name, 60)
  if (!cleanName) return null
  const data = { ...readCache(), ...(await load()) }
  const config = data[area] ?? defaultAreaConfig(area)
  if (config.presets.length >= MAX_PRESETS) return null
  const now = Date.now()
  const preset: ViewPreset = {
    id: createId(),
    name: cleanName,
    area,
    view: normalizeViewState({ ...config.current, ...view }, area),
    createdAt: now,
    updatedAt: now,
  }
  data[area] = { ...config, presets: [preset, ...config.presets], activeId: preset.id }
  await commit(data)
  return preset.id
}

export async function deleteAreaPreset(area: PresetArea, presetId: string): Promise<void> {
  const data = { ...readCache(), ...(await load()) }
  const config = data[area] ?? defaultAreaConfig(area)
  data[area] = {
    ...config,
    presets: config.presets.filter((preset) => preset.id !== presetId),
    activeId: config.activeId === presetId ? null : config.activeId,
  }
  await commit(data)
}

export async function findAreaPresetByName(area: PresetArea, name: string): Promise<ViewPreset | null> {
  const data = await load()
  const query = text(name, 60).toLocaleLowerCase('pt-BR')
  return (data[area]?.presets ?? []).find((preset) => preset.name.toLocaleLowerCase('pt-BR') === query) ?? null
}

export function useViewPresets(area: PresetArea) {
  const [data, setData] = useState<ViewPresetsData>(readCache)

  useEffect(() => {
    let alive = true
    void load().then((loaded) => { if (alive) setData(loaded) })
    const refresh = () => { if (cache) setData({ ...cache }) }
    window.addEventListener(CHANGE_EVENT, refresh)
    return () => {
      alive = false
      window.removeEventListener(CHANGE_EVENT, refresh)
    }
  }, [])

  const config = data[area] ?? defaultAreaConfig(area)
  const setView = useCallback((patch: Partial<ViewState>) => { void updateAreaView(area, patch) }, [area])
  const applyPreset = useCallback((id: string | null) => { void applyAreaPreset(area, id) }, [area])
  const savePreset = useCallback((name: string) => createAreaPreset(area, name), [area])
  const removePreset = useCallback((id: string) => { void deleteAreaPreset(area, id) }, [area])

  return { view: config.current, presets: config.presets, activeId: config.activeId, setView, applyPreset, savePreset, removePreset }
}
