import { createContext, useContext } from 'react'
import type { AgendaInput } from '../lib/schedule'
import type { RoutineInput } from '../lib/routines'
import type {
  AgendaEntry, AISuggestion, AgentMemory, AgentMessage,
  AssetMeta,
  BackupFile,
  Block,
  BlockType,
  ID,
  Page,
  Preferences,
  Priority,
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
