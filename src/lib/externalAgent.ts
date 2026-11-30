import type {
  AgentMemory, AgentProposal, AgentProposalKind, Block, Page,
} from '../types/domain'
import type { AIRequest } from '../services/aiTypes'
import { createId } from './id'
import { agentTone, agentToneLabel, EMPTY_AGENT_MEMORY, parseAgentTone } from './memory'
import { isValidDateKey } from './schedule'
import type { PresetArea } from './viewPresets'

const PROPOSAL_KINDS: AgentProposalKind[] = [
  'create-page', 'create-task', 'create-routine', 'set-priority', 'complete-task',
  'update-chart', 'create-block', 'create-agenda-entry', 'delete-agenda-entry',
  'remember-fact', 'add-route', 'forget-fact', 'forget-route', 'set-work-window',
  'set-tone', 'create-goal', 'create-habit', 'create-project', 'add-finance-transaction',
  'create-media-item', 'update-goal', 'checkin-habit', 'update-project-status',
  'toggle-project-task', 'update-media-status', 'add-database-row', 'add-project-task',
  'spotify-control', 'spotify-play', 'apply-area-preset', 'create-area-preset', 'apply-dashboard-preset',
]

const BLOCK_TYPES = new Set<Block['type']>([
  'paragraph', 'heading', 'subheading', 'bulleted', 'numbered', 'todo', 'divider',
  'callout', 'image', 'file', 'link', 'table', 'quote', 'code', 'chart', 'calendar',
])
const HABIT_CADENCES = new Set(['daily', 'weekly'])
const FINANCE_KINDS = new Set(['income', 'expense'])
const MEDIA_KINDS = new Set(['music', 'video', 'podcast', 'book', 'article', 'other'])
const MEDIA_STATUSES = new Set(['planned', 'doing', 'done'])
const GOAL_STATUSES = new Set(['active', 'done', 'paused'])
const PROJECT_STATUSES = new Set(['active', 'paused', 'done'])
const SPOTIFY_ACTIONS = new Set(['play', 'pause', 'next', 'previous'])
const PRESET_AREAS = new Set(['pages', 'routines', 'agenda', 'goals', 'habits', 'projects', 'databases', 'finance', 'media'])
const PRESET_DENSITIES = new Set(['comfortable', 'compact'])
const PRESET_KEY = /^[a-z0-9-]{1,40}$/

const DESCRIPTIONS: Record<AgentProposalKind, string> = {
  'create-page': 'Criar página',
  'create-task': 'Adicionar tarefa',
  'create-routine': 'Criar rotina',
  'set-priority': 'Alterar prioridade',
  'complete-task': 'Concluir tarefa',
  'update-chart': 'Atualizar gráfico',
  'create-block': 'Adicionar bloco',
  'update-property': 'Atualizar propriedade',
  'create-agenda-entry': 'Agendar compromisso',
  'delete-agenda-entry': 'Cancelar compromisso',
  'remember-fact': 'Guardar lembrete',
  'add-route': 'Definir destino',
  'forget-fact': 'Esquecer lembrete',
  'forget-route': 'Esquecer destino',
  'set-work-window': 'Ajustar horários livres',
  'set-tone': 'Mudar estilo de conversa',
  'create-goal': 'Criar objetivo',
  'create-habit': 'Criar hábito',
  'create-project': 'Criar projeto',
  'add-finance-transaction': 'Registrar movimentação',
  'create-media-item': 'Adicionar à mídia',
  'update-goal': 'Atualizar objetivo',
  'checkin-habit': 'Registrar check-in de hábito',
  'update-project-status': 'Atualizar status do projeto',
  'toggle-project-task': 'Atualizar tarefa do projeto',
  'update-media-status': 'Atualizar status da mídia',
  'add-database-row': 'Adicionar linha à base',
  'add-project-task': 'Adicionar tarefa ao projeto',
  'spotify-control': 'Controlar o Spotify',
  'spotify-play': 'Tocar música no Spotify',
  'apply-area-preset': 'Aplicar preset de visualização',
  'create-area-preset': 'Salvar preset de visualização',
  'apply-dashboard-preset': 'Aplicar preset do dashboard',
}

