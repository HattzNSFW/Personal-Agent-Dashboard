/**
 * Proxy de IA do Personal OS.
 *
 * A chave da API fica apenas nas variáveis deste servidor (OPENAI_API_KEY ou GROQ_API_KEY).
 * O navegador envia só as mensagens da conversa e recebe `{ content }`.
 * Nenhuma credencial é devolvida ao cliente.
 */
interface Env {
  OPENAI_API_KEY?: string
  GROQ_API_KEY?: string
  AI_MODEL?: string
  OPENAI_MODEL?: string
  GROQ_MODEL?: string
  ALLOWED_ORIGIN?: string
}

type Role = 'system' | 'user' | 'assistant'

interface ChatMessage {
  role: Role
  content: string
}

const DEFAULT_OPENAI_MODEL = 'gpt-4.1-mini'
const DEFAULT_GROQ_MODEL = 'openai/gpt-oss-20b'
const OPENAI_UPSTREAM_URL = 'https://api.openai.com/v1/chat/completions'
const GROQ_UPSTREAM_URL = 'https://api.groq.com/openai/v1/chat/completions'
const MAX_MESSAGES = 12
const MAX_CONTENT_CHARS = 8000
const MAX_TOTAL_CHARS = 24000
const TIMEOUT_MS = 25000

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function corsHeaders(origin: string | null, env: Env): Record<string, string> {
  const allowed = (env.ALLOWED_ORIGIN ?? '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean)
  const allowOrigin = !origin
    ? '*'
    : allowed.length === 0 || allowed.includes(origin)
      ? origin
      : 'null'
  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'content-type',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
    'Cache-Control': 'no-store',
  }
}

function json(body: unknown, status: number, headers: Record<string, string>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...headers },
  })
}

function readMessages(body: unknown): ChatMessage[] | null {
  if (!isRecord(body) || !Array.isArray(body.messages)) return null
  const raw = body.messages.slice(-MAX_MESSAGES)
  if (!raw.length || raw.length > MAX_MESSAGES) return null

  const messages: ChatMessage[] = []
  let total = 0
  for (const item of raw) {
    if (!isRecord(item)) return null
    const role = item.role
    const content = item.content
    if (role !== 'system' && role !== 'user' && role !== 'assistant') return null
    if (typeof content !== 'string') return null
    const clean = content.trim()
    if (!clean || clean.length > MAX_CONTENT_CHARS) return null
    total += clean.length
    messages.push({ role, content: clean })
  }
  return total <= MAX_TOTAL_CHARS ? messages : null
}

function upstreamError(status: number): { message: string; code: number } {
  if (status === 429) return { message: 'Muitas mensagens ao mesmo tempo. Espere um pouco e tente de novo.', code: 429 }
  if (status === 401 || status === 403) return { message: 'A Personal AI está indisponível no momento.', code: 503 }
  return { message: 'O serviço de IA não respondeu como esperado.', code: 502 }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const headers = corsHeaders(request.headers.get('Origin'), env)

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers })
    }
    if (request.method !== 'POST') {
      return json({ error: 'Método não permitido.' }, 405, headers)
    }

    let body: unknown
    try {
      body = await request.json()
    } catch {
      return json({ error: 'Não foi possível ler sua mensagem.' }, 400, headers)
    }

    const messages = readMessages(body)
    if (!messages) {
      return json({ error: 'Mensagem inválida ou grande demais. Tente novamente.' }, 400, headers)
    }

    const openaiKey = (env.OPENAI_API_KEY ?? '').trim()
    const groqKey = (env.GROQ_API_KEY ?? '').trim()
    const useGroq = Boolean(groqKey)
    const apiKey = useGroq ? groqKey : openaiKey
    if (!apiKey) {
      return json({ error: 'A Personal AI ainda não está configurada neste serviço.' }, 503, headers)
    }
    const fallbackModel = useGroq ? DEFAULT_GROQ_MODEL : DEFAULT_OPENAI_MODEL
    const configuredModel = useGroq
      ? (env.GROQ_MODEL ?? env.AI_MODEL)
      : (env.OPENAI_MODEL ?? env.AI_MODEL)
    const model = (configuredModel ?? fallbackModel).trim() || fallbackModel
    const upstreamUrl = useGroq ? GROQ_UPSTREAM_URL : OPENAI_UPSTREAM_URL

    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)
    try {
      const response = await fetch(upstreamUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model,
          messages,
          temperature: 0.7,
          max_tokens: 1400,
        }),
        signal: controller.signal,
      })

      if (!response.ok) {
        const mapped = upstreamError(response.status)
        return json({ error: mapped.message }, mapped.code, headers)
      }

      let payload: unknown
      try {
        payload = await response.json()
      } catch {
        return json({ error: 'A IA respondeu em um formato inesperado.' }, 502, headers)
      }

      const content = (() => {
        if (!isRecord(payload) || !Array.isArray(payload.choices)) return null
        const first = payload.choices[0]
        if (!isRecord(first) || !isRecord(first.message)) return null
        return typeof first.message.content === 'string' && first.message.content.trim()
          ? first.message.content.trim()
          : null
      })()

      if (!content) {
        return json({ error: 'A IA não devolveu uma resposta. Tente novamente.' }, 502, headers)
      }
      return json({ content: content.slice(0, 8000) }, 200, headers)
    } catch (error) {
      const timedOut = error instanceof Error && error.name === 'AbortError'
      return json(
        { error: timedOut ? 'A resposta demorou demais. Tente novamente.' : 'Não foi possível falar com a IA agora.' },
        timedOut ? 504 : 502,
        headers,
      )
    } finally {
      clearTimeout(timer)
    }
  },
}
