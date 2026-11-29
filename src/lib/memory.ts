import type {
  AgentMessage, AgentMemory, AgentProposal, AgentProposalKind, AgentRoute, AgentTone, Block, ID, Page,
} from '../types/domain'
import { writtenPages } from './analytics'
import { createId } from './id'
import { DEFAULT_WINDOW, type TimeSlot } from './schedule'
import { normalizeText, tidy } from './text'

export const AGENT_INTRO = [
  'Oi! Eu sou a Personal AI, sua assistente dentro do Personal OS.',
  'Posso criar páginas, tarefas, rotinas e compromissos com horário, dizer onde vai cada coisa e apontar seus horários livres.',
  'Nada muda no seu espaço sem você confirmar. Antes de começarmos, escolha como prefere que eu responda:',
].join('\n')

export const AGENT_TONE_OPTIONS: Array<{
  value: AgentTone
  label: string
  description: string
}> = [
  { value: 'friendly', label: 'Amigável', description: 'Conversa leve e acolhedora.' },
  { value: 'direct', label: 'Direto', description: 'Vai ao ponto, sem rodeios.' },
  { value: 'detailed', label: 'Detalhista', description: 'Explica o contexto e o motivo.' },
]

export const EMPTY_AGENT_MEMORY: AgentMemory = {
  facts: [],
  routes: [],
  window: { ...DEFAULT_WINDOW },
  tone: 'friendly',
  introSeen: false,
}

export function initialAgentChat(): AgentMessage[] {
  return []
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function validTime(value: unknown, fallback: string): string {
  return typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value) ? value : fallback
}

export function agentTone(memory: AgentMemory): AgentTone {
  return AGENT_TONE_OPTIONS.some((option) => option.value === memory.tone) ? memory.tone : 'friendly'
}

export function agentToneLabel(tone: AgentTone): string {
  return AGENT_TONE_OPTIONS.find((option) => option.value === tone)?.label ?? 'Amigável'
}

export function parseAgentTone(value: string): AgentTone | null {
  const text = normalizeText(value)
  const exact = AGENT_TONE_OPTIONS.find((option) => option.value === text)
  if (exact) return exact.value
  if (/\b(amigavel|caloroso|simpatico|descontraido)\b/.test(text)) return 'friendly'
  if (/\b(direto|direta|objetivo|objetiva|curto|curta|simples|seco|seca)\b/.test(text)) return 'direct'
  if (/\b(detalhista|completo|completa|explicativo|explicativa|longo|longa)\b/.test(text)) return 'detailed'
  return null
}

export function normalizeAgentMemory(value: unknown): AgentMemory {
  if (!isRecord(value)) return { ...EMPTY_AGENT_MEMORY, window: { ...DEFAULT_WINDOW } }
  const now = Date.now()
  const facts = (Array.isArray(value.facts) ? value.facts : [])
    .slice(0, 200)
    .flatMap((raw) => {
      if (!isRecord(raw) || typeof raw.text !== 'string' || !raw.text.trim()) return []
      return [{
        id: typeof raw.id === 'string' && raw.id.trim() ? raw.id : createId('fact'),
        text: raw.text.trim().slice(0, 500),
        createdAt: typeof raw.createdAt === 'number' && Number.isFinite(raw.createdAt) ? raw.createdAt : now,
      }]
    })
  const routes = (Array.isArray(value.routes) ? value.routes : [])
    .slice(0, 100)
    .flatMap((raw): AgentRoute[] => {
      if (!isRecord(raw) || typeof raw.pageId !== 'string' || !raw.pageId.trim()) return []
      const keywords = (Array.isArray(raw.keywords) ? raw.keywords : [])
        .filter((word): word is string => typeof word === 'string')
        .map((word) => normalizeText(word).trim())
        .filter((word) => word.length >= 2)
        .slice(0, 12)
      if (!keywords.length) return []
      return [{
        id: typeof raw.id === 'string' && raw.id.trim() ? raw.id : createId('route'),
        keywords,
        pageId: raw.pageId,
        createdAt: typeof raw.createdAt === 'number' && Number.isFinite(raw.createdAt) ? raw.createdAt : now,
      }]
    })
  const rawWindow = isRecord(value.window) ? value.window : {}
  const start = validTime(rawWindow.start, DEFAULT_WINDOW.start)
  let end = validTime(rawWindow.end, DEFAULT_WINDOW.end)
  if (end <= start) end = DEFAULT_WINDOW.end
  const tone = AGENT_TONE_OPTIONS.some((option) => option.value === value.tone)
    ? value.tone as AgentTone
    : 'friendly'
  return { facts, routes, window: { start, end }, tone, introSeen: value.introSeen === true }
}

