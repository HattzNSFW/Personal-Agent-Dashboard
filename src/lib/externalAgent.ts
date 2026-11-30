import type {
  AgentMemory, AgentProposal, AgentProposalKind, Block, Page,
} from '../types/domain'
import type { AIRequest } from '../services/aiTypes'
import { createId } from './id'
import { agentTone, agentToneLabel, EMPTY_AGENT_MEMORY, parseAgentTone } from './memory'
import { isValidDateKey } from './schedule'

const PROPOSAL_KINDS: AgentProposalKind[] = [
  'create-page', 'create-task', 'create-routine', 'set-priority', 'complete-task',
  'update-chart', 'create-block', 'create-agenda-entry', 'delete-agenda-entry',
  'remember-fact', 'add-route', 'forget-fact', 'forget-route', 'set-work-window',
  'set-tone', 'create-goal', 'create-habit', 'create-project', 'add-finance-transaction',
  'create-media-item',
]

const BLOCK_TYPES = new Set<Block['type']>([
  'paragraph', 'heading', 'subheading', 'bulleted', 'numbered', 'todo', 'divider',
  'callout', 'image', 'file', 'link', 'table', 'quote', 'code', 'chart', 'calendar',
])
const HABIT_CADENCES = new Set(['daily', 'weekly'])
const FINANCE_KINDS = new Set(['income', 'expense'])
const MEDIA_KINDS = new Set(['music', 'video', 'podcast', 'book', 'article', 'other'])
const MEDIA_STATUSES = new Set(['planned', 'doing', 'done'])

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

