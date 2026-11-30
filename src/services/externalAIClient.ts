import type { AgentReply } from '../lib/agent'
import { buildExternalMessages, parseExternalReply } from '../lib/externalAgent'
import type { AIRequest, AIStatus } from './aiTypes'

/** URL pública do proxy; a chave fica somente no servidor. */
const DEFAULT_PROXY_URL = '/api/chat'
export const AI_PROXY_URL = (import.meta.env.VITE_AI_PROXY_URL || DEFAULT_PROXY_URL).trim()
const TIMEOUT_MS = 25000

class ProxyError extends Error {
  constructor(message: string, readonly status: number) {
    super(message)
  }
}

export function proxyStatus(): AIStatus {
  return {
    available: true,
    reason: 'Posso organizar seus módulos, criar presets e controlar o Spotify quando a conta estiver conectada.',
  }
}

function statusMessage(status: number): string {
  if (status === 400) return 'Não consegui entender o pedido enviado. Tente reformular em uma frase mais curta.'
  if (status === 401 || status === 403) return 'A Personal AI não está disponível no momento. Tente novamente em instantes.'
  if (status === 408 || status === 504) return 'A resposta demorou demais. Tente novamente.'
  if (status === 429) return 'Muitas mensagens ao mesmo tempo. Espere um pouco e tente de novo.'
  if (status >= 500) return 'A Personal AI está indisponível no momento. Tente novamente em instantes.'
  return 'Não foi possível falar com a Personal AI agora. Tente novamente.'
}

export function safeProxyError(error: unknown): Error {
  if (error instanceof ProxyError) return new Error(error.message || statusMessage(error.status))
  if (error instanceof DOMException && (error.name === 'AbortError' || error.name === 'TimeoutError')) {
    return new Error('A resposta demorou demais. Tente novamente.')
  }
  if (error instanceof SyntaxError) {
    return new Error('A IA respondeu em um formato inesperado. Tente novamente.')
  }
  if (error instanceof TypeError) {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return new Error('Você parece estar offline. Verifique sua internet e tente novamente.')
    }
    return new Error('Sem conexão com a Personal AI. Verifique sua internet e tente novamente.')
  }
  return new Error('Não foi possível falar com a Personal AI agora. Tente novamente.')
}

function timedSignal(signal?: AbortSignal): { signal: AbortSignal; cleanup: () => void } {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)
  const onAbort = () => controller.abort(signal?.reason)
  signal?.addEventListener('abort', onAbort, { once: true })
  return {
    signal: controller.signal,
    cleanup: () => {
      clearTimeout(timer)
      signal?.removeEventListener('abort', onAbort)
    },
  }
}

async function readError(response: Response): Promise<ProxyError> {
  let message = ''
  try {
    const payload: unknown = await response.json()
    if (typeof payload === 'object' && payload !== null) {
      const value = (payload as { error?: unknown }).error
      if (typeof value === 'string') message = value.slice(0, 200)
    }
  } catch {
    // O proxy pode ter falhado antes de escrever JSON; usamos a mensagem padrão.
  }
  return new ProxyError(message || statusMessage(response.status), response.status)
}

/** Chama exclusivamente o proxy do app. Não há chave, modelo ou fallback local. */
export async function askProxyAgent(request: AIRequest, signal?: AbortSignal): Promise<AgentReply> {
  const timeout = timedSignal(signal)
  try {
    const response = await fetch(AI_PROXY_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messages: buildExternalMessages(request) }),
      signal: timeout.signal,
    })

    if (!response.ok) throw await readError(response)

    let payload: unknown
    try {
      payload = await response.json()
    } catch {
      throw new ProxyError('A IA respondeu em um formato inesperado.', 502)
    }

    const content = typeof payload === 'object' && payload !== null
      ? (payload as { content?: unknown }).content
      : null
    if (typeof content !== 'string' || !content.trim()) {
      throw new ProxyError('A IA não devolveu uma resposta. Tente novamente.', 502)
    }
    return parseExternalReply(content)
  } catch (error) {
    throw safeProxyError(error)
  } finally {
    timeout.cleanup()
  }
}
