import { createContext, useContext } from 'react'
import type { AgendaInput } from '../lib/schedule'
import type { RoutineInput } from '../lib/routines'
import type {
  AgendaEntry, AISuggestion, AgentMemory, AgentMessage,
  AssetMeta,
  BackupFile,
  Block,
  BlockType,
  DatabaseDef,
  FinanceData,
  Goal,
  Habit,
  ID,
  MediaItem,
  Page,
  Preferences,
  Priority,
  Project,
  RoutinesData,
  SetupAnswers,
  WorkspacePlanItem,
} from '../types/domain'

export interface WorkspaceState {
  ready: boolean
  pages: Page[]
  blocks: Block[]
  assets: AssetMeta[]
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
  setup: { completed: boolean; answers: SetupAnswers | null }
}

export interface WorkspaceActions {
  completeSetup: (answers: SetupAnswers | null, plan: WorkspacePlanItem[]) => void
  reopenSetup: () => void
  resumeWorkspace: () => void
  resetWorkspace: () => void
  updatePreferences: (patch: Partial<Preferences>) => void
  updatePermission: (key: keyof Preferences['aiPermissions'], value: boolean) => void
  createPage: (parentId?: ID | null, title?: string) => ID
  updatePage: (id: ID, patch: Partial<Page>) => void
  deletePage: (id: ID) => void
  toggleFavorite: (id: ID) => void
  movePage: (id: ID, targetId: ID, position: 'before' | 'after' | 'inside') => void
  nudgePage: (id: ID, direction: 'up' | 'down') => void
  createBlock: (pageId: ID, type: BlockType, afterId?: ID | null) => ID
  updateBlock: (id: ID, patch: Partial<Block>) => void
  updateChartWithAI: (id: ID) => void
  completeTask: (id: ID) => void
  setBlockPriority: (id: ID, priority: Priority) => void
  resolveAISuggestion: (id: ID, accept: boolean) => void
  addRoutine: (input: RoutineInput) => ID
  updateRoutine: (id: ID, patch: RoutineInput) => void
  deleteRoutine: (id: ID) => void
  toggleRoutineDone: (id: ID) => void
  addAgendaEntry: (input: AgendaInput) => ID
  updateAgendaEntry: (id: ID, patch: Partial<AgendaInput>) => void
  deleteAgendaEntry: (id: ID) => void
  createGoal: (input: { title: string; description?: string; targetDate?: string | null }) => ID
  updateGoal: (id: ID, patch: Partial<Pick<Goal, 'title' | 'description' | 'status' | 'targetDate' | 'progress'>>) => void
  deleteGoal: (id: ID) => void
  createHabit: (input: { name: string; cadence?: Habit['cadence']; targetPerWeek?: number }) => ID
  updateHabit: (id: ID, patch: Partial<Pick<Habit, 'name' | 'cadence' | 'targetPerWeek' | 'archived'>>) => void
  toggleHabitCheckin: (id: ID, dateKey: string) => void
  deleteHabit: (id: ID) => void
  createProject: (input: { name: string; description?: string; dueDate?: string | null }) => ID
  updateProject: (id: ID, patch: Partial<Pick<Project, 'name' | 'description' | 'status' | 'dueDate'>>) => void
  addProjectTask: (projectId: ID, text: string) => void
  toggleProjectTask: (projectId: ID, taskId: ID) => void
  deleteProjectTask: (projectId: ID, taskId: ID) => void
  deleteProject: (id: ID) => void
  createDatabase: (input: { name: string; description?: string }) => ID
  updateDatabase: (id: ID, patch: Partial<Pick<DatabaseDef, 'name' | 'description'>>) => void
  deleteDatabase: (id: ID) => void
  addDatabaseColumn: (dbId: ID, input: { name: string; type: DatabaseDef['columns'][number]['type']; options?: string[] }) => void
  removeDatabaseColumn: (dbId: ID, columnId: ID) => void
  addDatabaseRow: (dbId: ID) => void
  updateDatabaseCell: (dbId: ID, rowId: ID, columnId: ID, value: string | number | boolean | null) => void
  deleteDatabaseRow: (dbId: ID, rowId: ID) => void
  addFinanceTransaction: (input: { kind: FinanceData['transactions'][number]['kind']; amountCents: number; category: string; note?: string; date: string }) => ID
  deleteFinanceTransaction: (id: ID) => void
  createMediaItem: (input: { title: string; kind: MediaItem['kind']; url?: string; status?: MediaItem['status']; notes?: string }) => ID
  updateMediaItem: (id: ID, patch: Partial<Pick<MediaItem, 'title' | 'kind' | 'url' | 'status' | 'notes'>>) => void
  deleteMediaItem: (id: ID) => void
  setAgentChat: (messages: AgentMessage[]) => void
  setAgentMemory: (memory: AgentMemory) => void
  deleteBlock: (id: ID) => void
  nudgeBlock: (id: ID, direction: 'up' | 'down') => void
  moveBlock: (id: ID, targetId: ID, position: 'before' | 'after') => void
  addAsset: (file: File, kind: 'image' | 'file') => Promise<AssetMeta>
  removeAsset: (id: ID) => void
  exportBackup: () => Promise<BackupFile>
  importBackup: (file: File) => Promise<void>
  notify: (message: string) => void
  undo: () => void
  redo: () => void
}

export interface WorkspaceContextValue {
  state: WorkspaceState
  actions: WorkspaceActions
  notice: string | null
  canUndo: boolean
  canRedo: boolean
}

export const WorkspaceContext = createContext<WorkspaceContextValue | null>(null)

export function useWorkspace(): WorkspaceContextValue {
  const value = useContext(WorkspaceContext)
  if (!value) throw new Error('useWorkspace precisa ser usado dentro de WorkspaceProvider.')
  return value
}