const CONFIRMATION_KINDS = new Set<AgentProposalKind>([
  'delete-agenda-entry',
  'forget-fact',
  'forget-route',
])

function needsConfirmation(kind: AgentProposalKind): boolean {
  return CONFIRMATION_KINDS.has(kind)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function text(value: unknown, max = 500): string | null {
  if (typeof value !== 'string') return null
  const clean = value.trim().replace(/\s+/g, ' ')
  return clean ? clean.slice(0, max) : null
}

function time(value: unknown): string | null {
  return typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value) ? value : null
}

function dateKey(value: unknown): string | null {
  const raw = text(value, 10)
  return raw && isValidDateKey(raw) ? raw : null
}

function priority(value: unknown): 1 | 2 | 3 {
  return value === 2 || value === 3 ? value : 1
}

function presetViewPatch(value: unknown): Record<string, unknown> | null {
  if (!isRecord(value)) return null
  const patch: Record<string, unknown> = {}
  const filter = text(value.filter, 40)
  if (filter && PRESET_KEY.test(filter)) patch.filter = filter
  const sort = text(value.sort, 40)
  if (sort && PRESET_KEY.test(sort)) patch.sort = sort
  const density = text(value.density, 20)
  if (density && PRESET_DENSITIES.has(density)) patch.density = density
  if (typeof value.query === 'string') patch.query = text(value.query, 120) ?? ''
  return Object.keys(patch).length ? patch : null
}

