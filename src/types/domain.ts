export type ID = string

export type DetailLevel = 1 | 2 | 3 | 4 | 5

export type ThemeName = 'dark' | 'light' | 'midnight' | 'pearl' | 'lavender' | 'sage' | 'obsidian'
export type FontName = 'system' | 'inter' | 'manrope' | 'dm-sans' | 'serif'
export type AccentColor = 'blue' | 'silver' | 'violet' | 'emerald' | 'amber' | 'rose' | 'cyan'

export type DashboardWidgetId =
  | 'overview'
  | 'music'
  | 'tasks'
  | 'routines'
  | 'agenda'
  | 'goals'
  | 'progress'
  | 'activity-chart'
  | 'spaces-chart'
  | 'calendar'
  | 'upcoming-dates'
  | 'recent'
  | 'quick-access'
  | 'ai'
  | 'focus'
  | 'week-summary'
  | 'quick-note'

export type DashboardWidgetSize = 'sm' | 'md' | 'wide'

export interface DashboardWidgetConfig {
  id: DashboardWidgetId
  visible: boolean
  size: DashboardWidgetSize
}

export interface DashboardHeroConfig {
  enabled: boolean
  title: string
  subtitle: string
  imageId: string | null
  imageKind: 'gallery' | 'asset' | null
  overlay: BannerOverlay
  overlayIntensity: number
}

export interface DashboardSavedLayout {
  id: ID
  name: string
  widgets: DashboardWidgetConfig[]
  hero: DashboardHeroConfig
  quickNote: string
  createdAt: number
  updatedAt: number
}

export interface DashboardLayout {
  widgets: DashboardWidgetConfig[]
  hero: DashboardHeroConfig
  quickNote: string
  savedLayouts: DashboardSavedLayout[]
}

/** 1 = padrão, 3 = mais alta. */
export type Priority = 1 | 2 | 3

export type ChartKind = 'tasks' | 'spaces' | 'activity' | 'routines' | 'manual'

export type BlockType =
  | 'paragraph'
  | 'heading'
  | 'subheading'
  | 'bulleted'
  | 'numbered'
  | 'todo'
  | 'divider'
  | 'callout'
  | 'image'
  | 'file'
  | 'link'
  | 'table'
  | 'quote'
  | 'code'
  | 'chart'
  | 'calendar'

export type CalloutTone = 'info' | 'idea' | 'warning' | 'success'

/**
 * Blocks are deliberately stored in one flat, typed record. Each block type uses
 * the fields it needs; `text` is always present to keep rendering and search simple.
 */
export interface Block {
  id: ID
  pageId: ID
  type: BlockType
  order: number
  text: string
  checked?: boolean
  /** True while the block is still an untouched preset; excluded from stats. */
  example?: boolean
  priority?: Priority
  url?: string
  assetId?: ID | null
  caption?: string
  language?: string
  rows?: string[][]
  tone?: CalloutTone
  createdAt: number
  updatedAt: number
}

export interface AISuggestion {
  id: ID
  kind: 'delete-completed-source'
  blockId: ID
  sourcePageId: ID
  destinationPageId: ID
  text: string
  createdAt: number
}

export type RecurrenceKind = 'daily' | 'weekly' | 'interval'

/** Uma rotina não é um bloco: ela se repete e guarda conclusões por data. */
export interface RecurringTask {
  id: ID
  text: string
  priority: Priority
  recurrence: RecurrenceKind
  /** 0 = domingo, 6 = sábado. Usado apenas em `weekly`. */
  weekdays: number[]
  /** Usado apenas em `interval`. */
  intervalDays: number
  /** Data-âncora (AAAA-MM-DD) do ciclo. */
  startDate: string
  createdAt: number
  updatedAt: number
}

export interface RoutinesData {
  tasks: RecurringTask[]
  /** Cada data guarda os ids das rotinas concluídas naquele dia. */
  history: Record<string, string[]>
}

/** Compromisso com data, horário de início e duração. Nada é sincronizado. */
export interface AgendaEntry {
  id: ID
  title: string
  /** AAAA-MM-DD */
  date: string
  /** HH:mm */
  start: string
  /** HH:mm */
  end: string
  pageId: ID | null
  notes: string
  createdAt: number
  updatedAt: number
}

export interface AgentFact {
  id: ID
  text: string
  createdAt: number
}

/** Regra local do tipo “isso sempre fica em Tal página”. */
export interface AgentRoute {
  id: ID
  keywords: string[]
  pageId: ID
  createdAt: number
}

export type AgentTone = 'friendly' | 'direct' | 'detailed'

export interface AgentMemory {
  facts: AgentFact[]
  routes: AgentRoute[]
  /** Janela padrão usada para calcular horários livres. */
  window: { start: string; end: string }
  /** Estilo de conversa escolhido pelo usuário. */
  tone: AgentTone
  /** Já passou pela apresentação inicial no chat. */
  introSeen: boolean
}

export type AgentProposalKind =
  | 'create-page'
  | 'create-task'
  | 'create-routine'
  | 'set-priority'
  | 'complete-task'
  | 'update-chart'
  | 'create-block'
  | 'update-property'
  | 'create-agenda-entry'
  | 'delete-agenda-entry'
  | 'remember-fact'
  | 'add-route'
  | 'forget-fact'
  | 'forget-route'
  | 'set-work-window'
  | 'set-tone'
  | 'create-goal'
  | 'create-habit'
  | 'create-project'
  | 'add-finance-transaction'
  | 'create-media-item'
  | 'update-goal'
  | 'checkin-habit'
  | 'update-project-status'
  | 'toggle-project-task'
  | 'update-media-status'
  | 'add-database-row'
  | 'add-project-task'
  | 'spotify-control'
  | 'spotify-play'
  | 'apply-area-preset'
  | 'create-area-preset'
  | 'apply-dashboard-preset'