function summarizeContext(request: AIRequest): string {
  const { context } = request
  if (!context) return 'Sem acesso aos dados do espaço: responda apenas com o que o usuário escreveu.'

  const memory: AgentMemory = context.memory ?? EMPTY_AGENT_MEMORY
  const pages: Page[] = context.pages.slice(0, 40)
  const pageName = (id: string) => pages.find((page) => page.id === id)?.title ?? 'espaço removido'
  const lines: string[] = [
    `Espaços/páginas: ${pages.map((page) => `[id=${page.id}] "${page.title}"`).join('; ') || 'nenhum'}.`,
  ]

  const tasks = context.blocks
    .filter((block) => block.type === 'todo' && !block.checked)
    .slice(0, 25)
    .map((block) => `[id=${block.id}] "${block.text}" (página: ${pageName(block.pageId)}, prioridade P${block.priority ?? 1})`)
  lines.push(`Tarefas pendentes: ${tasks.join('; ') || 'nenhuma'}.`)

  const routines = context.routines.tasks.slice(0, 20)
    .map((task) => `[id=${task.id}] "${task.text}" (${task.recurrence})`)
  lines.push(`Rotinas: ${routines.join('; ') || 'nenhuma'}.`)

  const agenda = [...(context.agenda ?? [])]
    .sort((a, b) => `${a.date}${a.start}`.localeCompare(`${b.date}${b.start}`))
    .slice(0, 20)
    .map((entry) => {
      const place = entry.pageId ? `, página: ${pageName(entry.pageId)}` : ''
      return `[id=${entry.id}] "${entry.title}" em ${entry.date} das ${entry.start} às ${entry.end}${place}`
    })
  lines.push(`Agenda: ${agenda.join('; ') || 'vazia'}.`)

  const goals = (context.goals ?? []).slice(0, 25)
    .map((goal) => `[id=${goal.id}] "${goal.title}" (${goal.status}, ${goal.progress}%)`)
  lines.push(`Objetivos: ${goals.join('; ') || 'nenhum'}.`)

  const habits = (context.habits ?? []).filter((habit) => !habit.archived).slice(0, 25)
    .map((habit) => `[id=${habit.id}] "${habit.name}" (${habit.cadence}, meta ${habit.targetPerWeek}/semana)`)
  lines.push(`Hábitos: ${habits.join('; ') || 'nenhum'}.`)

  const projects = (context.projects ?? []).slice(0, 25)
    .map((project) => {
      const openTasks = project.tasks.filter((task) => !task.done).length
      return `[id=${project.id}] "${project.name}" (${project.status}, ${openTasks} tarefa(s) aberta(s))`
    })
  lines.push(`Projetos: ${projects.join('; ') || 'nenhum'}.`)

  const databases = (context.databases ?? []).slice(0, 20)
    .map((database) => `[id=${database.id}] "${database.name}" (${database.columns.length} colunas, ${database.rows.length} linhas)`)
  lines.push(`Bases de dados: ${databases.join('; ') || 'nenhuma'}.`)

  const transactions = context.finance?.transactions ?? []
  const income = transactions.filter((item) => item.kind === 'income').reduce((sum, item) => sum + item.amountCents, 0)
  const expense = transactions.filter((item) => item.kind === 'expense').reduce((sum, item) => sum + item.amountCents, 0)
  lines.push(`Finanças: ${transactions.length} lançamento(s); entradas R$ ${(income / 100).toFixed(2)}; saídas R$ ${(expense / 100).toFixed(2)}.`)

  const media = (context.media ?? []).slice(0, 25)
    .map((item) => `[id=${item.id}] "${item.title}" (${item.kind}, ${item.status})`)
  lines.push(`Mídia: ${media.join('; ') || 'nenhuma'}.`)

  lines.push(`Lembretes: ${memory.facts.slice(0, 10).map((fact) => fact.text).join('; ') || 'nenhum'}.`)
  lines.push(`Destinos: ${memory.routes.slice(0, 10)
    .map((route) => `${route.keywords.join('/')}→${pageName(route.pageId)}`).join('; ') || 'nenhum'}.`)
  lines.push(`Horários livres considerados: ${memory.window.start}-${memory.window.end}.`)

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
    'Aja de forma natural, clara e útil. Você não altera o workspace diretamente pelo texto: mudanças reais acontecem por propostas no formato JSON. Para ações seguras (criar página/tarefa/rotina/bloco/objetivo/hábito/projeto, registrar finanças, adicionar mídia, agendar, concluir tarefa, definir prioridade, ajustar gráfico, lembrar, definir destino, ajustar horários, mudar tom), inclua a proposta e fale de forma natural; o app aplica essas ações automaticamente.',
    'Você também pode responder sobre objetivos, hábitos, projetos, bases de dados, finanças e mídia usando os dados do espaço. Se o pedido for ambíguo, pergunte pelo nome, título ou valor — nunca por ID.',
    `Quando houver mudança no workspace, inclua no máximo 3 propostas, cada uma em um bloco de código json separado, com {"kind", "description", "payload"}. Kinds permitidos: ${schemas}. Não force o prefixo "Proponho..."; escreva naturalmente.`,
    'Para ações destrutivas (cancelar compromisso da agenda, esquecer lembrete, esquecer destino) ou quando houver ambiguidade, não aplique como certeza: explique claramente o que será afetado e peça confirmação. Nessas propostas destrutivas, seja específico (ex.: "compromisso Dentista em 30/11 14:00-15:00").',
    'Nunca peça ou mencione IDs ao usuário. IDs existem apenas internamente no contexto para você montar payloads corretos. Ao falar com o usuário, use nomes de páginas, títulos de tarefas, nomes de rotinas e, para agenda, título + data + horário.',
    'Quando o usuário citar um lugar/página pelo nome, localize a página correspondente no contexto e use o ID interno dela no payload. Se não existir, pergunte qual página existente ele quer usar (pelo nome) ou ofereça criar a página.',
    'Para compromissos da agenda, identifique pelo título, data e horário. Se houver ambiguidade, pergunte qual compromisso pelo nome/data/horário, nunca por ID. Ao propor excluir agenda, use o id interno no payload, mas descreva claramente qual compromisso será removido.',
    'Se não precisar propor nada, responda apenas em texto, sem bloco json.',
    `Dados do espaço:\n${summarizeContext(request)}`,
  ].join('\n')

  const history: ModelMessage[] = (request.history ?? [])
    .slice(-8)
    .map((entry) => ({
      role: entry.role === 'user' ? 'user' : 'assistant',
      content: entry.text.slice(0, 2000),
    }))

  return [
    { role: 'system', content: system },
    ...history,
    { role: 'user', content: request.prompt.slice(0, 4000) },
  ]
}