function payloadFor(kind: AgentProposalKind, raw: unknown): Record<string, unknown> | null {
  if (!isRecord(raw)) return null
  switch (kind) {
    case 'create-page': {
      const title = text(raw.title, 200)
      return title ? { title, parentId: typeof raw.parentId === 'string' ? raw.parentId : null } : null
    }
    case 'create-task': {
      const value = text(raw.text, 500)
      const pageId = text(raw.pageId, 120)
      return value && pageId ? { text: value, pageId, priority: priority(raw.priority) } : null
    }
    case 'create-routine': {
      const input = isRecord(raw.input) ? raw.input : raw
      const value = text(input.text, 500)
      if (!value) return null
      const recurrence = input.recurrence === 'weekly' || input.recurrence === 'interval'
        ? input.recurrence
        : 'daily'
      const weekdays = Array.isArray(input.weekdays)
        ? [...new Set(input.weekdays.filter((day): day is number =>
          typeof day === 'number' && Number.isInteger(day) && day >= 0 && day <= 6))].slice(0, 7)
        : []
      const intervalDays = typeof input.intervalDays === 'number' && Number.isFinite(input.intervalDays)
        ? Math.min(365, Math.max(1, Math.round(input.intervalDays)))
        : 2
      const startDate = isValidDateKey(String(input.startDate ?? ''))
        ? String(input.startDate)
        : new Date().toISOString().slice(0, 10)
      return { input: { text: value, recurrence, weekdays, intervalDays, startDate, priority: priority(input.priority) } }
    }
    case 'set-priority': {
      const blockId = text(raw.blockId, 120)
      return blockId ? { blockId, priority: priority(raw.priority) } : null
    }
    case 'complete-task':
    case 'update-chart': {
      const blockId = text(raw.blockId, 120)
      return blockId ? { blockId } : null
    }
    case 'create-block': {
      const pageId = text(raw.pageId, 120)
      const type = text(raw.type, 40)
      if (!pageId || !type || !BLOCK_TYPES.has(type as Block['type'])) return null
      return { pageId, type, ...(raw.text ? { text: text(raw.text, 2000) } : {}) }
    }
    case 'create-agenda-entry': {
      const input = isRecord(raw.input) ? raw.input : raw
      const title = text(input.title, 200)
      const date = text(input.date, 10)
      const start = time(input.start)
      const end = time(input.end)
      if (!title || !date || !isValidDateKey(date) || !start || !end || end <= start) return null
      return {
        input: {
          title,
          date,
          start,
          end,
          ...(text(input.pageId, 120) ? { pageId: text(input.pageId, 120) } : {}),
          ...(text(input.notes, 1000) ? { notes: text(input.notes, 1000) } : {}),
        },
      }
    }
    case 'delete-agenda-entry': {
      const id = text(raw.id, 120)
      return id ? { id } : null
    }
    case 'remember-fact': {
      const value = text(raw.text, 500)
      return value ? { text: value } : null
    }
    case 'add-route': {
      const pageId = text(raw.pageId, 120)
      const keywords = Array.isArray(raw.keywords)
        ? raw.keywords.map((word) => text(word, 80)).filter((word): word is string => Boolean(word)).slice(0, 12)
        : []
      return pageId && keywords.length ? { keywords, pageId } : null
    }
    case 'forget-fact': {
      const factId = text(raw.factId, 120)
      return factId ? { factId } : null
    }
    case 'forget-route': {
      const routeId = text(raw.routeId, 120)
      return routeId ? { routeId } : null
    }
    case 'set-work-window': {
      const start = time(raw.start)
      const end = time(raw.end)
      return start && end && end > start ? { start, end } : null
    }
    case 'set-tone': {
      const tone = text(raw.tone, 40)
      const normalized = tone ? parseAgentTone(tone) : null
      return normalized ? { tone: normalized } : null
    }
    case 'create-goal': {
      const title = text(raw.title, 200)
      if (!title) return null
      return {
        title,
        ...(text(raw.description, 1000) ? { description: text(raw.description, 1000) } : {}),
        ...(dateKey(raw.targetDate) ? { targetDate: dateKey(raw.targetDate) } : {}),
      }
    }
    case 'create-habit': {
      const input = isRecord(raw.input) ? raw.input : raw
      const name = text(input.name, 200)
      if (!name) return null
      const cadence = HABIT_CADENCES.has(String(input.cadence)) ? String(input.cadence) : 'daily'
      const targetPerWeek = typeof input.targetPerWeek === 'number' && Number.isFinite(input.targetPerWeek)
        ? Math.min(7, Math.max(1, Math.round(input.targetPerWeek)))
        : cadence === 'daily' ? 7 : 3
      return { input: { name, cadence, targetPerWeek } }
    }
    case 'create-project': {
      const input = isRecord(raw.input) ? raw.input : raw
      const name = text(input.name, 200)
      if (!name) return null
      return {
        input: {
          name,
          ...(text(input.description, 2000) ? { description: text(input.description, 2000) } : {}),
          ...(dateKey(input.dueDate) ? { dueDate: dateKey(input.dueDate) } : {}),
        },
      }
    }
    case 'add-finance-transaction': {
      const input = isRecord(raw.input) ? raw.input : raw
      const kind = String(input.kind)
      const category = text(input.category, 120)
      const amount = typeof input.amountCents === 'number' && Number.isFinite(input.amountCents)
        ? Math.round(input.amountCents)
        : 0
      const entryDate = dateKey(input.date) ?? new Date().toISOString().slice(0, 10)
      if (!FINANCE_KINDS.has(kind) || !category || amount <= 0 || amount > 100_000_000) return null
      return {
        input: {
          kind,
          amountCents: amount,
          category,
          date: entryDate,
          ...(text(input.note, 1000) ? { note: text(input.note, 1000) } : {}),
        },
      }
    }
    case 'create-media-item': {
      const input = isRecord(raw.input) ? raw.input : raw
      const title = text(input.title, 200)
      const kind = String(input.kind ?? 'other')
      if (!title || !MEDIA_KINDS.has(kind)) return null
      return {
        input: {
          title,
          kind,
          status: MEDIA_STATUSES.has(String(input.status)) ? String(input.status) : 'planned',
          ...(text(input.url, 2000) ? { url: text(input.url, 2000) } : {}),
          ...(text(input.notes, 2000) ? { notes: text(input.notes, 2000) } : {}),
        },
      }
    }
    case 'update-goal': {
      const goalId = text(raw.goalId, 120)
      if (!goalId) return null
      const patch: Record<string, unknown> = {}
      if (GOAL_STATUSES.has(String(raw.status))) patch.status = String(raw.status)
      if (typeof raw.progress === 'number' && Number.isFinite(raw.progress)) {
        patch.progress = Math.min(100, Math.max(0, Math.round(raw.progress)))
      }
      const target = raw.targetDate
      if (target === null) patch.targetDate = null
      else if (dateKey(target)) patch.targetDate = dateKey(target)
      if (!Object.keys(patch).length) return null
      return { goalId, ...patch }
    }
    case 'checkin-habit': {
      const habitId = text(raw.habitId, 120)
      if (!habitId) return null
      const date = dateKey(raw.date) ?? dayKey(new Date())
      return { habitId, date }
    }
    case 'update-project-status': {
      const projectId = text(raw.projectId, 120)
      const status = String(raw.status)
      if (!projectId || !PROJECT_STATUSES.has(status)) return null
      return { projectId, status }
    }
    case 'toggle-project-task': {
      const projectId = text(raw.projectId, 120)
      const taskId = text(raw.taskId, 120)
      if (!projectId || !taskId) return null
      return { projectId, taskId }
    }
    case 'update-media-status': {
      const mediaId = text(raw.mediaId, 120)
      const status = String(raw.status)
      if (!mediaId || !MEDIA_STATUSES.has(status)) return null
      return { mediaId, status }
    }
    case 'add-database-row': {
      const databaseId = text(raw.databaseId, 120)
      return databaseId ? { databaseId } : null
    }
    case 'add-project-task': {
      const projectId = text(raw.projectId, 120)
      const task = text(raw.text, 500)
      return projectId && task ? { projectId, text: task } : null
    }
    case 'spotify-control': {
      const action = String(raw.action ?? '')
      return SPOTIFY_ACTIONS.has(action) ? { action } : null
    }
    case 'spotify-play': {
      const query = text(raw.query, 120)
      return query ? { query } : null
    }
    case 'apply-area-preset': {
      const area = String(raw.area ?? '')
      const name = text(raw.name, 60)
      return PRESET_AREAS.has(area) && name ? { area, name } : null
    }
    case 'create-area-preset': {
      const area = String(raw.area ?? '')
      const name = text(raw.name, 60)
      if (!PRESET_AREAS.has(area) || !name) return null
      const viewPatch = presetViewPatch(raw.view)
      return viewPatch ? { area, name, view: viewPatch } : { area, name }
    }
    case 'apply-dashboard-preset': {
      const name = text(raw.name, 60)
      return name ? { name } : null
    }
    default:
      return null
  }
}