export interface AgentProposal {
  id: ID
  kind: AgentProposalKind
  description: string
  requiresApproval: boolean
  payload: Record<string, unknown>
  status?: 'pending' | 'applied' | 'dismissed'
}

export interface AgentMessage {
  id: ID
  role: 'user' | 'agent'
  text: string
  proposals?: AgentProposal[]
  createdAt: number
}

export interface PageProperty {
  id: ID
  key: string
  value: string
}

export type BannerRatio = 'wide' | 'standard' | 'cinematic'
export type BannerOverlay = 'none' | 'dark' | 'light'

export interface BannerConfig {
  kind: 'color' | 'image'
  color: string
  galleryId: string | null
  assetId: ID | null
  positionX: number
  positionY: number
  zoom: number
  overlay: BannerOverlay
  overlayIntensity: number
  contrast: number
  ratio: BannerRatio
}

export interface Page {
  id: ID
  parentId: ID | null
  title: string
  icon: string
  description: string
  order: number
  favorite: boolean
  banner: BannerConfig | null
  properties: PageProperty[]
  templateKey: string | null
  createdAt: number
  updatedAt: number
}

export interface AssetMeta {
  id: ID
  name: string
  type: string
  size: number
  createdAt: number
}

export type AreaId = 'dashboard' | 'pages' | 'routines' | 'agenda' | 'goals' | 'habits' | 'projects' | 'databases' | 'finance' | 'media' | 'settings' | 'ai'

export interface Preferences {
  theme: ThemeName
  font: FontName
  accent: AccentColor
  accentByArea: Partial<Record<AreaId, AccentColor>>
  sidebarCollapsed: boolean
  aiPermissions: {
    readData: boolean
    suggestions: boolean
    writeData: boolean
    destructive: boolean
  }
  dashboard: DashboardLayout
}

export interface SetupAnswers {
  organize: string[]
  goals: string[]
  routines: string[]
  style: string[]
  tracking: string[]
  metrics: string[]
  detail: DetailLevel | null
  notes: Record<string, string>
}

export interface SetupState {
  completed: boolean
  answers: SetupAnswers | null
}

export interface PlanChild {
  id: ID
  title: string
  icon: string
  selected: boolean
}

export interface WorkspacePlanItem {
  id: ID
  templateKey: string
  title: string
  icon: string
  selected: boolean
  children: PlanChild[]
}

export type GoalStatus = 'active' | 'done' | 'paused'

export interface Goal {
  id: ID
  title: string
  description: string
  status: GoalStatus
  targetDate: string | null
  progress: number
  createdAt: number
  updatedAt: number
}

export type HabitCadence = 'daily' | 'weekly'

export interface Habit {
  id: ID
  name: string
  cadence: HabitCadence
  targetPerWeek: number
  checkins: Record<string, boolean>
  archived: boolean
  createdAt: number
  updatedAt: number
}

export type ProjectStatus = 'active' | 'paused' | 'done'

export interface ProjectTask {
  id: ID
  text: string
  done: boolean
}

export interface Project {
  id: ID
  name: string
  description: string
  status: ProjectStatus
  dueDate: string | null
  tasks: ProjectTask[]
  createdAt: number
  updatedAt: number
}

export type DatabaseColumnType = 'text' | 'number' | 'select' | 'date' | 'checkbox'

export interface DatabaseColumn {
  id: ID
  name: string
  type: DatabaseColumnType
  options?: string[]
}

export interface DatabaseRow {
  id: ID
  cells: Record<string, string | number | boolean | null>
}

export interface DatabaseDef {
  id: ID
  name: string
  description: string
  columns: DatabaseColumn[]
  rows: DatabaseRow[]
  createdAt: number
  updatedAt: number
}

export type FinanceKind = 'income' | 'expense'

export interface FinanceTransaction {
  id: ID
  kind: FinanceKind
  amountCents: number
  category: string
  note: string
  date: string
  createdAt: number
}

export interface FinanceData {
  transactions: FinanceTransaction[]
}

export type MediaKind = 'music' | 'video' | 'podcast' | 'book' | 'article' | 'other'
export type MediaStatus = 'planned' | 'doing' | 'done'

export interface MediaItem {
  id: ID
  title: string
  kind: MediaKind
  url: string
  status: MediaStatus
  notes: string
  createdAt: number
  updatedAt: number
}

export interface BackupFile {
  format: 'personal-os-backup'
  version: 1
  exportedAt: string
  data: {
    pages: Page[]
    blocks: Block[]
    assets: Array<AssetMeta & { data: string }>
    preferences: Preferences
    setup: SetupState
    /** Opcional para manter backups antigos válidos. */
    routines?: RoutinesData
    agenda?: AgendaEntry[]
    agentMemory?: AgentMemory
    agentChat?: AgentMessage[]
    goals?: Goal[]
    habits?: Habit[]
    projects?: Project[]
    databases?: DatabaseDef[]
    finance?: FinanceData
    media?: MediaItem[]
  }
}
