import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type {
  AgentMemory, AgentMessage,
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
import type { AgendaInput } from '../lib/schedule'
import { fromMinutes, makeAgendaEntry, normalizeTime, sortAgenda, toMinutes } from '../lib/schedule'
import { initialAgentChat } from '../lib/memory'
import type { RoutineInput } from '../lib/routines'
import { prepareImage, validateAssetFile } from '../lib/assets'
import { blobToBase64, base64ToBlob, readBackupFile } from '../lib/backup'
import { makeBlock, makePage } from '../lib/factory'
import { createId } from '../lib/id'
import { DEFAULT_DETAIL } from '../lib/setup'
import { nextBlockOrder, nextSiblingOrder, materializePlan } from '../lib/templates'
import { descendantIds, movePage, nudgeOrder, nudgePage } from '../lib/tree'
import { sortTodoSlots } from '../lib/priority'
import { planTaskCompletion } from '../lib/tasks'
import { makeRecurringTask, reviseRecurringTask, todayKey, trimHistory } from '../lib/routines'
import { localChartProposal } from '../services/aiClient'
import {
  DEFAULT_AGENDA,
  DEFAULT_AGENT_MEMORY,
  DEFAULT_DATABASES,
  DEFAULT_FINANCE,
  DEFAULT_GOALS,
  DEFAULT_HABITS,
  DEFAULT_MEDIA,
  DEFAULT_PREFERENCES,
  DEFAULT_PROJECTS,
  DEFAULT_ROUTINES,
  DEFAULT_SETUP,
  deleteAsset,
  deleteBlocks,
  deletePages,
  loadAll,
  putAsset,
  putSetting,
  replaceAll,
  replaceWorkspace,
  saveBlock,
  saveBlocks,
  savePage,
  savePages,
  type PersistedData,
} from '../data/repository'
import { WorkspaceContext, type WorkspaceActions, type WorkspaceState } from './context'

const initialState: WorkspaceState = {
  ready: false,
  pages: [],
  blocks: [],
  assets: [],
  aiSuggestions: [],
  routines: DEFAULT_ROUTINES,
  agenda: DEFAULT_AGENDA,
  agentMemory: DEFAULT_AGENT_MEMORY,
  agentChat: initialAgentChat(),
  goals: [],
  habits: [],
  projects: [],
  databases: [],
  finance: DEFAULT_FINANCE,
  media: [],
  preferences: DEFAULT_PREFERENCES,
  setup: DEFAULT_SETUP,
}

const withTimestamp = <T extends { updatedAt: number }>(item: T): T => ({ ...item, updatedAt: Date.now() })

const MAX_HISTORY = 3

export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<WorkspaceState>(initialState)
  const [notice, setNotice] = useState<string | null>(null)
  const [historyState, setHistoryState] = useState({ canUndo: false, canRedo: false })
  const stateRef = useRef(state)
  const pastRef = useRef<WorkspaceState[]>([])
  const futureRef = useRef<WorkspaceState[]>([])

  const syncHistoryState = useCallback(() => {
    setHistoryState({ canUndo: pastRef.current.length > 0, canRedo: futureRef.current.length > 0 })
  }, [])

  const snapshot = useCallback(() => {
    pastRef.current = [...pastRef.current.slice(-(MAX_HISTORY - 1)), structuredClone(stateRef.current)]
    futureRef.current = []
    syncHistoryState()
  }, [syncHistoryState])

  const apply = useCallback((updater: (current: WorkspaceState) => WorkspaceState, options?: { history?: boolean }) => {
    if (options?.history !== false && stateRef.current.ready) snapshot()
    const next = updater(stateRef.current)
    stateRef.current = next
    setState(next)
    return next
  }, [snapshot])

  const notify = useCallback((message: string) => {
    setNotice(message)
    window.setTimeout(() => setNotice((current) => (current === message ? null : current)), 5000)
  }, [])

  const persist = useCallback((promise: Promise<unknown>) => {
    promise.catch(() => notify('Não foi possível salvar no armazenamento local.'))
  }, [notify])

  useEffect(() => {
    let active = true
    loadAll()
      .then((data) => {
        if (!active) return
        apply(() => ({
          ready: true,
          pages: data.pages.sort((a, b) => a.order - b.order),
          blocks: data.blocks.sort((a, b) => a.order - b.order),
          assets: data.assets.map(({ blob: _blob, ...meta }) => meta),
          aiSuggestions: data.aiSuggestions,
          routines: data.routines,
          agenda: data.agenda,
          agentMemory: data.agentMemory,
          agentChat: data.agentChat,
          goals: data.goals,
          habits: data.habits,
          projects: data.projects,
          databases: data.databases,
          finance: data.finance,
          media: data.media,
          preferences: data.preferences,
          setup: data.setup,
        }))
      })
      .catch(() => {
        if (!active) return
        apply((current) => ({ ...current, ready: true }))
        notify('Não foi possível carregar seus dados locais.')
      })
    return () => {
      active = false
    }
  }, [apply, notify])

  useEffect(() => {
    const root = document.documentElement
    root.dataset.theme = state.preferences.theme
    root.dataset.font = state.preferences.font ?? 'system'
    root.dataset.accent = state.preferences.accent ?? 'blue'
    const frame = window.requestAnimationFrame(() => {
      const color = getComputedStyle(root).getPropertyValue('--bg').trim()
      document.querySelector('meta[name="theme-color"]')?.setAttribute('content', color)
    })
    return () => window.cancelAnimationFrame(frame)
  }, [state.preferences.theme, state.preferences.font, state.preferences.accent])

  const completeSetup = useCallback((answers: SetupAnswers | null, plan: WorkspacePlanItem[]) => {
    const { pages, blocks } = materializePlan(plan, answers?.detail ?? DEFAULT_DETAIL)
    apply((current) => ({
      ...current,
      pages,
      blocks,
      setup: { completed: true, answers },
      aiSuggestions: [],
    }))
    persist(
      (async () => {
        await replaceWorkspace(pages, blocks)
        await putSetting('setup', { completed: true, answers })
        await putSetting('ai-suggestions', [])
      })(),
    )
  }, [apply, persist])

  const setSetupCompleted = useCallback((completed: boolean) => {
    const next = apply((current) => ({ ...current, setup: { ...current.setup, completed } })).setup
    persist(putSetting('setup', next))
  }, [apply, persist])

  const reopenSetup = useCallback(() => setSetupCompleted(false), [setSetupCompleted])
  const resumeWorkspace = useCallback(() => setSetupCompleted(true), [setSetupCompleted])

  const resetWorkspace = useCallback(() => {
    apply(() => ({ ...initialState, ready: true }))
    persist(replaceAll({
      pages: [], blocks: [], assets: [], aiSuggestions: [],
      routines: DEFAULT_ROUTINES,
      agenda: DEFAULT_AGENDA,
      agentMemory: DEFAULT_AGENT_MEMORY,
      agentChat: initialAgentChat(),
      goals: DEFAULT_GOALS,
      habits: DEFAULT_HABITS,
      projects: DEFAULT_PROJECTS,
      databases: DEFAULT_DATABASES,
      finance: DEFAULT_FINANCE,
      media: DEFAULT_MEDIA,
      preferences: DEFAULT_PREFERENCES,
      setup: DEFAULT_SETUP,
    }))
  }, [apply, persist])

  const updatePreferences = useCallback((patch: Partial<Preferences>) => {
    const next = apply((current) => ({
      ...current,
      preferences: { ...current.preferences, ...patch },
    })).preferences
    persist(putSetting('preferences', next))
  }, [apply, persist])

  const updatePermission = useCallback((key: keyof Preferences['aiPermissions'], value: boolean) => {
    const next = apply((current) => ({
      ...current,
      preferences: {
        ...current.preferences,
        aiPermissions: { ...current.preferences.aiPermissions, [key]: value },
      },
    })).preferences
    persist(putSetting('preferences', next))
  }, [apply, persist])

  const createPage = useCallback((parentId: ID | null = null, title = 'Sem título') => {
    const page = makePage({ parentId, title, order: nextSiblingOrder(stateRef.current.pages, parentId) })
    apply((current) => ({ ...current, pages: [...current.pages, page] }))
    persist(savePage(page))
    return page.id
  }, [apply, persist])

  const updatePage = useCallback((id: ID, patch: Partial<Page>) => {
    apply((current) => ({
      ...current,
      pages: current.pages.map((page) => (page.id === id ? withTimestamp({ ...page, ...patch, id: page.id }) : page)),
    }), { history: false })
    const updated = stateRef.current.pages.find((page) => page.id === id)
    if (updated) persist(savePage(updated))
  }, [apply, persist])

  const deletePage = useCallback((id: ID) => {
    const ids = [id, ...descendantIds(stateRef.current.pages, id)]
    const idSet = new Set(ids)
    const removedBlocks = stateRef.current.blocks.filter((block) => idSet.has(block.pageId)).map((block) => block.id)
    apply((current) => ({
      ...current,
      pages: current.pages.filter((page) => !idSet.has(page.id)),
      blocks: current.blocks.filter((block) => !idSet.has(block.pageId)),
    }))
    persist(Promise.all([deletePages(ids), deleteBlocks(removedBlocks)]))
  }, [apply, persist])

  const toggleFavorite = useCallback((id: ID) => {
    apply((current) => ({
      ...current,
      pages: current.pages.map((page) =>
        page.id === id ? { ...page, favorite: !page.favorite, updatedAt: Date.now() } : page,
      ),
    }))
    const updated = stateRef.current.pages.find((page) => page.id === id)
    if (updated) persist(savePage(updated))
  }, [apply, persist])

  const movePageAction = useCallback((id: ID, targetId: ID, position: 'before' | 'after' | 'inside') => {
    const before = stateRef.current.pages
    apply((current) => ({ ...current, pages: movePage(current.pages, id, targetId, position) }))
    const changed = stateRef.current.pages.filter((page) => {
      const previous = before.find((entry) => entry.id === page.id)
      return !previous || previous.parentId !== page.parentId || previous.order !== page.order
    })
    if (changed.length) persist(savePages(changed))
  }, [apply, persist])

  const nudgePageAction = useCallback((id: ID, direction: 'up' | 'down') => {
    const before = stateRef.current.pages
    const page = before.find((entry) => entry.id === id)
    const siblings = before.filter((entry) => entry.parentId === page?.parentId).sort((a, b) => a.order - b.order)
    const index = siblings.findIndex((entry) => entry.id === id)
    const neighbor = siblings[direction === 'up' ? index - 1 : index + 1]
    apply((current) => ({ ...current, pages: nudgePage(current.pages, id, direction) }))
    if (!neighbor) return
    const changed = stateRef.current.pages.filter((entry) => entry.id === id || entry.id === neighbor.id)
    persist(savePages(changed))
  }, [apply, persist])

  const createBlock = useCallback((pageId: ID, type: BlockType, afterId: ID | null = null) => {
    const block = makeBlock(pageId, type, { order: nextBlockOrder(stateRef.current.blocks, pageId) })
    const own = stateRef.current.blocks
      .filter((entry) => entry.pageId === pageId)
      .sort((a, b) => a.order - b.order)
    const index = afterId ? own.findIndex((entry) => entry.id === afterId) + 1 : own.length
    const insertAt = index < 0 ? own.length : index
    const reindexed = [
      ...own.slice(0, insertAt).map((entry, order) => ({ ...entry, order })),
      { ...block, order: insertAt },
      ...own.slice(insertAt).map((entry, offset) => ({ ...entry, order: insertAt + 1 + offset })),
    ]
    apply((current) => ({
      ...current,
      blocks: [...current.blocks.filter((entry) => entry.pageId !== pageId), ...reindexed],
    }))
    persist(saveBlocks(reindexed.filter((entry) => entry.id !== block.id).concat(block)))
    return block.id
  }, [apply, persist])

  const updateBlock = useCallback((id: ID, patch: Partial<Block>) => {
    apply((current) => ({
      ...current,
      blocks: current.blocks.map((block) =>
        block.id === id
          ? withTimestamp({ ...block, ...patch, example: false, id: block.id })
          : block,
      ),
    }), { history: false })
    const updated = stateRef.current.blocks.find((block) => block.id === id)
    if (updated) persist(saveBlock(updated))
  }, [apply, persist])

  const updateChartWithAI = useCallback((id: ID) => {
    const current = stateRef.current
    const block = current.blocks.find((entry) => entry.id === id && entry.type === 'chart')
    if (!block) return
    const proposal = localChartProposal(block, current.pages, current.blocks, current.setup.answers)
    if (!proposal) return
    const payload = proposal.payload as { rows?: string[][]; scopeLabel?: string }
    const emptyRows = [['Rotina', 'Concluídas'], ['', '']]
    const updated = apply((state) => ({
      ...state,
      blocks: state.blocks.map((entry) => entry.id === id
        ? withTimestamp({ ...entry, caption: 'routines', rows: payload.rows ?? emptyRows, example: false })
        : entry),
    })).blocks.find((entry) => entry.id === id)
    if (updated) persist(saveBlock(updated))
    notify(`Gráfico atualizado · ${payload.scopeLabel ?? 'apenas este espaço'}.`)
  }, [apply, persist, notify])

  const completeTask = useCallback((id: ID) => {
    const current = stateRef.current
    const block = current.blocks.find((entry) => entry.id === id && entry.type === 'todo')
    const plan = planTaskCompletion(
      current.pages, current.blocks, current.aiSuggestions, id,
    )
    if (!plan || !block) return

    const destinationId = plan.copy?.pageId
    const destinationTitle = current.pages.find((page) => page.id === destinationId)?.title
      ?? plan.newPage?.title
    apply((state) => ({
      ...state,
      pages: plan.newPage ? [...state.pages, plan.newPage] : state.pages,
      blocks: state.blocks
        .map((entry) => entry.id === id ? plan.source : entry)
        .concat(plan.copy ? [plan.copy] : []),
      aiSuggestions: plan.suggestions,
    }))
    persist(Promise.all([
      ...(plan.newPage ? [savePage(plan.newPage)] : []),
      saveBlock(plan.source),
      ...(plan.copy ? [saveBlock(plan.copy)] : []),
      putSetting('ai-suggestions', plan.suggestions),
    ]))
    if (destinationTitle) {
      notify(`“${block.text || 'Tarefa'}” copiada para ${destinationTitle}. A IA sugere remover o original.`)
    }
  }, [apply, persist, notify])

  const setBlockPriority = useCallback((id: ID, priority: Priority) => {
    const current = stateRef.current
    const block = current.blocks.find((entry) => entry.id === id && entry.type === 'todo')
    if (!block || (block.priority ?? 1) === priority) return
    const updated = withTimestamp({ ...block, priority, example: false })
    const reordered = sortTodoSlots(
      current.blocks
        .filter((entry) => entry.pageId === block.pageId)
        .map((entry) => entry.id === id ? updated : entry),
    ).map((entry, order) => ({ ...entry, order }))
    apply((state) => ({
      ...state,
      blocks: state.blocks.map((entry) =>
        reordered.find((item) => item.id === entry.id) ?? entry,
      ),
    }))
    persist(saveBlocks(reordered))
  }, [apply, persist])

  const resolveAISuggestion = useCallback((id: ID, accept: boolean) => {
    const current = stateRef.current
    const suggestion = current.aiSuggestions.find((item) => item.id === id)
    if (!suggestion) return
    const nextSuggestions = current.aiSuggestions.filter((item) => item.id !== id)

    if (accept) {
      const block = current.blocks.find((entry) => entry.id === suggestion.blockId)
      if (block) {
        const remaining = current.blocks
          .filter((entry) => entry.pageId === block.pageId && entry.id !== block.id)
          .sort((a, b) => a.order - b.order)
          .map((entry, order) => ({ ...entry, order }))
        apply((state) => ({
          ...state,
          blocks: state.blocks
            .filter((entry) => entry.id !== block.id)
            .map((entry) => entry.pageId === block.pageId
              ? remaining.find((item) => item.id === entry.id) ?? entry
              : entry),
          aiSuggestions: nextSuggestions,
        }))
        persist(Promise.all([
          deleteBlocks([block.id]),
          saveBlocks(remaining),
          putSetting('ai-suggestions', nextSuggestions),
        ]))
        notify('Original removido após sua confirmação.')
        return
      }
    }

    apply((state) => ({ ...state, aiSuggestions: nextSuggestions }))
    persist(putSetting('ai-suggestions', nextSuggestions))
    if (!accept) notify('Sugestão dispensada. O original foi mantido.')
  }, [apply, persist, notify])

  const addRoutine = useCallback((input: RoutineInput) => {
    const task = makeRecurringTask(input)
    const routines = apply((current) => ({
      ...current,
      routines: { ...current.routines, tasks: [...current.routines.tasks, task] },
    })).routines
    persist(putSetting('routines', routines))
    notify(`Rotina “${task.text || 'Sem descrição'}” criada.`)
    return task.id
  }, [apply, persist, notify])

  const updateRoutine = useCallback((id: ID, patch: RoutineInput) => {
    if (!stateRef.current.routines.tasks.some((task) => task.id === id)) return
    const routines = apply((current) => ({
      ...current,
      routines: {
        ...current.routines,
        tasks: current.routines.tasks.map((task) =>
          task.id === id ? reviseRecurringTask(task, patch) : task),
      },
    })).routines
    persist(putSetting('routines', routines))
    notify('Rotina atualizada.')
  }, [apply, persist, notify])

  const deleteRoutine = useCallback((id: ID) => {
    const routines = apply((current) => {
      const history: RoutinesData['history'] = {}
      for (const [key, ids] of Object.entries(current.routines.history)) {
        const kept = ids.filter((entry) => entry !== id)
        if (kept.length) history[key] = kept
      }
      return {
        ...current,
        routines: { tasks: current.routines.tasks.filter((task) => task.id !== id), history },
      }
    }).routines
    persist(putSetting('routines', routines))
    notify('Rotina excluída.')
  }, [apply, persist, notify])

  const toggleRoutineDone = useCallback((id: ID) => {
    if (!stateRef.current.routines.tasks.some((task) => task.id === id)) return
    const key = todayKey()
    const routines = apply((current) => {
      const done = new Set(current.routines.history[key] ?? [])
      if (done.has(id)) done.delete(id)
      else done.add(id)
      return {
        ...current,
        routines: {
          ...current.routines,
          history: trimHistory({ ...current.routines.history, [key]: [...done] }),
        },
      }
    }).routines
    persist(putSetting('routines', routines))
  }, [apply, persist])

  const addAgendaEntry = useCallback((input: AgendaInput) => {
    const entry = makeAgendaEntry(input)
    const agenda = apply((current) => ({ ...current, agenda: sortAgenda([...current.agenda, entry]) })).agenda
    persist(putSetting('agenda', agenda))
    notify(`Compromisso “${entry.title}” agendado para ${entry.date}, ${entry.start}–${entry.end}.`)
    return entry.id
  }, [apply, persist, notify])

  const updateAgendaEntry = useCallback((id: ID, patch: Partial<AgendaInput>) => {
    if (!stateRef.current.agenda.some((entry) => entry.id === id)) return
    const agenda = apply((current) => ({
      ...current,
      agenda: sortAgenda(current.agenda.map((entry) => {
        if (entry.id !== id) return entry
        const start = normalizeTime(patch.start) ?? entry.start
        const candidate = normalizeTime(patch.end) ?? entry.end
        const end = candidate > start ? candidate : fromMinutes(toMinutes(start) + 60)
        return withTimestamp({
          ...entry,
          ...patch,
          title: (patch.title ?? entry.title).trim() || entry.title,
          date: patch.date ?? entry.date,
          start,
          end,
          pageId: patch.pageId === undefined ? entry.pageId : patch.pageId,
        })
      })),
    })).agenda
    persist(putSetting('agenda', agenda))
    notify('Compromisso atualizado.')
  }, [apply, persist, notify])

  const deleteAgendaEntry = useCallback((id: ID) => {
    const agenda = apply((current) => ({ ...current, agenda: current.agenda.filter((entry) => entry.id !== id) })).agenda
    persist(putSetting('agenda', agenda))
    notify('Compromisso removido da agenda.')
  }, [apply, persist, notify])

  const createGoal = useCallback((input: { title: string; description?: string; targetDate?: string | null }) => {
    const now = Date.now()
    const goal: Goal = {
      id: createId(),
      title: input.title.trim().slice(0, 120) || 'Novo objetivo',
      description: (input.description ?? '').slice(0, 1000),
      status: 'active',
      targetDate: input.targetDate ?? null,
      progress: 0,
      createdAt: now,
      updatedAt: now,
    }
    const goals = apply((current) => ({ ...current, goals: [goal, ...current.goals] })).goals
    persist(putSetting('goals', goals))
    return goal.id
  }, [apply, persist])

  const updateGoal = useCallback((id: ID, patch: Partial<Pick<Goal, 'title' | 'description' | 'status' | 'targetDate' | 'progress'>>) => {
    const goals = apply((current) => ({
      ...current,
      goals: current.goals.map((goal) => goal.id === id ? {
        ...goal,
        ...patch,
        title: patch.title !== undefined ? patch.title.trim().slice(0, 120) || goal.title : goal.title,
        description: patch.description !== undefined ? patch.description.slice(0, 1000) : goal.description,
        progress: patch.progress !== undefined ? Math.min(100, Math.max(0, Math.round(patch.progress))) : goal.progress,
        updatedAt: Date.now(),
      } : goal),
    })).goals
    persist(putSetting('goals', goals))
  }, [apply, persist])

  const deleteGoal = useCallback((id: ID) => {
    const goals = apply((current) => ({ ...current, goals: current.goals.filter((goal) => goal.id !== id) })).goals
    persist(putSetting('goals', goals))
  }, [apply, persist])

  const createHabit = useCallback((input: { name: string; cadence?: Habit['cadence']; targetPerWeek?: number }) => {
    const now = Date.now()
    const habit: Habit = { id: createId(), name: input.name.trim().slice(0, 120) || 'Novo hábito', cadence: input.cadence ?? 'daily', targetPerWeek: Math.min(7, Math.max(1, Math.round(input.targetPerWeek ?? (input.cadence === 'weekly' ? 3 : 7)))), checkins: {}, archived: false, createdAt: now, updatedAt: now }
    const habits = apply((current) => ({ ...current, habits: [habit, ...current.habits] })).habits
    persist(putSetting('habits', habits))
    return habit.id
  }, [apply, persist])

  const updateHabit = useCallback((id: ID, patch: Partial<Pick<Habit, 'name' | 'cadence' | 'targetPerWeek' | 'archived'>>) => {
    const habits = apply((current) => ({ ...current, habits: current.habits.map((h) => h.id === id ? { ...h, ...patch, name: patch.name !== undefined ? patch.name.trim().slice(0, 120) || h.name : h.name, targetPerWeek: patch.targetPerWeek !== undefined ? Math.min(7, Math.max(1, Math.round(patch.targetPerWeek))) : h.targetPerWeek, updatedAt: Date.now() } : h) })).habits
    persist(putSetting('habits', habits))
  }, [apply, persist])

  const toggleHabitCheckin = useCallback((id: ID, dateKey: string) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return
    const habits = apply((current) => ({ ...current, habits: current.habits.map((h) => {
      if (h.id !== id) return h
      const checkins = { ...h.checkins }
      if (checkins[dateKey]) delete checkins[dateKey]; else checkins[dateKey] = true
      return { ...h, checkins, updatedAt: Date.now() }
    }) })).habits
    persist(putSetting('habits', habits))
  }, [apply, persist])

  const deleteHabit = useCallback((id: ID) => {
    const habits = apply((current) => ({ ...current, habits: current.habits.filter((h) => h.id !== id) })).habits
    persist(putSetting('habits', habits))
  }, [apply, persist])

  const createProject = useCallback((input: { name: string; description?: string; dueDate?: string | null }) => {
    const now = Date.now()
    const project: Project = { id: createId(), name: input.name.trim().slice(0, 120) || 'Novo projeto', description: (input.description ?? '').slice(0, 2000), status: 'active', dueDate: input.dueDate ?? null, tasks: [], createdAt: now, updatedAt: now }
    const projects = apply((current) => ({ ...current, projects: [project, ...current.projects] })).projects
    persist(putSetting('projects', projects))
    return project.id
  }, [apply, persist])

  const updateProject = useCallback((id: ID, patch: Partial<Pick<Project, 'name' | 'description' | 'status' | 'dueDate'>>) => {
    const projects = apply((current) => ({ ...current, projects: current.projects.map((p) => p.id === id ? { ...p, ...patch, name: patch.name !== undefined ? patch.name.trim().slice(0, 120) || p.name : p.name, description: patch.description !== undefined ? patch.description.slice(0, 2000) : p.description, updatedAt: Date.now() } : p) })).projects
    persist(putSetting('projects', projects))
  }, [apply, persist])

  const addProjectTask = useCallback((projectId: ID, text: string) => {
    const trimmed = text.trim().slice(0, 200)
    if (!trimmed) return
    const projects = apply((current) => ({ ...current, projects: current.projects.map((p) => p.id === projectId ? { ...p, tasks: [...p.tasks, { id: createId(), text: trimmed, done: false }].slice(0, 200), updatedAt: Date.now() } : p) })).projects
    persist(putSetting('projects', projects))
  }, [apply, persist])

  const toggleProjectTask = useCallback((projectId: ID, taskId: ID) => {
    const projects = apply((current) => ({ ...current, projects: current.projects.map((p) => p.id === projectId ? { ...p, tasks: p.tasks.map((t) => t.id === taskId ? { ...t, done: !t.done } : t), updatedAt: Date.now() } : p) })).projects
    persist(putSetting('projects', projects))
  }, [apply, persist])

  const deleteProjectTask = useCallback((projectId: ID, taskId: ID) => {
    const projects = apply((current) => ({ ...current, projects: current.projects.map((p) => p.id === projectId ? { ...p, tasks: p.tasks.filter((t) => t.id !== taskId), updatedAt: Date.now() } : p) })).projects
    persist(putSetting('projects', projects))
  }, [apply, persist])

  const deleteProject = useCallback((id: ID) => {
    const projects = apply((current) => ({ ...current, projects: current.projects.filter((p) => p.id !== id) })).projects
    persist(putSetting('projects', projects))
  }, [apply, persist])

  const createDatabase = useCallback((input: { name: string; description?: string }) => {
    const now = Date.now()
    const dbDef: DatabaseDef = { id: createId(), name: input.name.trim().slice(0, 120) || 'Nova base', description: (input.description ?? '').slice(0, 1000), columns: [{ id: createId(), name: 'Nome', type: 'text' }], rows: [], createdAt: now, updatedAt: now }
    const databases = apply((current) => ({ ...current, databases: [dbDef, ...current.databases] })).databases
    persist(putSetting('databases', databases))
    return dbDef.id
  }, [apply, persist])

  const updateDatabase = useCallback((id: ID, patch: Partial<Pick<DatabaseDef, 'name' | 'description'>>) => {
    const databases = apply((current) => ({ ...current, databases: current.databases.map((d) => d.id === id ? { ...d, ...patch, name: patch.name !== undefined ? patch.name.trim().slice(0, 120) || d.name : d.name, description: patch.description !== undefined ? patch.description.slice(0, 1000) : d.description, updatedAt: Date.now() } : d) })).databases
    persist(putSetting('databases', databases))
  }, [apply, persist])

  const deleteDatabase = useCallback((id: ID) => {
    const databases = apply((current) => ({ ...current, databases: current.databases.filter((d) => d.id !== id) })).databases
    persist(putSetting('databases', databases))
  }, [apply, persist])

  const addDatabaseColumn = useCallback((dbId: ID, input: { name: string; type: DatabaseDef['columns'][number]['type']; options?: string[] }) => {
    const databases = apply((current) => ({ ...current, databases: current.databases.map((d) => {
      if (d.id !== dbId || d.columns.length >= 30) return d
      const col = { id: createId(), name: input.name.trim().slice(0, 80) || 'Coluna', type: input.type, ...(input.options ? { options: input.options.slice(0, 50) } : {}) }
      return { ...d, columns: [...d.columns, col], updatedAt: Date.now() }
    }) })).databases
    persist(putSetting('databases', databases))
  }, [apply, persist])

  const removeDatabaseColumn = useCallback((dbId: ID, columnId: ID) => {
    const databases = apply((current) => ({ ...current, databases: current.databases.map((d) => {
      if (d.id !== dbId) return d
      const columns = d.columns.filter((c) => c.id !== columnId)
      const rows = d.rows.map((r) => { const cells = { ...r.cells }; delete cells[columnId]; return { ...r, cells } })
      return { ...d, columns, rows, updatedAt: Date.now() }
    }) })).databases
    persist(putSetting('databases', databases))
  }, [apply, persist])

  const addDatabaseRow = useCallback((dbId: ID) => {
    const databases = apply((current) => ({ ...current, databases: current.databases.map((d) => d.id === dbId && d.rows.length < 500 ? { ...d, rows: [...d.rows, { id: createId(), cells: {} }], updatedAt: Date.now() } : d) })).databases
    persist(putSetting('databases', databases))
  }, [apply, persist])

  const updateDatabaseCell = useCallback((dbId: ID, rowId: ID, columnId: ID, value: string | number | boolean | null) => {
    const databases = apply((current) => ({ ...current, databases: current.databases.map((d) => {
      if (d.id !== dbId) return d
      return { ...d, rows: d.rows.map((r) => r.id === rowId ? { ...r, cells: { ...r.cells, [columnId]: value } } : r), updatedAt: Date.now() }
    }) })).databases
    persist(putSetting('databases', databases))
  }, [apply, persist])

  const deleteDatabaseRow = useCallback((dbId: ID, rowId: ID) => {
    const databases = apply((current) => ({ ...current, databases: current.databases.map((d) => d.id === dbId ? { ...d, rows: d.rows.filter((r) => r.id !== rowId), updatedAt: Date.now() } : d) })).databases
    persist(putSetting('databases', databases))
  }, [apply, persist])

  const addFinanceTransaction = useCallback((input: { kind: FinanceData['transactions'][number]['kind']; amountCents: number; category: string; note?: string; date: string }) => {
    const tx: FinanceData['transactions'][number] = { id: createId(), kind: input.kind, amountCents: Math.max(0, Math.round(input.amountCents)), category: input.category.trim().slice(0, 60) || 'Outros', note: (input.note ?? '').slice(0, 200), date: input.date, createdAt: Date.now() }
    const finance = apply((current) => ({ ...current, finance: { transactions: [tx, ...current.finance.transactions].slice(0, 2000) } })).finance
    persist(putSetting('finance', finance))
    return tx.id
  }, [apply, persist])

  const deleteFinanceTransaction = useCallback((id: ID) => {
    const finance = apply((current) => ({ ...current, finance: { transactions: current.finance.transactions.filter((t) => t.id !== id) } })).finance
    persist(putSetting('finance', finance))
  }, [apply, persist])

  const createMediaItem = useCallback((input: { title: string; kind: MediaItem['kind']; url?: string; status?: MediaItem['status']; notes?: string }) => {
    const now = Date.now()
    const item: MediaItem = { id: createId(), title: input.title.trim().slice(0, 160) || 'Sem título', kind: input.kind, url: (input.url ?? '').slice(0, 1000), status: input.status ?? 'planned', notes: (input.notes ?? '').slice(0, 2000), createdAt: now, updatedAt: now }
    const media = apply((current) => ({ ...current, media: [item, ...current.media].slice(0, 500) })).media
    persist(putSetting('media', media))
    return item.id
  }, [apply, persist])

  const updateMediaItem = useCallback((id: ID, patch: Partial<Pick<MediaItem, 'title' | 'kind' | 'url' | 'status' | 'notes'>>) => {
    const media = apply((current) => ({ ...current, media: current.media.map((m) => m.id === id ? { ...m, ...patch, title: patch.title !== undefined ? patch.title.trim().slice(0, 160) || m.title : m.title, url: patch.url !== undefined ? patch.url.slice(0, 1000) : m.url, notes: patch.notes !== undefined ? patch.notes.slice(0, 2000) : m.notes, updatedAt: Date.now() } : m) })).media
    persist(putSetting('media', media))
  }, [apply, persist])

  const deleteMediaItem = useCallback((id: ID) => {
    const media = apply((current) => ({ ...current, media: current.media.filter((m) => m.id !== id) })).media
    persist(putSetting('media', media))
  }, [apply, persist])

  const setAgentChat = useCallback((messages: AgentMessage[]) => {
    const chat = messages.slice(-200)
    apply((current) => ({ ...current, agentChat: chat }), { history: false })
    persist(putSetting('agent-chat', chat))
  }, [apply, persist])

  const setAgentMemory = useCallback((memory: AgentMemory) => {
    apply((current) => ({ ...current, agentMemory: memory }), { history: false })
    persist(putSetting('agent-memory', memory))
  }, [apply, persist])

  const deleteBlock = useCallback((id: ID) => {
    const block = stateRef.current.blocks.find((entry) => entry.id === id)
    if (!block) return
    const remaining = stateRef.current.blocks
      .filter((entry) => entry.pageId === block.pageId && entry.id !== id)
      .sort((a, b) => a.order - b.order)
      .map((entry, order) => ({ ...entry, order }))
    apply((current) => ({
      ...current,
      blocks: [...current.blocks.filter((entry) => entry.id !== id).map((entry) =>
        entry.pageId === block.pageId ? remaining.find((item) => item.id === entry.id) ?? entry : entry,
      )],
    }))
    persist(Promise.all([deleteBlocks([id]), saveBlocks(remaining)]))
  }, [apply, persist])

  const nudgeBlock = useCallback((id: ID, direction: 'up' | 'down') => {
    const block = stateRef.current.blocks.find((entry) => entry.id === id)
    if (!block) return
    const own = stateRef.current.blocks.filter((entry) => entry.pageId === block.pageId)
    const persisted = nudgeOrder(own, id, direction)
      .map((entry, index) => ({
        ...entry,
        order: index,
        example: entry.id === id ? false : entry.example,
      }))
    apply((current) => ({
      ...current,
      blocks: current.blocks.map((entry) => persisted.find((item) => item.id === entry.id) ?? entry),
    }))
    persist(saveBlocks(persisted))
  }, [apply, persist])

  const moveBlock = useCallback((id: ID, targetId: ID, position: 'before' | 'after') => {
    if (id === targetId) return
    const block = stateRef.current.blocks.find((entry) => entry.id === id)
    const target = stateRef.current.blocks.find((entry) => entry.id === targetId)
    if (!block || !target || block.pageId !== target.pageId) return
    const own = stateRef.current.blocks
      .filter((entry) => entry.pageId === block.pageId)
      .sort((a, b) => a.order - b.order)
    const without = own.filter((entry) => entry.id !== id)
    const targetIndex = without.findIndex((entry) => entry.id === targetId)
    if (targetIndex < 0) return
    const insertAt = position === 'before' ? targetIndex : targetIndex + 1
    const reordered = [
      ...without.slice(0, insertAt),
      { ...block, example: false },
      ...without.slice(insertAt),
    ].map((entry, order) => ({ ...entry, order }))
    apply((current) => ({
      ...current,
      blocks: current.blocks.map((entry) => reordered.find((item) => item.id === entry.id) ?? entry),
    }))
    persist(saveBlocks(reordered))
  }, [apply, persist])

  const addAsset = useCallback(async (file: File, kind: 'image' | 'file'): Promise<AssetMeta> => {
    validateAssetFile(file, kind)
    const blob = kind === 'image' ? await prepareImage(file) : file
    const meta: AssetMeta = {
      id: createId('asset'),
      name: file.name,
      type: blob.type || file.type,
      size: blob.size,
      createdAt: Date.now(),
    }
    await putAsset({ ...meta, blob })
    apply((current) => ({ ...current, assets: [...current.assets, meta] }))
    return meta
  }, [apply])

  const removeAsset = useCallback((id: ID) => {
    const pages = stateRef.current.pages
      .filter((page) => page.banner?.assetId === id)
      .map((page) => ({ ...page, banner: page.banner ? { ...page.banner, assetId: null, kind: 'color' as const } : null }))
    const blocks = stateRef.current.blocks
      .filter((block) => block.assetId === id)
      .map((block) => ({ ...block, assetId: null }))
    apply((current) => ({
      ...current,
      assets: current.assets.filter((asset) => asset.id !== id),
      pages: current.pages.map((page) => pages.find((item) => item.id === page.id) ?? page),
      blocks: current.blocks.map((block) => blocks.find((item) => item.id === block.id) ?? block),
    }))
    persist(Promise.all([deleteAsset(id), savePages(pages), saveBlocks(blocks)]))
  }, [apply, persist])

  const exportBackup = useCallback(async (): Promise<BackupFile> => {
    const data = await loadAll()
    const assets = await Promise.all(
      data.assets.map(async (asset) => ({ ...stripBlob(asset), data: await blobToBase64(asset.blob) })),
    )
    return {
      format: 'personal-os-backup',
      version: 1,
      exportedAt: new Date().toISOString(),
      data: {
        pages: data.pages,
        blocks: data.blocks,
        assets,
        preferences: data.preferences,
        setup: data.setup,
        routines: data.routines,
        agenda: data.agenda,
        agentMemory: data.agentMemory,
        agentChat: data.agentChat,
        goals: data.goals,
        habits: data.habits,
        projects: data.projects,
        databases: data.databases,
        finance: data.finance,
        media: data.media,
      },
    }
  }, [])

  const importBackup = useCallback(async (file: File) => {
    const backup = await readBackupFile(file)
    const assets = backup.data.assets.map((asset) => ({
      id: asset.id,
      name: asset.name,
      type: asset.type,
      size: asset.size,
      createdAt: asset.createdAt,
      blob: base64ToBlob(asset.data),
    }))
    const data: PersistedData = {
      pages: backup.data.pages,
      blocks: backup.data.blocks,
      assets,
      aiSuggestions: [],
      routines: backup.data.routines ?? DEFAULT_ROUTINES,
      agenda: backup.data.agenda ?? DEFAULT_AGENDA,
      agentMemory: backup.data.agentMemory ?? DEFAULT_AGENT_MEMORY,
      agentChat: backup.data.agentChat ?? initialAgentChat(),
      goals: backup.data.goals ?? DEFAULT_GOALS,
      habits: backup.data.habits ?? DEFAULT_HABITS,
      projects: backup.data.projects ?? DEFAULT_PROJECTS,
      databases: backup.data.databases ?? DEFAULT_DATABASES,
      finance: backup.data.finance ?? DEFAULT_FINANCE,
      media: backup.data.media ?? DEFAULT_MEDIA,
      preferences: { ...DEFAULT_PREFERENCES, ...backup.data.preferences },
      setup: { ...DEFAULT_SETUP, ...backup.data.setup },
    }
    await replaceAll(data)
    apply(() => ({
      ready: true,
      pages: data.pages.sort((a, b) => a.order - b.order),
      blocks: data.blocks.sort((a, b) => a.order - b.order),
      assets: assets.map(({ blob: _blob, ...meta }) => meta),
      aiSuggestions: data.aiSuggestions,
      routines: data.routines,
      agenda: data.agenda,
      agentMemory: data.agentMemory,
      agentChat: data.agentChat,
      goals: data.goals,
      habits: data.habits,
      projects: data.projects,
      databases: data.databases,
      finance: data.finance,
      media: data.media,
      preferences: data.preferences,
      setup: data.setup,
    }))
  }, [apply])

  const persistSnapshot = useCallback((snapshotState: WorkspaceState) => {
    persist(Promise.all([
      replaceWorkspace(snapshotState.pages, snapshotState.blocks),
      putSetting('routines', snapshotState.routines),
      putSetting('agenda', snapshotState.agenda),
      putSetting('agent-memory', snapshotState.agentMemory),
      putSetting('agent-chat', snapshotState.agentChat),
      putSetting('goals', snapshotState.goals),
      putSetting('habits', snapshotState.habits),
      putSetting('projects', snapshotState.projects),
      putSetting('databases', snapshotState.databases),
      putSetting('finance', snapshotState.finance),
      putSetting('media', snapshotState.media),
      putSetting('preferences', snapshotState.preferences),
      putSetting('setup', snapshotState.setup),
      putSetting('ai-suggestions', snapshotState.aiSuggestions),
    ]))
  }, [persist])

  const undo = useCallback(() => {
    const previous = pastRef.current[pastRef.current.length - 1]
    if (!previous) return
    pastRef.current = pastRef.current.slice(0, -1)
    futureRef.current = [...futureRef.current, structuredClone(stateRef.current)].slice(-MAX_HISTORY)
    apply(() => structuredClone(previous), { history: false })
    syncHistoryState()
    persistSnapshot(previous)
  }, [apply, persistSnapshot, syncHistoryState])

  const redo = useCallback(() => {
    const next = futureRef.current[futureRef.current.length - 1]
    if (!next) return
    futureRef.current = futureRef.current.slice(0, -1)
    pastRef.current = [...pastRef.current, structuredClone(stateRef.current)].slice(-MAX_HISTORY)
    apply(() => structuredClone(next), { history: false })
    syncHistoryState()
    persistSnapshot(next)
  }, [apply, persistSnapshot, syncHistoryState])

  const actions = useMemo<WorkspaceActions>(() => ({
    completeSetup,
    reopenSetup,
    resumeWorkspace,
    resetWorkspace,
    updatePreferences,
    updatePermission,
    createPage,
    updatePage,
    deletePage,
    toggleFavorite,
    movePage: movePageAction,
    nudgePage: nudgePageAction,
    createBlock,
    updateBlock,
    updateChartWithAI,
    completeTask,
    setBlockPriority,
    resolveAISuggestion,
    addRoutine,
    updateRoutine,
    deleteRoutine,
    toggleRoutineDone,
    addAgendaEntry,
    updateAgendaEntry,
    deleteAgendaEntry,
    createGoal,
    updateGoal,
    deleteGoal,
    createHabit,
    updateHabit,
    toggleHabitCheckin,
    deleteHabit,
    createProject,
    updateProject,
    addProjectTask,
    toggleProjectTask,
    deleteProjectTask,
    deleteProject,
    createDatabase,
    updateDatabase,
    deleteDatabase,
    addDatabaseColumn,
    removeDatabaseColumn,
    addDatabaseRow,
    updateDatabaseCell,
    deleteDatabaseRow,
    addFinanceTransaction,
    deleteFinanceTransaction,
    createMediaItem,
    updateMediaItem,
    deleteMediaItem,
    setAgentChat,
    setAgentMemory,
    deleteBlock,
    nudgeBlock,
    moveBlock,
    addAsset,
    removeAsset,
    exportBackup,
    importBackup,
    notify,
    undo,
    redo,
  }), [
    completeSetup, reopenSetup, resumeWorkspace, resetWorkspace, updatePreferences, updatePermission,
    createPage, updatePage,
    deletePage, toggleFavorite, movePageAction, nudgePageAction, createBlock, updateBlock,
    updateChartWithAI, completeTask, setBlockPriority, resolveAISuggestion,
    addRoutine, updateRoutine, deleteRoutine, toggleRoutineDone,
    addAgendaEntry, updateAgendaEntry, deleteAgendaEntry, createGoal, updateGoal, deleteGoal, createHabit, updateHabit, toggleHabitCheckin, deleteHabit, createProject, updateProject, addProjectTask, toggleProjectTask, deleteProjectTask, deleteProject, createDatabase, updateDatabase, deleteDatabase, addDatabaseColumn, removeDatabaseColumn, addDatabaseRow, updateDatabaseCell, deleteDatabaseRow, addFinanceTransaction, deleteFinanceTransaction, createMediaItem, updateMediaItem, deleteMediaItem, setAgentChat, setAgentMemory,
    deleteBlock, nudgeBlock, moveBlock, addAsset, removeAsset, exportBackup, importBackup, notify,
    undo, redo,
  ])

  const value = useMemo(
    () => ({ state, actions, notice, canUndo: historyState.canUndo, canRedo: historyState.canRedo }),
    [state, actions, notice, historyState.canUndo, historyState.canRedo],
  )
  return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>
}

function stripBlob(asset: { id: string; name: string; type: string; size: number; createdAt: number; blob: Blob }) {
  return {
    id: asset.id,
    name: asset.name,
    type: asset.type,
    size: asset.size,
    createdAt: asset.createdAt,
  }
}

