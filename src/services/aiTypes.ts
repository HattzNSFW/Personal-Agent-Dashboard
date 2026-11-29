import type { AgentHistoryEntry } from '../lib/externalAgent'
import type { AgentContext, AgentReply } from '../lib/agent'

export interface AIRequest {
  prompt: string
  context?: AgentContext
  history?: AgentHistoryEntry[]
}

export interface AIStatus {
  available: boolean
  reason?: string
}

export interface AIEngineClient {
  status(): Promise<AIStatus>
  ask(request: AIRequest, signal?: AbortSignal): Promise<AgentReply>
}

export type AIResponse = AgentReply
