/**
 * Proxy de IA do Personal OS e OAuth do Spotify.
 *
 * As credenciais ficam apenas nas variáveis deste servidor. O navegador
 * envia só as mensagens da conversa e recebe `{ content }`; no fluxo do
 * Spotify recebe apenas estado da reprodução e respostas de comando.
 * Nenhuma credencial é devolvida ao cliente.
 */
import { allowedOriginCorsHeaders, handleSpotify } from './spotify'

interface Env {
  GROQ_API_KEY: string
  AI_MODEL?: string
  AI_BASE_URL?: string
  ALLOWED_ORIGIN?: string
  SPOTIFY_CLIENT_ID?: string
  SPOTIFY_CLIENT_SECRET?: string
  SPOTIFY_REDIRECT_URI?: string
  SPOTIFY_COOKIE_SECRET?: string
}

type Role = 'system' | 'user' | 'assistant'

interface ChatMessage {
  role: Role
  content: string
}

const DEFAULT_MODEL = 'openai/gpt-oss-20b'
const DEFAULT_UPSTREAM_URL = 'https://api.groq.com/openai/v1/chat/completions'
const MAX_MESSAGES = 12
const MAX_CONTENT_CHARS = 8000
const MAX_TOTAL_CHARS = 24000
const TIMEOUT_MS = 25000

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/**
 * CORS do chat. Usa a mesma regra dos endpoints do Spotify: origem liberada
 * recebe credenciais, origem não liberada recebe `null` sem credenciais e
 * nunca é usado `Access-Control-Allow-Origin: *`.
 */
function corsHeaders(origin: string | null, env: Env): Record<string, string> {
  return allowedOriginCorsHeaders(origin, env)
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
    const url = new URL(request.url)
    if (url.pathname === '/api/spotify' || url.pathname.startsWith('/api/spotify/')) {
      return handleSpotify(request, env, url)
    }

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

    const apiKey = (env.GROQ_API_KEY ?? '').trim()
    if (!apiKey) {
      return json({ error: 'A Personal AI ainda não está configurada neste serviço.' }, 503, headers)
    }
    if (apiKey.length < 20 || !/^gsk_[A-Za-z0-9_-]+$/.test(apiKey)) {
      return json({ error: 'A chave da Personal AI foi cadastrada com um valor inválido. Cadastre o segredo novamente.' }, 503, headers)
    }
    const model = (env.AI_MODEL ?? DEFAULT_MODEL).trim() || DEFAULT_MODEL
    const upstream = (env.AI_BASE_URL ?? DEFAULT_UPSTREAM_URL).trim() || DEFAULT_UPSTREAM_URL
    const upstreamUrl = /^https:\/\//.test(upstream) ? upstream : DEFAULT_UPSTREAM_URL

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
          max_completion_tokens: 700,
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
