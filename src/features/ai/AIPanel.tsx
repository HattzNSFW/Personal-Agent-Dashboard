import { useEffect, useRef, useState, type FormEvent } from 'react'
import { createPortal } from 'react-dom'
import { Clock3, LockKeyhole, Send, Settings2, ShieldCheck, Sparkles, Trash2, X } from 'lucide-react'
import type {
  AgentTone, Block, ChartKind, Goal, ID, Page, Priority,
} from '../../types/domain'
import { makeChatMessage, type AgentMessage, type AgentProposal } from '../../lib/agent'
import {
  AGENT_INTRO, AGENT_TONE_OPTIONS, addRoute, agentTone, agentToneLabel, forgetFact, forgetRoute,
  parseAgentTone, rememberFact, setAgentIntroSeen, setAgentTone, setWorkWindow, workWindow,
} from '../../lib/memory'
import { isValidDateKey, type AgendaInput } from '../../lib/schedule'
import { todayKey, type RoutineInput } from '../../lib/routines'
import { Button, IconButton } from '../../components/ui/Button'
import { ConfirmDialog } from '../../components/ui/Modal'
import { Markdown } from '../../components/ui/Markdown'
import { askConversation, conversationStatus, type AIStatus } from '../../services/aiClient'
import { spotifyControl, spotifySearch, spotifyStatus, type SpotifyAction } from '../../services/spotifyClient'
import {
  applyAreaPreset, createAreaPreset, findAreaPresetByName, getViewPresetsSnapshot,
  type PresetArea, type ViewState,
} from '../../lib/viewPresets'
import { findDashboardPresetByName } from '../../lib/dashboardPresets'
import { useWorkspace } from '../../state/context'

interface AIPanelProps {
  open: boolean
  onClose: () => void
  onOpenSettings: () => void
}

type IntroStep = 'idle' | 'choosing' | 'done'
type PanelTab = 'chat' | 'tools'

const CHART_LABELS: Record<ChartKind, string> = {
  tasks: 'Tarefas',
  spaces: 'Blocos por espaço',
  activity: 'Atividade',
  routines: 'Rotinas',
  manual: 'Valores manuais',
}

const SPOTIFY_ACTIONS = new Set(['play', 'pause', 'next', 'previous'])
const PRESET_AREAS = new Set<PresetArea>([
  'pages', 'routines', 'agenda', 'goals', 'habits', 'projects', 'databases', 'finance', 'media',
])



