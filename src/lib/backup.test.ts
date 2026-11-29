import { describe, expect, it } from 'vitest'
import { validateBackup } from './backup'

const validBackup = {
  format: 'personal-os-backup',
  version: 1,
  exportedAt: '2026-01-01T00:00:00.000Z',
  data: {
    pages: [{ id: 'page_1', title: 'Teste', parentId: null, order: 0 }],
    blocks: [{ id: 'block_1', pageId: 'page_1', type: 'paragraph', order: 0, text: 'Olá' }],
    assets: [{ id: 'asset_1', data: 'data:image/png;base64,AAAA', name: 'a.png', type: 'image/png', size: 4, createdAt: 0 }],
    preferences: { theme: 'dark' },
    setup: { completed: true, answers: null },
  },
}

describe('validateBackup', () => {
  it('accepts a valid backup', () => {
    expect(validateBackup(validBackup).data.pages).toHaveLength(1)
  })

  it('rejects files from other apps', () => {
    expect(() => validateBackup({ ...validBackup, format: 'other' })).toThrow(/não é um backup/)
  })

  it('rejects unsupported versions', () => {
    expect(() => validateBackup({ ...validBackup, version: 2 })).toThrow(/Versão/)
  })

  it('rejects unknown block types', () => {
    const data = structuredClone(validBackup)
    data.data.blocks[0].type = 'unknown-block'
    expect(() => validateBackup(data)).toThrow(/Tipo de bloco/)
  })

  it('accepts chart and calendar blocks with their data', () => {
    const data = structuredClone(validBackup) as unknown as { data: { blocks: Array<Record<string, unknown>> } }
    data.data.blocks = [
      { id: 'block_chart', pageId: 'page_1', type: 'chart', order: 0, text: 'Gráfico', caption: 'manual', rows: [['Item', 'Valor'], ['A', '2']] },
      { id: 'block_calendar', pageId: 'page_1', type: 'calendar', order: 1, text: 'Calendário', rows: [['2026-12-05', 'Revisão']] },
    ]
    const result = validateBackup(data)
    expect(result.data.blocks.map((block) => block.type)).toEqual(['chart', 'calendar'])
    expect(result.data.blocks[0].rows).toHaveLength(2)
    expect(result.data.blocks[1].rows?.[0]?.[1]).toBe('Revisão')
  })

  it('rejects malformed media data', () => {
    const data = structuredClone(validBackup)
    data.data.assets[0].data = 'https://example.com/image.png'
    expect(() => validateBackup(data)).toThrow(/corrompido/)
  })

  it('normalizes backups with missing optional fields', () => {
    const sparse = {
      format: 'personal-os-backup',
      version: 1,
      exportedAt: '2026-01-01T00:00:00.000Z',
      data: {
        pages: [{ id: 'page_2', title: 'Sem título', order: 0 }],
        blocks: [{ id: 'block_2', pageId: 'page_2', type: 'paragraph', order: 0, text: 'Olá' }],
        assets: [{ id: 'asset_2', data: 'data:image/png;base64,AAAA' }],
        preferences: {},
        setup: {},
      },
    }
    const result = validateBackup(sparse)
    expect(result.data.pages[0]).toMatchObject({
      parentId: null, icon: '📄', description: '', favorite: false,
      banner: null, properties: [], templateKey: null,
    })
    expect(result.data.pages[0].createdAt).toEqual(expect.any(Number))
    expect(result.data.blocks[0]).toMatchObject({
      checked: false, url: '', assetId: null, caption: '', language: 'typescript', rows: [], tone: 'info',
    })
    expect(result.data.assets[0]).toMatchObject({
      name: 'arquivo', type: 'application/octet-stream', size: 0,
    })
    expect(result.data.preferences).toEqual({
      theme: 'obsidian',
      font: 'system',
      accent: 'blue',
      accentByArea: {},
      sidebarCollapsed: false,
      aiPermissions: { readData: true, suggestions: true, writeData: true, destructive: true },
      dashboard: {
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
        hero: { enabled: true, title: '', subtitle: '', imageId: null, imageKind: null, overlay: 'dark', overlayIntensity: 45 },
        quickNote: '',
        savedLayouts: [],
      },
    })
    expect(result.data.setup).toEqual({ completed: true, answers: null })
  })

  it('preserves dashboard grid spans and clamps unsupported values', () => {
    const data = structuredClone(validBackup) as unknown as {
      data: { preferences: Record<string, unknown> }
    }
    data.data.preferences.dashboard = {
      widgets: [
        { id: 'tasks', visible: true, size: 'md', colSpan: 8, rowSpan: 4 },
        { id: 'overview', visible: true, size: 'wide', colSpan: 99, rowSpan: 0 },
        { id: 'agenda', visible: true, size: 'md' },
      ],
    }
    const widgets = validateBackup(data).data.preferences.dashboard.widgets
    expect(widgets.find((widget) => widget.id === 'tasks')).toMatchObject({ colSpan: 8, rowSpan: 4 })
    expect(widgets.find((widget) => widget.id === 'overview')).toMatchObject({ colSpan: 12, rowSpan: 1 })
    expect(widgets.find((widget) => widget.id === 'agenda')).not.toHaveProperty('colSpan')
  })

  it('drops legacy AI keys and credentials from a restored backup', () => {
    const data = structuredClone(validBackup) as unknown as {
      data: { preferences: Record<string, unknown> }
    }
    data.data.preferences = {
      ...data.data.preferences,
      aiEndpoint: 'https://api.openai.com/v1',
      aiModel: 'gpt-4o-mini',
      aiExternalEnabled: true,
      aiKeyConfigured: true,
      apiKey: 'sk-secret',
    }

    const result = validateBackup(data)
    expect(result.data.preferences).toEqual({
      theme: 'dark',
      font: 'system',
      accent: 'blue',
      accentByArea: {},
      sidebarCollapsed: false,
      aiPermissions: { readData: true, suggestions: true, writeData: true, destructive: true },
      dashboard: {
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
        hero: { enabled: true, title: '', subtitle: '', imageId: null, imageKind: null, overlay: 'dark', overlayIntensity: 45 },
        quickNote: '',
        savedLayouts: [],
      },
    })
    expect(JSON.stringify(result)).not.toContain('sk-secret')
    expect(JSON.stringify(result)).not.toContain('aiKeyConfigured')
  })

  it('normalizes priority levels for checklists', () => {
    const data = structuredClone(validBackup) as unknown as {
      data: { blocks: Array<Record<string, unknown>> }
    }
    data.data.blocks = [
      { id: 'block_high', pageId: 'page_1', type: 'todo', order: 0, text: 'Alta', priority: 3 },
      { id: 'block_invalid', pageId: 'page_1', type: 'todo', order: 1, text: 'Padrão', priority: 9 },
      { id: 'block_text', pageId: 'page_1', type: 'paragraph', order: 2, text: 'Texto', priority: 3 },
    ]
    expect(validateBackup(data).data.blocks.map((block) => block.priority)).toEqual([3, 1, undefined])
  })

  it('preserves example status and infers untouched preset blocks', () => {
    const data = structuredClone(validBackup) as unknown as {
      data: { blocks: Array<Record<string, unknown>> }
    }
    data.data.blocks = [
      {
        id: 'block_preset', pageId: 'page_1', type: 'paragraph', order: 0,
        text: 'Um espaço neutro para pensar, registrar e voltar depois.',
        createdAt: 10, updatedAt: 10,
      },
      {
        id: 'block_edited', pageId: 'page_1', type: 'todo', order: 1,
        text: 'Minha tarefa', createdAt: 10, updatedAt: 20,
      },
      {
        id: 'block_marked', pageId: 'page_1', type: 'paragraph', order: 2,
        text: ' outro texto ', createdAt: 10, updatedAt: 20, example: true,
      },
    ]
    expect(validateBackup(data).data.blocks.map((block) => block.example)).toEqual([true, false, true])
  })

  it('restores routines and keeps older backups valid', () => {
    const legacy = structuredClone(validBackup)
    expect(validateBackup(legacy).data.routines).toEqual({ tasks: [], history: {} })

    const data = structuredClone(validBackup) as unknown as { data: { routines: Record<string, unknown> } }
    data.data.routines = {
      tasks: [{
        id: 'routine_1', text: ' Caminhar ', priority: 3, recurrence: 'weekly',
        weekdays: [1, 9], intervalDays: 0, startDate: '2026-11-28', createdAt: 1, updatedAt: 2,
      }],
      history: { '2026-11-28': ['routine_1', 'routine_1'], invalid: ['routine_1'] },
    }
    expect(validateBackup(data).data.routines).toEqual({
      tasks: [{
        id: 'routine_1', text: 'Caminhar', priority: 3, recurrence: 'weekly',
        weekdays: [1], intervalDays: 0, startDate: '2026-11-28', createdAt: 1, updatedAt: 2,
      }],
      history: { '2026-11-28': ['routine_1'] },
    })
  })

  it('migrates legacy detail labels to numeric levels', () => {
    const data = structuredClone(validBackup)
    Object.assign(data.data.setup, { answers: { detail: 'detalhada' } })
    expect(validateBackup(data).data.setup.answers?.detail).toBe(4)
    Object.assign(data.data.setup, { answers: { detail: 'simples' } })
    expect(validateBackup(data).data.setup.answers?.detail).toBe(2)
    Object.assign(data.data.setup, { answers: { detail: 9 } })
    expect(validateBackup(data).data.setup.answers?.detail).toBe(3)
  })

  it('normalizes unsupported optional values', () => {
    const data = structuredClone(validBackup)
    Object.assign(data.data.pages[0], {
      icon: 42,
      banner: {
        kind: 'image', color: 'javascript:alert(1)', positionX: 999,
        zoom: 99, overlay: 'neon', ratio: 'huge',
      },
      properties: [{ id: 'prop_1', key: 'Data' }],
    })
    Object.assign(data.data.preferences, { theme: 'neon', aiPermissions: { readData: 'yes' } })
    const result = validateBackup(data)
    expect(result.data.pages[0].icon).toBe('📄')
    expect(result.data.pages[0].banner).toMatchObject({
      color: '#6d7fa8', positionX: 100, zoom: 2, overlay: 'dark', ratio: 'wide',
    })
    expect(result.data.pages[0].properties).toEqual([{ id: 'prop_1', key: 'Data', value: '' }])
    expect(result.data.preferences.theme).toBe('obsidian')
    expect(result.data.preferences.aiPermissions.readData).toBe(true)
  })
})
