import type {
  AgendaEntry, AgentMemory, AgentMessage, AgentProposal, Block, Page, RoutinesData,
} from '../types/domain'
import { createId } from './id'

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
