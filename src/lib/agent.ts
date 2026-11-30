import type {
  AgendaEntry, AgentMemory, AgentMessage, AgentProposal, Block, DatabaseDef, FinanceData, Goal, Habit,
  MediaItem, Page, Preferences, Project, RoutinesData,
} from '../types/domain'
import { createId } from './id'
import type { ViewPresetsData } from './viewPresets'

export type {
  AgentMessage, AgentProposal, AgentProposalKind,
} from '../types/domain'

/** Recorte do workspace enviado à Personal AI. Nada aqui é alterado pela IA. */
export interface AgentContext {
  pages: Page[]
  blocks: Block[]
  routines: RoutinesData
  suggestionCount: number
  agenda?: AgendaEntry[]
  memory?: AgentMemory
  now?: Date
  goals?: Goal[]
  habits?: Habit[]
  projects?: Project[]
  databases?: DatabaseDef[]
  finance?: FinanceData
  media?: MediaItem[]
  /** Preferências relevantes para personalizar respostas (sem segredos). */
  preferences?: Pick<Preferences, 'theme' | 'accent' | 'font'>
  /** Presets salvos no navegador, apenas nomes/configurações de interface. */
  viewPresets?: ViewPresetsData
  /** Estado público da integração com Spotify (nunca tokens). */
  spotify?: { configured?: boolean; connected?: boolean }
}

export interface AgentReply {
  message: string
  proposals: AgentProposal[]
}

export function makeChatMessage(
  role: 'user' | 'agent',
  text: string,
  proposals: AgentProposal[] = [],
): AgentMessage {
  return { id: createId('chat'), role, text, proposals, createdAt: Date.now() }
}

export { normalizeText } from './text'