export function AIPanel({ open, onClose, onOpenSettings }: AIPanelProps) {
  const { state, actions } = useWorkspace()
  const chat = state.agentChat
  const [tab, setTab] = useState<PanelTab>('chat')
  const [introStep, setIntroStep] = useState<IntroStep>('idle')
  const [status, setStatus] = useState<AIStatus>({ available: false, reason: 'Verificando a IA…' })
  const [input, setInput] = useState('')
  const [clearChatOpen, setClearChatOpen] = useState(false)
  const [forgetTarget, setForgetTarget] = useState<{ kind: 'fact' | 'route'; id: string; label: string } | null>(null)
  const [sending, setSending] = useState(false)
  const [lastError, setLastError] = useState<string | null>(null)
  const [windowDraft, setWindowDraft] = useState(() => workWindow(state.agentMemory))
  const chatEndRef = useRef<HTMLDivElement>(null)
  const busyRef = useRef(false)

  const preferences = state.preferences

  useEffect(() => {
    let active = true
    void conversationStatus().then((next) => {
      if (active) setStatus(next)
    })
    return () => { active = false }
  }, [])

  useEffect(() => {
    setIntroStep(state.agentMemory.introSeen ? 'done' : 'idle')
  }, [state.agentMemory.introSeen])

  const { start: savedStart, end: savedEnd } = workWindow(state.agentMemory)

  useEffect(() => {
    setWindowDraft({ start: savedStart, end: savedEnd })
  }, [savedStart, savedEnd])

  useEffect(() => {
    if (!open) return
    const onKeyDown = (event: KeyboardEvent) => event.key === 'Escape' && onClose()
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [open, onClose])

  useEffect(() => {
    if (open) chatEndRef.current?.scrollIntoView({ block: 'nearest' })
  }, [chat, introStep, open])

  const askAgent = async (raw: string) => {
    const prompt = raw.trim()
    if (!prompt || busyRef.current) return
    busyRef.current = true
    setSending(true)
    setLastError(null)

    // O histórico entra antes da mensagem atual, sem duplicar o pedido.
    const history = chat.slice(-8).map((message) => ({ role: message.role, text: message.text }))
    const nextChat = [...chat, makeChatMessage('user', prompt)]
    actions.setAgentChat(nextChat)
    setInput('')

    const [spotifySnapshot, viewPresets] = await Promise.all([
      preferences.aiPermissions.readData ? spotifyStatus() : Promise.resolve(undefined),
      preferences.aiPermissions.readData ? getViewPresetsSnapshot() : Promise.resolve(undefined),
    ])
    const context = preferences.aiPermissions.readData
      ? {
        pages: state.pages,
        blocks: state.blocks,
        routines: state.routines,
        suggestionCount: state.aiSuggestions.length,
        agenda: state.agenda,
        memory: state.agentMemory,
        now: new Date(),
        goals: state.goals,
        habits: state.habits,
        projects: state.projects,
        databases: state.databases,
        finance: state.finance,
        media: state.media,
        preferences: {
          theme: preferences.theme,
          accent: preferences.accent,
          font: preferences.font,
        },
        viewPresets,
        spotify: spotifySnapshot
          ? { configured: spotifySnapshot.configured, connected: spotifySnapshot.connected }
          : undefined,
      }
      : undefined

    try {
      const response = await askConversation({ prompt, context, history })
      let memory = state.agentMemory
      let appliedCount = 0
      let failedCount = 0
      const resolvedProposals: AgentProposal[] = []
      for (const proposal of response.proposals) {
        if (proposal.requiresApproval) {
          resolvedProposals.push(proposal)
          continue
        }
        const result = await executeProposal(proposal, memory)
        memory = result.memory
        if (result.applied) {
          appliedCount += 1
          resolvedProposals.push({ ...proposal, status: 'applied' })
        } else {
          failedCount += 1
          resolvedProposals.push(proposal)
        }
      }
      const reply = failedCount
        ? `${response.message}\n\nNão consegui concluir ${failedCount === 1 ? 'uma ação' : `${failedCount} ações`}. Verifique a conexão ou o item citado e tente novamente.`
        : response.message
      actions.setAgentChat([
        ...nextChat,
        makeChatMessage('agent', reply, resolvedProposals),
      ])
      if (appliedCount > 0) actions.notify(appliedCount === 1 ? 'Ação aplicada.' : `${appliedCount} ações aplicadas.`)
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Não foi possível falar com a Personal AI.'
      setLastError(message)
      actions.setAgentChat([...nextChat, makeChatMessage('agent', message)])
      actions.notify(message)
    } finally {
      busyRef.current = false
      setSending(false)
    }
  }

  const presentIntro = () => {
    if (!chat.some((message) => message.role === 'agent' && message.text === AGENT_INTRO)) {
      actions.setAgentChat([...chat, makeChatMessage('agent', AGENT_INTRO)])
    }
    setIntroStep('choosing')
  }

  const chooseIntroTone = (tone: AgentTone) => {
    actions.setAgentMemory(setAgentIntroSeen(setAgentTone(state.agentMemory, tone)))
    const confirmation = [
      `Pronto. Vou responder no estilo ${agentToneLabel(tone)}.`,
      'Você pode trocar quando quiser em Ferramentas → “Como ela fala”.',
    ].join('\n')
    actions.setAgentChat([...chat, makeChatMessage('agent', confirmation)])
    setIntroStep('done')
  }

  const setProposalStatus = (messageId: ID, proposalId: ID, status: AgentProposal['status']) => {
    actions.setAgentChat(state.agentChat.map((message) => message.id === messageId
      ? {
        ...message,
        proposals: message.proposals?.map((proposal) =>
          proposal.id === proposalId ? { ...proposal, status } : proposal),
      }
      : message))
  }

  const executeProposal = async (
    proposal: AgentProposal,
    memory: typeof state.agentMemory,
  ): Promise<{ applied: boolean; memory: typeof state.agentMemory }> => {
    const payload = proposal.payload
    const permissions = state.preferences.aiPermissions
    const destructive = proposal.kind === 'delete-agenda-entry' || proposal.kind === 'forget-fact' || proposal.kind === 'forget-route'
    if (!permissions.suggestions || !permissions.writeData) return { applied: false, memory }
    if (destructive && !permissions.destructive) return { applied: false, memory }
    switch (proposal.kind) {
      case 'create-page': {
        actions.createPage((payload.parentId as ID | null) ?? null, String(payload.title || 'Nova página'))
        return { applied: true, memory }
      }
      case 'create-task': {
        const pageId = String(payload.pageId ?? '')
        const text = String(payload.text ?? '').trim()
        if (!text || !state.pages.some((page) => page.id === pageId)) return { applied: false, memory }
        const priority = Number(payload.priority) as Priority
        const blockId = actions.createBlock(pageId, 'todo')
        actions.updateBlock(blockId, {
          text,
          priority: priority === 2 || priority === 3 ? priority : 1,
        })
        return { applied: true, memory }
      }
      case 'create-routine': {
        const input = payload.input as RoutineInput | undefined
        if (!input?.text?.trim()) return { applied: false, memory }
        actions.addRoutine(input)
        return { applied: true, memory }
      }
      case 'set-priority': {
        const priority = Number(payload.priority) as Priority
        if (![1, 2, 3].includes(priority)) return { applied: false, memory }
        actions.setBlockPriority(String(payload.blockId ?? ''), priority)
        return { applied: true, memory }
      }
      case 'complete-task': {
        actions.completeTask(String(payload.blockId ?? ''))
        return { applied: true, memory }
      }
      case 'update-chart': {
        actions.updateChartWithAI(String(payload.blockId ?? ''))
        return { applied: true, memory }
      }
      case 'create-block': {
        const pageId = String(payload.pageId ?? '')
        const type = String(payload.type ?? 'paragraph') as Block['type']
        if (!state.pages.some((page) => page.id === pageId)) return { applied: false, memory }
        const blockId = actions.createBlock(pageId, type)
        if (payload.text) actions.updateBlock(blockId, { text: String(payload.text) })
        return { applied: true, memory }
      }
      case 'create-agenda-entry': {
        const input = payload.input as AgendaInput | undefined
        if (!input?.title?.trim() || !isValidDateKey(input.date)) return { applied: false, memory }
        actions.addAgendaEntry(input)
        return { applied: true, memory }
      }
      case 'delete-agenda-entry': {
        const id = String(payload.id ?? '')
        if (!state.agenda.some((entry) => entry.id === id)) return { applied: false, memory }
        actions.deleteAgendaEntry(id)
        return { applied: true, memory }
      }
      case 'remember-fact': {
        const text = String(payload.text ?? '').trim()
        if (!text) return { applied: false, memory }
        const next = rememberFact(memory, text)
        actions.setAgentMemory(next)
        return { applied: true, memory: next }
      }
      case 'add-route': {
        const keywords = Array.isArray(payload.keywords)
          ? payload.keywords.filter((word): word is string => typeof word === 'string')
          : []
        const pageId = String(payload.pageId ?? '')
        if (!keywords.length || !state.pages.some((page) => page.id === pageId)) return { applied: false, memory }
        const next = addRoute(memory, keywords, pageId)
        actions.setAgentMemory(next)
        return { applied: true, memory: next }
      }
      case 'forget-fact': {
        const factId = String(payload.factId ?? '')
        if (!memory.facts.some((fact) => fact.id === factId)) return { applied: false, memory }
        const next = forgetFact(memory, factId)
        actions.setAgentMemory(next)
        return { applied: true, memory: next }
      }
      case 'forget-route': {
        const routeId = String(payload.routeId ?? '')
        if (!memory.routes.some((route) => route.id === routeId)) return { applied: false, memory }
        const next = forgetRoute(memory, routeId)
        actions.setAgentMemory(next)
        return { applied: true, memory: next }
      }
      case 'set-work-window': {
        const next = setWorkWindow(
          memory,
          typeof payload.start === 'string' ? payload.start : '',
          typeof payload.end === 'string' ? payload.end : '',
        )
        if (next === memory) return { applied: false, memory }
        actions.setAgentMemory(next)
        return { applied: true, memory: next }
      }
      case 'set-tone': {
        const tone = parseAgentTone(String(payload.tone ?? ''))
        if (!tone) return { applied: false, memory }
        const next = setAgentTone(memory, tone)
        actions.setAgentMemory(next)
        return { applied: true, memory: next }
      }
      case 'create-goal': {
        const title = String(payload.title ?? '').trim()
        if (!title) return { applied: false, memory }
        const targetDate = String(payload.targetDate ?? '')
        actions.createGoal({
          title,
          description: typeof payload.description === 'string' ? payload.description : undefined,
          targetDate: isValidDateKey(targetDate) ? targetDate : null,
        })
        return { applied: true, memory }
      }
      case 'create-habit': {
        const input = payload.input as { name?: string; cadence?: string; targetPerWeek?: number } | undefined
        const name = input?.name?.trim()
        if (!name) return { applied: false, memory }
        const cadence = input?.cadence === 'weekly' ? 'weekly' : 'daily'
        const targetPerWeek = typeof input?.targetPerWeek === 'number' && Number.isFinite(input.targetPerWeek)
          ? Math.min(7, Math.max(1, Math.round(input.targetPerWeek)))
          : cadence === 'daily' ? 7 : 3
        actions.createHabit({ name, cadence, targetPerWeek })
        return { applied: true, memory }
      }
      case 'create-project': {
        const input = payload.input as { name?: string; description?: string; dueDate?: string } | undefined
        const name = input?.name?.trim()
        if (!name) return { applied: false, memory }
        const dueDate = String(input?.dueDate ?? '')
        actions.createProject({
          name,
          description: typeof input?.description === 'string' ? input.description : undefined,
          dueDate: isValidDateKey(dueDate) ? dueDate : null,
        })
        return { applied: true, memory }
      }
      case 'add-finance-transaction': {
        const input = payload.input as {
          kind?: string; amountCents?: number; category?: string; note?: string; date?: string
        } | undefined
        const kind = input?.kind === 'income' || input?.kind === 'expense' ? input.kind : null
        const amountCents = Number(input?.amountCents)
        const category = input?.category?.trim()
        if (!kind || !category || !Number.isFinite(amountCents) || amountCents <= 0) return { applied: false, memory }
        const date = String(input?.date ?? '')
        actions.addFinanceTransaction({
          kind,
          amountCents: Math.round(amountCents),
          category,
          note: typeof input?.note === 'string' ? input.note : undefined,
          date: isValidDateKey(date) ? date : todayKey(),
        })
        return { applied: true, memory }
      }
      case 'create-media-item': {
        const input = payload.input as {
          title?: string; kind?: string; url?: string; status?: string; notes?: string
        } | undefined
        const title = input?.title?.trim()
        const kind = input?.kind
        if (!title || !kind || !['music', 'video', 'podcast', 'book', 'article', 'other'].includes(kind)) {
          return { applied: false, memory }
        }
        const status = input?.status === 'doing' || input?.status === 'done' ? input.status : 'planned'
        actions.createMediaItem({
          title,
          kind: kind as 'music' | 'video' | 'podcast' | 'book' | 'article' | 'other',
          status,
          url: typeof input?.url === 'string' ? input.url : undefined,
          notes: typeof input?.notes === 'string' ? input.notes : undefined,
        })
        return { applied: true, memory }
      }
      case 'update-goal': {
        const goalId = String(payload.goalId ?? '')
        if (!state.goals.some((goal) => goal.id === goalId)) return { applied: false, memory }
        const patch: Partial<Pick<Goal, 'status' | 'progress' | 'targetDate'>> = {}
        if (payload.status === 'active' || payload.status === 'done' || payload.status === 'paused') patch.status = payload.status
        if (typeof payload.progress === 'number' && Number.isFinite(payload.progress)) {
          patch.progress = Math.min(100, Math.max(0, Math.round(payload.progress)))
        }
        if (payload.targetDate === null) patch.targetDate = null
        else if (typeof payload.targetDate === 'string' && isValidDateKey(payload.targetDate)) patch.targetDate = payload.targetDate
        if (!Object.keys(patch).length) return { applied: false, memory }
        actions.updateGoal(goalId, patch)
        return { applied: true, memory }
      }
      case 'checkin-habit': {
        const habitId = String(payload.habitId ?? '')
        const date = String(payload.date ?? '')
        const habit = state.habits.find((item) => item.id === habitId)
        if (!habit || !isValidDateKey(date)) return { applied: false, memory }
        if (!habit.checkins[date]) actions.toggleHabitCheckin(habitId, date)
        return { applied: true, memory }
      }
      case 'update-project-status': {
        const projectId = String(payload.projectId ?? '')
        const status = payload.status
        if (!state.projects.some((project) => project.id === projectId)) return { applied: false, memory }
        if (status !== 'active' && status !== 'paused' && status !== 'done') return { applied: false, memory }
        actions.updateProject(projectId, { status })
        return { applied: true, memory }
      }
      case 'toggle-project-task': {
        const projectId = String(payload.projectId ?? '')
        const taskId = String(payload.taskId ?? '')
        const project = state.projects.find((item) => item.id === projectId)
        if (!project || !project.tasks.some((task) => task.id === taskId)) return { applied: false, memory }
        actions.toggleProjectTask(projectId, taskId)
        return { applied: true, memory }
      }
      case 'update-media-status': {
        const mediaId = String(payload.mediaId ?? '')
        const status = payload.status
        if (!state.media.some((item) => item.id === mediaId)) return { applied: false, memory }
        if (status !== 'planned' && status !== 'doing' && status !== 'done') return { applied: false, memory }
        actions.updateMediaItem(mediaId, { status })
        return { applied: true, memory }
      }
      case 'add-database-row': {
        const databaseId = String(payload.databaseId ?? '')
        if (!state.databases.some((database) => database.id === databaseId)) return { applied: false, memory }
        actions.addDatabaseRow(databaseId)
        return { applied: true, memory }
      }
      case 'add-project-task': {
        const projectId = String(payload.projectId ?? '')
        const task = String(payload.text ?? '').trim()
        if (!task || !state.projects.some((project) => project.id === projectId)) return { applied: false, memory }
        actions.addProjectTask(projectId, task)
        return { applied: true, memory }
      }
      case 'spotify-control': {
        const action = String(payload.action ?? '')
        if (!SPOTIFY_ACTIONS.has(action)) return { applied: false, memory }
        const status = await spotifyStatus()
        if (!status.configured) {
          actions.notify('O login do Spotify ainda não está configurado. O player por link continua funcionando.')
          return { applied: false, memory }
        }
        if (!status.connected) {
          actions.notify('Conecte sua conta no widget Música para eu controlar o Spotify.')
          return { applied: false, memory }
        }
        try {
          await spotifyControl(action as SpotifyAction)
          return { applied: true, memory }
        } catch (controlError) {
          actions.notify(controlError instanceof Error ? controlError.message : 'Não foi possível controlar o Spotify.')
          return { applied: false, memory }
        }
      }
      case 'spotify-play': {
        const query = String(payload.query ?? '').trim()
        if (!query) return { applied: false, memory }
        const status = await spotifyStatus()
        if (!status.configured) {
          actions.notify('O login do Spotify ainda não está configurado. O player por link continua funcionando.')
          return { applied: false, memory }
        }
        if (!status.connected) {
          actions.notify('Conecte sua conta no widget Música para eu tocar no Spotify.')
          return { applied: false, memory }
        }
        try {
          const results = await spotifySearch(query, 1)
          if (!results.length) {
            actions.notify(`Não encontrei “${query}” no Spotify.`)
            return { applied: false, memory }
          }
          await spotifyControl('playUri', results[0].uri)
          return { applied: true, memory }
        } catch (playError) {
          actions.notify(playError instanceof Error ? playError.message : 'Não foi possível tocar no Spotify.')
          return { applied: false, memory }
        }
      }
      case 'apply-area-preset': {
        const area = String(payload.area ?? '') as PresetArea
        if (!PRESET_AREAS.has(area)) return { applied: false, memory }
        const found = await findAreaPresetByName(area, String(payload.name ?? ''))
        if (!found || !(await applyAreaPreset(area, found.id))) {
          actions.notify('Não encontrei esse preset de visualização.')
          return { applied: false, memory }
        }
        return { applied: true, memory }
      }
      case 'create-area-preset': {
        const area = String(payload.area ?? '') as PresetArea
        const name = String(payload.name ?? '').trim()
        if (!PRESET_AREAS.has(area) || !name) return { applied: false, memory }
        const view = payload.view && typeof payload.view === 'object' && !Array.isArray(payload.view)
          ? payload.view as Partial<ViewState>
          : undefined
        const created = await createAreaPreset(area, name, view)
        if (!created) {
          actions.notify('Não foi possível salvar o preset. Use um nome curto e tente novamente.')
          return { applied: false, memory }
        }
        return { applied: true, memory }
      }
      case 'apply-dashboard-preset': {
        const preset = findDashboardPresetByName(String(payload.name ?? ''))
        if (!preset) {
          actions.notify('Não encontrei esse preset do dashboard.')
          return { applied: false, memory }
        }
        actions.updatePreferences({
          dashboard: {
            ...state.preferences.dashboard,
            widgets: preset.widgets.map((widget) => ({ ...widget })),
          },
        })
        return { applied: true, memory }
      }
      default: {
        actions.notify('Esta proposta precisa ser aplicada na própria página.')
        return { applied: false, memory }
      }
    }
  }

  const applyProposal = async (message: AgentMessage, proposal: AgentProposal) => {
    const result = await executeProposal(proposal, state.agentMemory)
    if (!result.applied) {
      actions.notify('Não foi possível aplicar esta ação. Verifique as permissões ou os dados.')
      return
    }
    setProposalStatus(message.id, proposal.id, 'applied')
    actions.notify(`Aplicado: ${proposal.description}`)
  }

  const submit = (event: FormEvent) => {
    event.preventDefault()
    void askAgent(input)
  }

  if (!open) return null

  const permissions = state.preferences.aiPermissions
  const pageMap = new Map(state.pages.map((page) => [page.id, page]))
  const charts = state.blocks
    .filter((block) => block.type === 'chart')
    .map((block) => ({ block, page: pageMap.get(block.pageId) }))
    .filter((entry): entry is { block: Block; page: Page } => Boolean(entry.page))

  return createPortal(
    <>
    <div className="ai-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <aside className="ai-panel" role="dialog" aria-modal="true" aria-label="Personal AI">
        <header className="ai-panel__header">
          <div>
            <span className="eyebrow">Personal AI</span>
            <h2>{tab === 'chat' ? 'Conversa' : 'Ferramentas'}</h2>
          </div>
          <div className="ai-panel__header-actions">
            <button
              type="button"
              className={tab === 'chat' ? 'is-active' : ''}
              aria-pressed={tab === 'chat'}
              onClick={() => setTab('chat')}
            >
              Conversa
            </button>
            <button
              type="button"
              className={tab === 'tools' ? 'is-active' : ''}
              aria-pressed={tab === 'tools'}
              onClick={() => setTab('tools')}
            >
              Ferramentas
            </button>
            <IconButton label="Fechar painel" onClick={onClose}><X size={18} /></IconButton>
          </div>
        </header>

        {tab === 'chat' ? (
          <div className="ai-panel__chat">
            <div className={`ai-chat__status ${lastError ? 'is-unavailable' : status.available ? 'is-ready' : 'is-unavailable'}`}>
              <span className="ai-status__icon"><Sparkles size={18} /></span>
              <div className="ai-chat__status-copy">
                <div className="ai-chat__status-title">
                  <strong>Personal AI</strong>
                  <span className={`ai-chat__status-dot ${status.available && !lastError ? 'is-on' : ''}`} aria-hidden="true" />
                </div>
                <p>
                  {sending
                    ? 'Pensando na melhor resposta com os dados do seu espaço…'
                    : lastError ?? status.reason ?? 'Converse naturalmente e confirme antes de qualquer mudança.'}
                </p>
              </div>
            </div>

            {chat.length > 0 && (
              <div className="ai-chat__tools">
                <button type="button" onClick={() => setClearChatOpen(true)}>
                  <Trash2 size={14} /> Limpar conversa
                </button>
              </div>
            )}

            {introStep !== 'done' ? (
              <div className="ai-intro">
                <span className="ai-intro__mark"><Sparkles size={26} /></span>
                {introStep === 'idle' ? (
                  <>
                    <h3>Oi, prazer em te conhecer.</h3>
                    <p>Posso organizar suas páginas, tarefas, rotinas e agenda com você. Quer que eu me apresente?</p>
                    <button type="button" className="ai-intro__button" onClick={presentIntro}>
                      Apresentar-se
                    </button>
                  </>
                ) : (
                  <>
                    <h3>Como prefere que eu responda?</h3>
                    <p>Escolha um estilo para começarmos. Depois você pode mudar quando quiser.</p>
                    <div className="ai-intro__tones" role="group" aria-label="Estilo da primeira conversa">
                      {AGENT_TONE_OPTIONS.map((option) => (
                        <button key={option.value} type="button" onClick={() => chooseIntroTone(option.value)}>
                          <strong>{option.label}</strong>
                          <small>{option.description}</small>
                        </button>
                      ))}
                    </div>
                  </>
                )}
              </div>
            ) : (
              <>
                <div className="ai-chat__log" aria-live="polite">
                  {chat.length === 0 && (
                    <div className="ai-chat__empty">
                      <span className="ai-chat__empty-icon"><Sparkles size={18} /></span>
                      <p>Converse comigo para organizar tarefas, rotinas, agenda e ideias. Eu cuido das ações simples na hora e peço confirmação só quando algo for destrutivo ou ambíguo.</p>
                    </div>
                  )}
                  {chat.map((message, index) => (
                    <div
                      key={message.id}
                      className={`ai-chat__message ai-chat__message--${message.role}`}
                      style={{ animationDelay: `${Math.min(index, 8) * 35}ms` }}
                    >
                      <span className="ai-chat__role">{message.role === 'user' ? 'Você' : 'Personal AI'}</span>
                      <div className="ai-chat__bubble">
                        {message.role === 'agent'
                          ? <Markdown text={message.text} className="ai-chat__md" />
                          : message.text}
                      </div>
                      {message.proposals?.map((proposal) => (
                        proposal.status === 'pending' ? (
                          <div className="ai-chat__proposal" key={proposal.id}>
                            <strong>{proposal.description}</strong>
                            <div className="ai-chat__proposal-actions">
                              <button type="button" onClick={() => { void applyProposal(message, proposal) }}>Aplicar</button>
                              <button type="button" onClick={() => setProposalStatus(message.id, proposal.id, 'dismissed')}>
                                Dispensar
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div className="ai-chat__proposal is-resolved" key={proposal.id}>
                            {proposal.description} · {proposal.status === 'applied' ? 'Aplicado' : 'Dispensado'}
                          </div>
                        )
                      ))}
                    </div>
                  ))}
                  <div ref={chatEndRef} />
                </div>
                {sending && (
                  <div className="ai-chat__thinking" role="status">
                    Personal AI está pensando<span className="ai-chat__dots" aria-hidden="true" />
                  </div>
                )}
                <form className="ai-chat__form" onSubmit={submit}>
                  <input
                    value={input}
                    onChange={(event) => setInput(event.target.value)}
                    placeholder="Converse com sua IA pessoal…"
                    aria-label="Mensagem para a IA"
                    maxLength={4000}
                    disabled={sending}
                  />
                  <button type="submit" aria-label="Enviar mensagem" disabled={sending}><Send size={16} /></button>
                </form>
              </>
            )}
          </div>
        ) : (
          <div className="ai-panel__body">
            <section className="ai-panel__section ai-tone">
              <h3>Como ela fala</h3>
              <p>Escolha o estilo da conversa. A preferência fica salva neste navegador e entra no backup.</p>
              <div className="ai-tone__options" role="group" aria-label="Modo de fala da Personal AI">
                {AGENT_TONE_OPTIONS.map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    className={option.value === agentTone(state.agentMemory) ? 'is-active' : ''}
                    aria-pressed={option.value === agentTone(state.agentMemory)}
                    onClick={() => actions.setAgentMemory(setAgentTone(state.agentMemory, option.value))}
                  >
                    <strong>{option.label}</strong>
                    <small>{option.description}</small>
                  </button>
                ))}
              </div>
            </section>

            <section className="ai-panel__section">
              <h3>Memória da Personal AI</h3>
              <p>
                A Personal AI lembra de preferências e regras de organização que você confirma. Peça “esqueça …”
                para remover um item.
              </p>
              {state.agentMemory.facts.length || state.agentMemory.routes.length ? (
                <div className="ai-suggestion-list">
                  {state.agentMemory.facts.map((fact) => (
                    <div className="ai-suggestion" key={fact.id}>
                      <div><strong>{fact.text}</strong><small>Lembrete</small></div>
                      <div className="ai-suggestion__actions">
                        <button
                          type="button"
                          className="ai-suggestion__danger"
                          aria-label={`Esquecer: ${fact.text}`}
                          onClick={() => setForgetTarget({ kind: 'fact', id: fact.id, label: fact.text })}
                        >
                          <Trash2 size={13} /> Esquecer
                        </button>
                      </div>
                    </div>
                  ))}
                  {state.agentMemory.routes.map((route) => {
                    const page = pageMap.get(route.pageId)
                    const label = `${route.keywords.join(', ')} → ${page ? page.title : 'espaço removido'}`
                    return (
                      <div className="ai-suggestion" key={route.id}>
                        <div>
                          <strong>{label}</strong>
                          <small>Onde vai cada coisa</small>
                        </div>
                        <div className="ai-suggestion__actions">
                          <button
                            type="button"
                            className="ai-suggestion__danger"
                            aria-label={`Esquecer: ${label}`}
                            onClick={() => setForgetTarget({ kind: 'route', id: route.id, label })}
                          >
                            <Trash2 size={13} /> Esquecer
                          </button>
                        </div>
                      </div>
                    )
                  })}
                </div>
              ) : (
                <p className="ai-panel__note">Nada guardado ainda. Diga “lembre que …” ou “relatórios vão em Trabalho”.</p>
              )}
            </section>

            <section className="ai-panel__section ai-work-window">
              <h3><Clock3 size={15} /> Janela de trabalho</h3>
              <p>Horários que a Personal AI considera disponíveis ao sugerir compromissos.</p>
              <div className="ai-work-window__fields">
                <label>
                  Início
                  <input
                    type="time"
                    value={windowDraft.start}
                    onChange={(event) => setWindowDraft((current) => ({ ...current, start: event.target.value }))}
                  />
                </label>
                <label>
                  Fim
                  <input
                    type="time"
                    value={windowDraft.end}
                    onChange={(event) => setWindowDraft((current) => ({ ...current, end: event.target.value }))}
                  />
                </label>
                <Button
                  type="button"
                  size="sm"
                  onClick={() => {
                    const next = setWorkWindow(state.agentMemory, windowDraft.start, windowDraft.end)
                    if (next === state.agentMemory) {
                      actions.notify('Informe horários válidos, com o fim depois do início.')
                      return
                    }
                    actions.setAgentMemory(next)
                    actions.notify('Janela de trabalho atualizada.')
                  }}
                >
                  Salvar horários
                </Button>
              </div>
            </section>

            <section className="ai-panel__section">
              <h3>Gráficos do espaço</h3>
              <p>
                Os gráficos leem apenas a página de cada bloco e suas subpáginas. Os checklists de
                rotina concluídos viram dados reais; você também pode editar os valores à mão.
              </p>
              {charts.length ? (
                <div className="ai-chart-list">
                  {charts.map(({ block, page }) => {
                    const kind = CHART_LABELS[block.caption as ChartKind] ? block.caption as ChartKind : 'manual'
                    return (
                      <div className="ai-chart-item" key={block.id}>
                        <div>
                          <strong>{block.text || 'Gráfico sem título'}</strong>
                          <small>{page.icon} {page.title} · {CHART_LABELS[kind]}</small>
                        </div>
                        <button type="button" onClick={() => actions.updateChartWithAI(block.id)}>
                          <Sparkles size={13} /> Atualizar
                        </button>
                      </div>
                    )
                  })}
                </div>
              ) : (
                <p className="ai-panel__note">Adicione um bloco de gráfico em uma página para atualizá-lo por aqui.</p>
              )}
            </section>

            <section className="ai-panel__section">
              <h3>Permissões configuradas</h3>
              <p>As permissões abaixo controlam o que a Personal AI recebe e o que pode fazer. Ações seguras podem ser aplicadas automaticamente; ações destrutivas ou ambíguas pedem confirmação.</p>
              <div className="ai-permissions">
                <div><LockKeyhole size={15} /> Leitura de dados: <strong>{permissions.readData ? 'permitida' : 'bloqueada'}</strong></div>
                <div><ShieldCheck size={15} /> Sugestões: <strong>{permissions.suggestions ? 'permitidas' : 'bloqueadas'}</strong></div>
                <div><LockKeyhole size={15} /> Escrita: <strong>{permissions.writeData ? 'permitida' : 'bloqueada'}</strong></div>
                <div><ShieldCheck size={15} /> Ações destrutivas: <strong>{permissions.destructive ? 'com confirmação' : 'bloqueadas'}</strong></div>
              </div>
              <button type="button" className="text-action" onClick={() => { onClose(); onOpenSettings() }}>
                <Settings2 size={14} /> Abrir ajustes
              </button>
            </section>
          </div>
        )}
      </aside>
    </div>
    <ConfirmDialog
      open={clearChatOpen}
      title="Limpar conversa?"
      description="As mensagens deste chat serão removidas deste navegador. Memória, estilo e permissões da Personal AI ficam intactos."
      confirmLabel="Limpar conversa"
      onCancel={() => setClearChatOpen(false)}
      onConfirm={() => {
        actions.setAgentChat([])
        setInput('')
        setIntroStep(state.agentMemory.introSeen ? 'done' : 'idle')
        setClearChatOpen(false)
        actions.notify('Conversa limpa.')
      }}
    />
    <ConfirmDialog
      open={Boolean(forgetTarget)}
      title="Esquecer este item?"
      description={`A Personal AI vai esquecer “${forgetTarget?.label ?? ''}”. Esta remoção não pode ser desfeita.`}
      confirmLabel="Esquecer"
      onCancel={() => setForgetTarget(null)}
      onConfirm={() => {
        if (forgetTarget) {
          const next = forgetTarget.kind === 'fact'
            ? forgetFact(state.agentMemory, forgetTarget.id)
            : forgetRoute(state.agentMemory, forgetTarget.id)
          if (next !== state.agentMemory) {
            actions.setAgentMemory(next)
            actions.notify('Item removido da memória.')
          }
        }
        setForgetTarget(null)
      }}
    />
    </>,
    document.body,
  )
}