export function normalizeAgentChat(value: unknown): AgentMessage[] {
  if (!Array.isArray(value)) return initialAgentChat()
  const messages = value
    .slice(-200)
    .flatMap((raw): AgentMessage[] => {
      if (!isRecord(raw) || (raw.role !== 'user' && raw.role !== 'agent')) return []
      if (typeof raw.text !== 'string') return []
      const proposals: AgentProposal[] = Array.isArray(raw.proposals)
        ? raw.proposals.flatMap((proposal): AgentProposal[] => {
          if (!isRecord(proposal) || typeof proposal.id !== 'string' || typeof proposal.kind !== 'string') return []
          const status = proposal.status === 'applied' || proposal.status === 'dismissed' || proposal.status === 'pending'
            ? proposal.status
            : 'pending'
          return [{
            id: proposal.id,
            kind: proposal.kind as AgentProposalKind,
            description: typeof proposal.description === 'string' ? proposal.description : '',
            requiresApproval: typeof proposal.requiresApproval === 'boolean' ? proposal.requiresApproval : true,
            payload: isRecord(proposal.payload) ? proposal.payload : {},
            status,
          }]
        })
        : []
      return [{
        id: typeof raw.id === 'string' && raw.id.trim() ? raw.id : createId('chat'),
        role: raw.role,
        text: raw.text.slice(0, 8000),
        proposals,
        createdAt: typeof raw.createdAt === 'number' && Number.isFinite(raw.createdAt) ? raw.createdAt : Date.now(),
      }]
    })
  return messages.length ? messages : initialAgentChat()
}

export function workWindow(memory: AgentMemory): TimeSlot {
  const start = validTime(memory.window?.start, DEFAULT_WINDOW.start)
  let end = validTime(memory.window?.end, DEFAULT_WINDOW.end)
  if (end <= start) end = DEFAULT_WINDOW.end
  return { start, end }
}

/** Mutadores puros da memória: a interface aplica o resultado só após confirmação. */
export function rememberFact(memory: AgentMemory, text: string): AgentMemory {
  const clean = tidy(text).slice(0, 500)
  if (!clean || memory.facts.some((fact) => normalizeText(fact.text) === normalizeText(clean))) return memory
  return {
    ...memory,
    facts: [
      ...memory.facts,
      { id: createId('fact'), text: clean, createdAt: Date.now() },
    ].slice(-200),
  }
}

export function forgetFact(memory: AgentMemory, factId: ID): AgentMemory {
  if (!memory.facts.some((fact) => fact.id === factId)) return memory
  return { ...memory, facts: memory.facts.filter((fact) => fact.id !== factId) }
}

export function addRoute(memory: AgentMemory, keywords: string[], pageId: ID): AgentMemory {
  const clean = [...new Set(keywords
    .map((word) => normalizeText(word))
    .filter((word) => word.length >= 2))].slice(0, 12)
  if (!pageId || !clean.length) return memory
  const same = memory.routes.find((route) =>
    route.pageId === pageId
    && route.keywords.length === clean.length
    && clean.every((word) => route.keywords.includes(word)))
  if (same) return memory
  return {
    ...memory,
    routes: [
      ...memory.routes,
      { id: createId('route'), keywords: clean, pageId, createdAt: Date.now() },
    ].slice(-100),
  }
}

export function forgetRoute(memory: AgentMemory, routeId: ID): AgentMemory {
  if (!memory.routes.some((route) => route.id === routeId)) return memory
  return { ...memory, routes: memory.routes.filter((route) => route.id !== routeId) }
}

export function setWorkWindow(memory: AgentMemory, start: string, end: string): AgentMemory {
  const current = workWindow(memory)
  const nextStart = validTime(start, current.start)
  const nextEnd = validTime(end, current.end)
  if (nextEnd <= nextStart) return memory
  return { ...memory, window: { start: nextStart, end: nextEnd } }
}

export function setAgentTone(memory: AgentMemory, tone: AgentTone): AgentMemory {
  if (!AGENT_TONE_OPTIONS.some((option) => option.value === tone) || memory.tone === tone) return memory
  return { ...memory, tone }
}

export function setAgentIntroSeen(memory: AgentMemory): AgentMemory {
  return memory.introSeen ? memory : { ...memory, introSeen: true }
}

export interface RouteDecision {
  page: Page | undefined
  reason: string
}

