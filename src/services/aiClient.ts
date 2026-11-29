import type { Block, Page, SetupAnswers } from '../types/domain'
import type { AgentProposal } from '../lib/agent'
import { createId } from '../lib/id'
import { routineRows } from '../lib/analytics'
import { askProxyAgent, proxyStatus } from './externalAIClient'
import type { AIRequest, AIResponse, AIStatus } from './aiTypes'

export type { AIEngineClient, AIRequest, AIResponse, AIStatus } from './aiTypes'
export type AIProposalKind = AgentProposal['kind']
export type AIProposal = AgentProposal

export async function conversationStatus(): Promise<AIStatus> {
  return proxyStatus()
}

/** Toda conversa passa pelo proxy. Falhas são informadas, nunca respondidas localmente. */
export async function askConversation(request: AIRequest, signal?: AbortSignal): Promise<AIResponse> {
  return askProxyAgent(request, signal)
}

/** Proposta para transformar um gráfico em uma leitura viva das rotinas do espaço. */
export function localChartProposal(
  block: Block,
  pages: Page[],
  blocks: Block[],
  answers: SetupAnswers | null,
): AIProposal | null {
  if (block.type !== 'chart') return null
  const page = pages.find((item) => item.id === block.pageId)
  const scopeLabel = page ? `${page.icon} ${page.title}` : 'este espaço'
  return {
    id: createId('ai-chart'),
    kind: 'update-chart',
    description: `Atualizar “${block.text || 'Gráfico'}” com os checklists concluídos de ${scopeLabel}.`,
    requiresApproval: false,
    payload: {
      blockId: block.id,
      caption: 'routines',
      rows: routineRows(pages, blocks, answers, block.pageId),
      scopeLabel,
      updatedAt: Date.now(),
    },
  }
}