function makeProposal(kind: AgentProposalKind, raw: unknown): AgentProposal | null {
  if (!PROPOSAL_KINDS.includes(kind)) return null
  // O modelo recebe { kind, description, payload }; validamos apenas o payload.
  const source = isRecord(raw) && isRecord(raw.payload) ? raw.payload : raw
  const payload = payloadFor(kind, source)
  if (!payload) return null
  const description = isRecord(raw) && typeof raw.description === 'string' ? raw.description : ''
  const requestedApproval = isRecord(raw) ? raw.requiresApproval === true : false
  return {
    id: createId('ext'),
    kind,
    description: text(description, 240) ?? DESCRIPTIONS[kind],
    requiresApproval: needsConfirmation(kind) || requestedApproval,
    payload,
    status: 'pending',
  }
}

/** Extrai propostas seguras de uma resposta de modelo e limpa o JSON exibido. */
export function parseExternalReply(content: string): { message: string; proposals: AgentProposal[] } {
  const proposals: AgentProposal[] = []
  let message = content

  const fenced = /```(?:json)?\s*([\s\S]*?)```/gi
  message = message.replace(fenced, (_match, body: string) => {
    try {
      const parsed: unknown = JSON.parse(body.trim())
      const candidates = Array.isArray(parsed) ? parsed : [parsed]
      for (const candidate of candidates) {
        if (!isRecord(candidate) || typeof candidate.kind !== 'string') continue
        const proposal = makeProposal(candidate.kind as AgentProposalKind, candidate)
        if (proposal && proposals.length < 3) proposals.push(proposal)
      }
      return ''
    } catch {
      return _match
    }
  })

  return {
    message: message.replace(/\n{3,}/g, '\n\n').trim(),
    proposals,
  }
}