/** Escolhe o espaço para uma coisa e explica o motivo, sem mudar nada. */
export function routePage(
  text: string,
  pages: Page[],
  memory: AgentMemory,
  blocks: Block[] = [],
): RouteDecision {
  const normalized = normalizeText(text)

  const explicit = pages
    .map((page) => ({ page, key: normalizeText(page.title) }))
    .filter(({ key }) => key.length >= 3 && normalized.includes(key))
    .sort((a, b) => b.key.length - a.key.length)[0]
  if (explicit) return { page: explicit.page, reason: 'você citou esse espaço no pedido' }

  for (const route of memory.routes) {
    if (!route.keywords.some((keyword) => normalized.includes(normalizeText(keyword)))) continue
    const page = pages.find((entry) => entry.id === route.pageId)
    if (page) return { page, reason: `você combinou que isso fica em ${page.title}` }
  }

  const byTheme = pages
    .map((page) => ({ page, key: normalizeText(page.title) }))
    .filter(({ key }) => key.length >= 4 && normalized.includes(key))
    .sort((a, b) => b.key.length - a.key.length)[0]
  if (byTheme) return { page: byTheme.page, reason: `o tema combina com o espaço ${byTheme.page.title}` }

  const taskPage = pages.find((page) => /taref|afazer|task/.test(normalizeText(page.title)))
  if (taskPage) return { page: taskPage, reason: 'é o espaço destinado a tarefas' }

  const written = writtenPages(pages, blocks)[0]
  if (written) return { page: written, reason: 'é um espaço onde você já escreveu' }

  if (pages[0]) return { page: pages[0], reason: 'é o primeiro espaço disponível' }
  return { page: undefined, reason: 'ainda não existe um espaço no workspace' }
}

/** Reconhece “relatórios vão em Trabalho” / “sempre coloque X em Y”. */
export function parseRouteRule(text: string): { keywords: string[]; pageTitle: string } | null {
  const value = normalizeText(text)
  const withVerb = value.match(/^(?:lembre(?:-se)?\s+(?:que|de)?\s*)?(?:sempre\s+)?(?:coloque|colocar|guarde|guardar|ponha|ponho)?\s*(.+?)\s+(?:vai|vao|ficam?|deve ir)\s+(?:em|na|no)\s+(.+)$/)
  const direct = value.match(/^(?:lembre(?:-se)?\s+(?:que|de)?\s*)?(?:sempre\s+)?(?:coloque|colocar|guarde|guardar|ponha)\s+(.+?)\s+(?:em|na|no)\s+(.+)$/)
  const match = withVerb ?? direct
  if (!match) return null
  const keywords = tidy(match[1]).split(/\s*(?:,|\be\b)\s*/).map((word) => word.trim()).filter((word) => word.length >= 2).slice(0, 8)
  const pageTitle = tidy(match[2])
  if (!keywords.length || !pageTitle) return null
  return { keywords, pageTitle }
}

/** Reconhece “meu expediente é das 9 às 18”. */
export function isWindowRule(text: string): boolean {
  return /\b(expediente|horario de trabalho|disponivel|estou livre|atendimento)\b/.test(normalizeText(text))
}

export function findPageByTitle(pages: Page[], title: string): Page | undefined {
  const key = normalizeText(title)
  return pages.find((page) => normalizeText(page.title) === key)
    ?? pages.find((page) => normalizeText(page.title).includes(key) && key.length >= 3)
}

export function formatMemory(memory: AgentMemory, pages: Page[]): string {
  const lines: string[] = ['Guardo estas coisas neste navegador:']
  if (memory.facts.length) {
    lines.push('• Lembretes:')
    for (const fact of memory.facts.slice(0, 12)) lines.push(`  - ${fact.text}`)
  }
  if (memory.routes.length) {
    lines.push('• Onde vai cada coisa:')
    for (const route of memory.routes.slice(0, 12)) {
      const page = pages.find((entry) => entry.id === route.pageId)
      lines.push(`  - ${route.keywords.join(', ')} → ${page ? page.title : 'espaço removido'}`)
    }
  }
  lines.push(`• Horários considerados: ${workWindow(memory).start} às ${workWindow(memory).end}.`)
  lines.push(`• Estilo de conversa: ${agentToneLabel(agentTone(memory))}.`)
  if (memory.facts.length + memory.routes.length === 0) {
    lines.push('• Nada especial ainda. Diga “lembre que…” ou “relatórios vão em Trabalho”.')
  }
  return lines.join('\n')
}