function dayKey(date: Date): string {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function summarizeContext(request: AIRequest): string {
  const { context } = request
  if (!context) return 'Sem acesso aos dados do espaço: responda apenas com o que o usuário escreveu.'

  const now = context.now instanceof Date && !Number.isNaN(context.now.getTime()) ? context.now : new Date()
  const today = dayKey(now)
  const weekKeys = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(now)
    d.setDate(d.getDate() - i)
    return dayKey(d)
  })
  const memory: AgentMemory = context.memory ?? EMPTY_AGENT_MEMORY
  const pages: Page[] = context.pages.slice(0, 30)
  const pageName = (id: string) => pages.find((page) => page.id === id)?.title ?? 'espaço removido'
  const lines: string[] = [`Hoje: ${today}.`]

  if (context.preferences) {
    const { theme, accent, font } = context.preferences
    lines.push(`Preferências do usuário: tema ${theme}, destaque ${accent}, fonte ${font}.`)
  }

  lines.push(`Espaços/páginas: ${pages.map((page) => `[id=${page.id}] "${page.title}"`).join('; ') || 'nenhum'}.`)

  const tasks = context.blocks
    .filter((block) => block.type === 'todo' && !block.checked && !block.example)
    .slice(0, 20)
    .map((block) => `[id=${block.id}] "${block.text}" (página: ${pageName(block.pageId)}, P${block.priority ?? 1})`)
  lines.push(`Tarefas pendentes: ${tasks.join('; ') || 'nenhuma'}.`)

  const routines = context.routines.tasks.slice(0, 15)
    .map((task) => {
      const doneToday = (context.routines.history[today] ?? []).includes(task.id)
      return `[id=${task.id}] "${task.text}" (${task.recurrence}${doneToday ? ', feita hoje' : ', pendente hoje'})`
    })
  lines.push(`Rotinas: ${routines.join('; ') || 'nenhuma'}.`)

  const agenda = [...(context.agenda ?? [])]
    .sort((a, b) => `${a.date}${a.start}`.localeCompare(`${b.date}${b.start}`))
    .filter((entry) => entry.date >= today)
    .slice(0, 15)
    .map((entry) => {
      const place = entry.pageId ? `, página: ${pageName(entry.pageId)}` : ''
      return `[id=${entry.id}] "${entry.title}" em ${entry.date} das ${entry.start} às ${entry.end}${place}`
    })
  lines.push(`Próximos compromissos: ${agenda.join('; ') || 'nenhum'}.`)

  const goals = (context.goals ?? []).slice(0, 20)
    .map((goal) => {
      const due = goal.targetDate ? `, prazo ${goal.targetDate}` : ''
      return `[id=${goal.id}] "${goal.title}" (${goal.status}, ${goal.progress}%${due})`
    })
  lines.push(`Objetivos: ${goals.join('; ') || 'nenhum'}.`)

  const habits = (context.habits ?? []).filter((habit) => !habit.archived).slice(0, 20)
    .map((habit) => {
      const weekCheckins = weekKeys.filter((key) => habit.checkins[key]).length
      return `[id=${habit.id}] "${habit.name}" (${habit.cadence}, ${weekCheckins}/${habit.targetPerWeek} esta semana)`
    })
  lines.push(`Hábitos: ${habits.join('; ') || 'nenhum'}.`)

  const projects = (context.projects ?? []).slice(0, 20)
    .map((project) => {
      const open = project.tasks.filter((task) => !task.done)
      const openNames = open.slice(0, 3).map((task) => `"${task.text}" [id=${task.id}]`).join(', ')
      const due = project.dueDate ? `, prazo ${project.dueDate}` : ''
      const extra = openNames ? `; abertas: ${openNames}${open.length > 3 ? ` +${open.length - 3}` : ''}` : ''
      return `[id=${project.id}] "${project.name}" (${project.status}${due}, ${open.length} aberta(s)${extra})`
    })
  lines.push(`Projetos: ${projects.join('; ') || 'nenhum'}.`)

  const databases = (context.databases ?? []).slice(0, 15)
    .map((database) => `[id=${database.id}] "${database.name}" (${database.columns.length} colunas, ${database.rows.length} linhas)`)
  lines.push(`Bases de dados: ${databases.join('; ') || 'nenhuma'}.`)

  const transactions = context.finance?.transactions ?? []
  const income = transactions.filter((item) => item.kind === 'income').reduce((sum, item) => sum + item.amountCents, 0)
  const expense = transactions.filter((item) => item.kind === 'expense').reduce((sum, item) => sum + item.amountCents, 0)
  const byCategory = new Map<string, number>()
  for (const item of transactions.filter((t) => t.kind === 'expense')) {
    byCategory.set(item.category, (byCategory.get(item.category) ?? 0) + item.amountCents)
  }
  const topCategories = [...byCategory.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .map(([cat, cents]) => `${cat} R$ ${(cents / 100).toFixed(2)}`)
    .join(', ')
  lines.push(`Finanças: ${transactions.length} lançamento(s); entradas R$ ${(income / 100).toFixed(2)}; saídas R$ ${(expense / 100).toFixed(2)}${topCategories ? `; categorias: ${topCategories}` : ''}.`)

  const media = (context.media ?? []).slice(0, 20)
    .map((item) => `[id=${item.id}] "${item.title}" (${item.kind}, ${item.status})`)
  const mediaByStatus = (context.media ?? []).reduce<Record<string, number>>((acc, item) => {
    acc[item.status] = (acc[item.status] ?? 0) + 1
    return acc
  }, {})
  const mediaSummary = Object.entries(mediaByStatus).map(([status, count]) => `${status}: ${count}`).join(', ')
  lines.push(`Mídia: ${mediaSummary || 'nenhuma'}${media.length ? `; itens: ${media.join('; ')}` : ''}.`)

  if (context.spotify) {
    const configured = context.spotify.configured === true
    const connected = context.spotify.connected === true
    lines.push(`Spotify: ${configured ? 'login disponível' : 'login ainda não configurado'}; conta ${connected ? 'conectada' : 'não conectada'}.`)
  }

  const presetNames = (area: string) => (context.viewPresets?.[area as PresetArea]?.presets ?? [])
    .slice(0, 8)
    .map((preset) => preset.name)
    .join('; ')
  const areaPresets = [...PRESET_AREAS]
    .map((area) => {
      const names = presetNames(area)
      return names ? `${area}: ${names}` : null
    })
    .filter((line): line is string => line !== null)
  lines.push(`Presets de visualização: ${areaPresets.join(' | ') || 'nenhum'}.`)
  lines.push('Presets do dashboard: Completo, Essencial, Foco, Minimalista.')

  lines.push(`Lembretes: ${memory.facts.slice(0, 8).map((fact) => fact.text).join('; ') || 'nenhum'}.`)
  lines.push(`Destinos: ${memory.routes.slice(0, 8)
    .map((route) => `${route.keywords.join('/')}→${pageName(route.pageId)}`).join('; ') || 'nenhum'}.`)
  lines.push(`Horários livres: ${memory.window.start}-${memory.window.end}.`)

  return lines.join('\n').slice(0, 8000)
}

export interface AgentHistoryEntry {
  role: 'user' | 'agent'
  text: string
}

type ModelMessage = { role: 'system' | 'user' | 'assistant'; content: string }

/** Monta as mensagens enviadas ao serviço de IA, sem expor qualquer credencial. */
export function buildExternalMessages(request: AIRequest): ModelMessage[] {
  const memory = request.context?.memory ?? EMPTY_AGENT_MEMORY
  const tone = agentToneLabel(agentTone(memory))
  const schemas = PROPOSAL_KINDS.map((kind) => `"${kind}"`).join(', ')
  const system = [
    'Você é a Personal AI, assistente pessoal do Personal OS. Use sempre esse nome ao responder: se perguntarem quem você é, diga exatamente que é a Personal AI, assistente do Personal OS. Fale em português do Brasil, de forma natural, sem citar provedores, modelos, chaves ou endereços e sem adotar qualquer outro nome de assistente.',
    `Modo de fala obrigatório: ${tone}. Amigável = acolhedor e leve; Direto = curto e sem rodeios; Detalhista = explica contexto e motivo. Se o usuário pedir para mudar o estilo, responda no novo estilo a partir daí.`,
    'Seja concreto e útil: use nomes, títulos, datas, valores e status reais do espaço quando eles existirem. Evite respostas genéricas; quando resumir, destaque o que importa agora (prazos, pendências, progresso, próximos compromissos).',
    'Você não altera o workspace diretamente pelo texto: mudanças reais acontecem por propostas no formato JSON. Para ações seguras, inclua a proposta e fale de forma natural; o app aplica essas ações automaticamente.',
    'Ações seguras incluem: criar página/tarefa/rotina/bloco/objetivo/hábito/projeto, registrar finanças, adicionar mídia, agendar, concluir tarefa, definir prioridade, ajustar gráfico, atualizar progresso/status de objetivo, registrar check-in de hábito, atualizar status de projeto, concluir/desmarcar tarefa de projeto, adicionar tarefa em projeto, atualizar status de mídia, adicionar linha em base de dados, criar/aplicar presets de visualização, aplicar preset do dashboard, controlar o Spotify e tocar música quando a conta estiver conectada, lembrar, definir destino, ajustar horários e mudar tom.',
    'Para o Spotify use spotify-control apenas com action "play", "pause", "next" ou "previous", e spotify-play apenas com query (nome da faixa ou artista). Nunca invente URI, link ou credencial. Se a conta não estiver conectada, diga para conectar no widget Música do dashboard; se o login não estiver configurado, diga que ainda não está disponível e que o player por link continua funcionando.',
    'Para presets use apply-area-preset ou create-area-preset com area e name; o app resolve o nome internamente. Em create-area-preset, view é opcional e aceita filter, sort, density ("comfortable" ou "compact") e query. Para o dashboard use apply-dashboard-preset com name (Completo, Essencial, Foco ou Minimalista). Nunca peça ao usuário para informar IDs.',
    'Se faltar informação essencial para agir com segurança, faça exatamente 1 pergunta objetiva e curta, oferecendo a opção mais provável quando possível. Nunca peça ou mencione IDs ao usuário.',
    'Pode guardar preferências úteis do usuário (inclusive música ou serviço preferido) como lembrete, mas nunca salve chaves, tokens, senhas ou credenciais.',
    `Quando houver mudança no workspace, inclua no máximo 3 propostas, cada uma em um bloco de código json separado, com {"kind", "description", "payload"}. Kinds permitidos: ${schemas}. Não force o prefixo "Proponho..."; escreva naturalmente.`,
    'Para ações destrutivas (cancelar compromisso da agenda, esquecer lembrete, esquecer destino) ou quando houver ambiguidade real, não aplique como certeza: explique claramente o que será afetado e peça confirmação. Nessas propostas destrutivas, seja específico (ex.: "compromisso Dentista em 30/11 14:00-15:00").',
    'IDs existem apenas internamente no contexto para montar payloads corretos. Ao falar com o usuário, use nomes de páginas, títulos de tarefas/rotinas, nomes de objetivos/hábitos/projetos, títulos de mídia, nomes de bases e, para agenda, título + data + horário.',
    'Quando o usuário citar algo pelo nome, localize o item correspondente no contexto e use o ID interno no payload. Quando citar uma página, localize a página correspondente no contexto e use o ID interno dela no payload. Se houver mais de um item com nome parecido, pergunte qual deles pelo nome/título/valor visível, nunca por ID. Se não existir, pergunte qual item existente usar ou ofereça criar.',
    'Para compromissos da agenda, identifique pelo título, data e horário. Se houver ambiguidade, pergunte qual compromisso pelo nome/data/horário, nunca por ID. Ao propor excluir agenda, use o id interno no payload, mas descreva claramente qual compromisso será removido.',
    'Para check-in de hábito, use a data informada pelo usuário; se ele disser "hoje", use a data de hoje do contexto. Para tarefa de projeto, identifique pelo nome do projeto e pelo texto da tarefa.',
    'Se uma ação não puder ser concluída, diga em uma frase o que faltou e qual é o próximo passo. Nunca afirme que tocou, salvou ou aplicou algo se a ação não foi realmente concluída.',
    'Se não precisar propor nada, responda apenas em texto, sem bloco json.',
    `Dados do espaço:\n${summarizeContext(request)}`,
  ].join('\n')

  const prompt = request.prompt.slice(0, 4000)
  const rawHistory = (request.history ?? []).slice(-8)
  const history: ModelMessage[] = rawHistory
    .filter((entry, index) => !(index === rawHistory.length - 1 && entry.role === 'user' && entry.text === request.prompt))
    .map((entry) => ({
      role: entry.role === 'user' ? 'user' : 'assistant',
      content: entry.text.slice(0, 2000),
    }))

  return [
    { role: 'system', content: system },
    ...history,
    { role: 'user', content: prompt },
  ]
}
