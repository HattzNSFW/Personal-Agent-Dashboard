/**
 * Fluxo OAuth do Spotify com segredos apenas no Worker.
 *
 * O navegador nunca recebe CLIENT_ID, CLIENT_SECRET, access_token nem
 * refresh_token: state e sessão ficam em cookies HttpOnly criptografados
 * com AES-GCM (chave derivada de SPOTIFY_COOKIE_SECRET). O front recebe
 * somente o estado da reprodução e respostas de comando genéricas.
 */

export interface SpotifyEnv {
  ALLOWED_ORIGIN?: string
  SPOTIFY_CLIENT_ID?: string
  SPOTIFY_CLIENT_SECRET?: string
  SPOTIFY_REDIRECT_URI?: string
  SPOTIFY_COOKIE_SECRET?: string
}

interface Session {
  accessToken: string
  refreshToken: string
  expiresAt: number
}

interface OAuthState {
  value: string
  origin: string
  issuedAt: number
}

interface ResolvedSession {
  token: string | null
  setCookie?: string
  clearCookies?: string[]
}

interface PlaybackState {
  playing: boolean
  track: {
    name: string
    artists: string[]
    album: string
    imageUrl: string | null
    durationMs: number
    progressMs: number
    uri: string
    id: string
  } | null
  device: string | null
  volume: number | null
}

const AUTHORIZE_URL = 'https://accounts.spotify.com/authorize'
const TOKEN_URL = 'https://accounts.spotify.com/api/token'
const API_BASE = 'https://api.spotify.com/v1'
const SCOPES = 'user-read-currently-playing user-read-playback-state user-modify-playback-state'

const STATE_COOKIE = 'spotify_oauth_state'
const SESSION_COOKIE = 'spotify_session'
const STATE_MAX_AGE = 10 * 60
const SESSION_MAX_AGE = 30 * 24 * 60 * 60
const REFRESH_SKEW_MS = 120_000
const FETCH_TIMEOUT_MS = 8000
const MAX_QUERY_CHARS = 1024
const MAX_BODY_BYTES = 1024
const MAX_CODE_CHARS = 512
const MAX_SEARCH_QUERY = 100
const MAX_SEARCH_LIMIT = 10
const LOCAL_DEV_ORIGIN = 'http://127.0.0.1:5173'
const ACTIONS = new Set(['play', 'pause', 'next', 'previous', 'playUri', 'volume'])

const EMPTY_PLAYBACK: PlaybackState = { playing: false, track: null, device: null, volume: null }

function clean(value: string | undefined): string {
  return (value ?? '').trim()
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function text(value: unknown, limit = 300): string | null {
  return typeof value === 'string' && value.trim() ? value.trim().slice(0, limit) : null
}

function numberValue(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? Math.floor(value) : 0
}

function json(body: unknown, status: number, headers: Record<string, string>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...headers },
  })
}

function normalizeOrigin(value: string | null | undefined): string | null {
  if (!value || value.length > 256) return null
  try {
    const parsed = new URL(value)
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null
    if (parsed.username || parsed.password) return null
    return parsed.origin
  } catch {
    return null
  }
}

function allowedOrigins(env: SpotifyEnv): Set<string> {
  const origins = new Set<string>()
  for (const item of clean(env.ALLOWED_ORIGIN).split(',')) {
    const origin = normalizeOrigin(item.trim())
    if (origin) origins.add(origin)
  }
  // Origem padrão do Vite, conforme documentada no README do Worker.
  origins.add(LOCAL_DEV_ORIGIN)
  return origins
}

function fallbackOrigin(env: SpotifyEnv): string {
  for (const origin of allowedOrigins(env)) {
    if (origin !== LOCAL_DEV_ORIGIN) return origin
  }
  return LOCAL_DEV_ORIGIN
}

function validRedirectUri(env: SpotifyEnv): boolean {
  const value = clean(env.SPOTIFY_REDIRECT_URI)
  if (!value || value.length > 512) return false
  try {
    const parsed = new URL(value)
    const localHost = parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1'
    return parsed.protocol === 'https:' || (parsed.protocol === 'http:' && localHost)
  } catch {
    return false
  }
}

export function isSpotifyConfigured(env: SpotifyEnv): boolean {
  return Boolean(
    clean(env.SPOTIFY_CLIENT_ID) &&
      clean(env.SPOTIFY_CLIENT_SECRET) &&
      clean(env.SPOTIFY_COOKIE_SECRET) &&
      validRedirectUri(env),
  )
}

/**
 * CORS compartilhado por /api/chat e /api/spotify/*.
 *
 * Credenciais só são anunciadas quando a origem está explicitamente liberada:
 * `Access-Control-Allow-Origin: *` nunca é usado (inválido com credenciais).
 * Origens não liberadas recebem `null` e nenhum header de credenciais.
 * A sessão do Spotify usa SameSite=None porque o front está em outra origem;
 * o state usa Lax porque volta como navegação de topo após o consentimento.
 */
export function allowedOriginCorsHeaders(originHeader: string | null, env: SpotifyEnv): Record<string, string> {
  const requested = normalizeOrigin(originHeader)
  const isAllowed = requested !== null && allowedOrigins(env).has(requested)
  return {
    'Access-Control-Allow-Origin': isAllowed && requested ? requested : 'null',
    ...(isAllowed ? { 'Access-Control-Allow-Credentials': 'true' } : {}),
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'content-type',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
    'Cache-Control': 'no-store',
  }
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function fromBase64Url(value: string): Uint8Array {
  const base64 = value.replace(/-/g, '+').replace(/_/g, '/')
  const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4)
  const binary = atob(padded)
  const bytes = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index)
  return bytes
}

function base64(value: string): string {
  const bytes = new TextEncoder().encode(value)
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary)
}

async function cookieKey(secret: string): Promise<CryptoKey> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(secret))
  return crypto.subtle.importKey('raw', digest, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt'])
}

async function encrypt(secret: string, payload: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const key = await cookieKey(secret)
  const encrypted = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(payload))
  return `v1.${toBase64Url(iv)}.${toBase64Url(new Uint8Array(encrypted))}`
}

async function decrypt(secret: string, value: string | undefined): Promise<string | null> {
  if (!value) return null
  const parts = value.split('.')
  if (parts.length !== 3 || parts[0] !== 'v1' || !parts[1] || !parts[2]) return null
  try {
    const iv = fromBase64Url(parts[1])
    const data = fromBase64Url(parts[2])
    if (iv.length !== 12 || data.length === 0) return null
    const key = await cookieKey(secret)
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, data)
    return new TextDecoder().decode(plain)
  } catch {
    return null
  }
}

function readCookies(header: string | null): Record<string, string> {
  const cookies: Record<string, string> = {}
  if (!header) return cookies
  for (const part of header.split(';')) {
    const separator = part.indexOf('=')
    if (separator < 0) continue
    const name = part.slice(0, separator).trim()
    const value = part.slice(separator + 1).trim()
    if (name && !Object.prototype.hasOwnProperty.call(cookies, name)) cookies[name] = value
  }
  return cookies
}

function cookieHeader(name: string, value: string, maxAge: number, sameSite: 'Lax' | 'None'): string {
  return `${name}=${value}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=${sameSite}`
}

function clearStateCookie(): string {
  return cookieHeader(STATE_COOKIE, '', 0, 'Lax')
}

function clearSessionCookies(): string[] {
  return [
    cookieHeader(SESSION_COOKIE, '', 0, 'None'),
    cookieHeader(STATE_COOKIE, '', 0, 'Lax'),
  ]
}

function parseSession(raw: string | null): Session | null {
  if (!raw) return null
  try {
    const value: unknown = JSON.parse(raw)
    if (!isRecord(value)) return null
    const { accessToken, refreshToken, expiresAt } = value
    if (typeof accessToken !== 'string' || !accessToken || accessToken.length > 2048) return null
    if (typeof refreshToken !== 'string' || !refreshToken || refreshToken.length > 2048) return null
    if (typeof expiresAt !== 'number' || !Number.isFinite(expiresAt) || expiresAt <= 0) return null
    return { accessToken, refreshToken, expiresAt }
  } catch {
    return null
  }
}

function parseState(raw: string | null): OAuthState | null {
  if (!raw) return null
  try {
    const value: unknown = JSON.parse(raw)
    if (!isRecord(value)) return null
    const { state, origin, issuedAt } = value
    if (typeof state !== 'string' || !state || state.length > 128) return null
    if (typeof issuedAt !== 'number' || !Number.isFinite(issuedAt)) return null
    const age = Date.now() - issuedAt
    if (age < -60_000 || age > STATE_MAX_AGE * 1000) return null
    const normalized = normalizeOrigin(typeof origin === 'string' ? origin : null)
    if (!normalized) return null
    return { value: state, origin: normalized, issuedAt }
  } catch {
    return null
  }
}

async function readSession(env: SpotifyEnv, cookieHeaderValue: string | null): Promise<Session | null> {
  const secret = clean(env.SPOTIFY_COOKIE_SECRET)
  if (!secret) return null
  const cookies = readCookies(cookieHeaderValue)
  return parseSession(await decrypt(secret, cookies[SESSION_COOKIE]))
}

async function readState(env: SpotifyEnv, cookieHeaderValue: string | null): Promise<OAuthState | null> {
  const secret = clean(env.SPOTIFY_COOKIE_SECRET)
  if (!secret) return null
  const cookies = readCookies(cookieHeaderValue)
  return parseState(await decrypt(secret, cookies[STATE_COOKIE]))
}

async function writeSessionCookie(env: SpotifyEnv, session: Session): Promise<string> {
  const secret = clean(env.SPOTIFY_COOKIE_SECRET)
  const encrypted = await encrypt(secret, JSON.stringify(session))
  return cookieHeader(SESSION_COOKIE, encrypted, SESSION_MAX_AGE, 'None')
}

async function writeStateCookie(env: SpotifyEnv, state: OAuthState): Promise<string> {
  const secret = clean(env.SPOTIFY_COOKIE_SECRET)
  const encrypted = await encrypt(secret, JSON.stringify(state))
  return cookieHeader(STATE_COOKIE, encrypted, STATE_MAX_AGE, 'Lax')
}

async function timedFetch(url: string, init: RequestInit): Promise<Response> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS)
  try {
    return await fetch(url, { ...init, signal: controller.signal })
  } finally {
    clearTimeout(timer)
  }
}

async function parseTokenResponse(response: Response, previousRefreshToken?: string): Promise<Session | null> {
  if (!response.ok) return null
  try {
    const payload: unknown = await response.json()
    if (!isRecord(payload)) return null
    const accessToken = payload.access_token
    const expiresIn = payload.expires_in
    const refreshToken = payload.refresh_token ?? previousRefreshToken
    if (typeof accessToken !== 'string' || !accessToken || accessToken.length > 2048) return null
    if (typeof refreshToken !== 'string' || !refreshToken || refreshToken.length > 2048) return null
    if (typeof expiresIn !== 'number' || !Number.isFinite(expiresIn) || expiresIn <= 0) return null
    return { accessToken, refreshToken, expiresAt: Date.now() + Math.min(expiresIn, 604800) * 1000 }
  } catch {
    return null
  }
}

function tokenHeaders(env: SpotifyEnv): Record<string, string> {
  const credentials = `${clean(env.SPOTIFY_CLIENT_ID)}:${clean(env.SPOTIFY_CLIENT_SECRET)}`
  return {
    Authorization: `Basic ${base64(credentials)}`,
    'Content-Type': 'application/x-www-form-urlencoded',
    Accept: 'application/json',
  }
}

async function exchangeCode(env: SpotifyEnv, code: string): Promise<Session | null> {
  if (!isSpotifyConfigured(env) || code.length > MAX_CODE_CHARS || !/^[A-Za-z0-9_-]+$/.test(code)) return null
  try {
    const body = new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      redirect_uri: clean(env.SPOTIFY_REDIRECT_URI),
    })
    const response = await timedFetch(TOKEN_URL, {
      method: 'POST',
      headers: tokenHeaders(env),
      body: body.toString(),
    })
    return await parseTokenResponse(response)
  } catch {
    return null
  }
}

async function refreshToken(env: SpotifyEnv, session: Session): Promise<Session | null> {
  try {
    const body = new URLSearchParams({
      grant_type: 'refresh_token',
      refresh_token: session.refreshToken,
    })
    const response = await timedFetch(TOKEN_URL, {
      method: 'POST',
      headers: tokenHeaders(env),
      body: body.toString(),
    })
    return await parseTokenResponse(response, session.refreshToken)
  } catch {
    return null
  }
}

/**
 * Renovação proativa: nunca repetimos uma chamada à Web API depois de um
 * erro, para não duplicar comandos de reprodução.
 */
async function resolveSession(env: SpotifyEnv, cookieHeaderValue: string | null): Promise<ResolvedSession> {
  const session = await readSession(env, cookieHeaderValue)
  if (!session) return { token: null }
  if (session.expiresAt > Date.now() + REFRESH_SKEW_MS) return { token: session.accessToken }
  const renewed = await refreshToken(env, session)
  if (!renewed) return { token: null, clearCookies: clearSessionCookies() }
  return { token: renewed.accessToken, setCookie: await writeSessionCookie(env, renewed) }
}

function applySession(response: Response, resolved: ResolvedSession): Response {
  if (resolved.clearCookies) {
    for (const cookie of resolved.clearCookies) response.headers.append('Set-Cookie', cookie)
  } else if (resolved.setCookie) {
    response.headers.append('Set-Cookie', resolved.setCookie)
  }
  return response
}

function redirect(origin: string, status: 'connected' | 'error', headers: Record<string, string>): Response {
  const target = new URL(origin)
  target.searchParams.set('spotify', status)
  return new Response(null, { status: 302, headers: { Location: target.toString(), ...headers } })
}

function methodNotAllowed(headers: Record<string, string>): Response {
  return json({ error: 'method_not_allowed' }, 405, headers)
}

function notConfigured(headers: Record<string, string>): Response {
  return json({ error: 'not_configured' }, 503, headers)
}

function notConnected(resolved: ResolvedSession, headers: Record<string, string>): Response {
  return applySession(json({ error: 'not_connected' }, 401, headers), resolved)
}

async function readJsonBody(request: Request): Promise<{ value: unknown } | { error: string }> {
  const declared = request.headers.get('Content-Length')
  if (declared && /^\d+$/.test(declared) && Number(declared) > MAX_BODY_BYTES) return { error: 'too_large' }
  let raw: string
  try {
    raw = await request.text()
  } catch {
    return { error: 'invalid' }
  }
  if (raw.length > MAX_BODY_BYTES || new TextEncoder().encode(raw).length > MAX_BODY_BYTES) {
    return { error: 'too_large' }
  }
  try {
    return { value: JSON.parse(raw) as unknown }
  } catch {
    return { error: 'invalid' }
  }
}

function imageUrl(album: unknown): string | null {
  if (!isRecord(album) || !Array.isArray(album.images)) return null
  for (const image of album.images) {
    if (!isRecord(image) || typeof image.url !== 'string' || image.url.length > 2048) continue
    try {
      if (new URL(image.url).protocol === 'https:') return image.url
    } catch {
      // Ignora arte inválida.
    }
  }
  return null
}

function mapPlayback(payload: unknown): PlaybackState {
  if (!isRecord(payload)) return EMPTY_PLAYBACK
  const item = isRecord(payload.item) ? payload.item : null
  const album = item ? item.album : null
  const track = item
    ? {
        name: text(item.name) ?? '',
        artists: Array.isArray(item.artists)
          ? item.artists
              .map((artist) => (isRecord(artist) ? text(artist.name) : null))
              .filter((artist): artist is string => artist !== null)
              .slice(0, 10)
          : [],
        album: isRecord(album) ? text(album.name) ?? '' : '',
        imageUrl: imageUrl(album),
        durationMs: numberValue(item.duration_ms),
        progressMs: numberValue(payload.progress_ms),
        uri: text(item.uri, 200) ?? '',
        id: text(item.id, 200) ?? '',
      }
    : null
  const rawDevice = isRecord(payload.device) ? payload.device : null
  const device = rawDevice ? text(rawDevice.name) : null
  const rawVolume = rawDevice?.volume_percent
  const volume = typeof rawVolume === 'number' && Number.isFinite(rawVolume)
    ? Math.min(100, Math.max(0, Math.floor(rawVolume)))
    : null
  return { playing: track !== null && payload.is_playing === true, track, device, volume }
}

function validSpotifyUri(uri: string): boolean {
  return /^spotify:(track|album|playlist):[A-Za-z0-9]{22}$/.test(uri)
}

async function handleStatus(request: Request, env: SpotifyEnv, headers: Record<string, string>): Promise<Response> {
  if (request.method !== 'GET') return methodNotAllowed(headers)
  const configured = isSpotifyConfigured(env)
  const session = configured ? await readSession(env, request.headers.get('Cookie')) : null
  const connected = Boolean(session && session.refreshToken)
  return json(
    {
      configured,
      connected,
      // Apenas uma dica para a UI: comandos exigem conta Premium e dispositivo ativo.
      ...(connected ? { premiumHint: true } : {}),
    },
    200,
    headers,
  )
}

async function handleLogin(request: Request, env: SpotifyEnv, url: URL, headers: Record<string, string>): Promise<Response> {
  if (request.method !== 'GET') return methodNotAllowed(headers)
  if (!isSpotifyConfigured(env)) return notConfigured(headers)

  const origin = normalizeOrigin(url.searchParams.get('origin'))
  if (!origin || !allowedOrigins(env).has(origin)) {
    return json({ error: 'invalid_origin' }, 400, headers)
  }

  const value = toBase64Url(crypto.getRandomValues(new Uint8Array(32)))
  const state = await writeStateCookie(env, { value, origin, issuedAt: Date.now() })
  const authorize = new URL(AUTHORIZE_URL)
  authorize.searchParams.set('response_type', 'code')
  authorize.searchParams.set('client_id', clean(env.SPOTIFY_CLIENT_ID))
  authorize.searchParams.set('scope', SCOPES)
  authorize.searchParams.set('redirect_uri', clean(env.SPOTIFY_REDIRECT_URI))
  authorize.searchParams.set('state', value)

  return new Response(null, {
    status: 302,
    headers: {
      Location: authorize.toString(),
      'Set-Cookie': state,
      ...headers,
    },
  })
}

async function handleCallback(request: Request, env: SpotifyEnv, url: URL, headers: Record<string, string>): Promise<Response> {
  if (request.method !== 'GET') return methodNotAllowed(headers)

  const cookieHeaderValue = request.headers.get('Cookie')
  const state = await readState(env, cookieHeaderValue)
  const fail = (target: string | null): Response => {
    const response = redirect(target ?? fallbackOrigin(env), 'error', headers)
    response.headers.append('Set-Cookie', clearStateCookie())
    return response
  }

  if (!state) return fail(null)

  const code = url.searchParams.get('code')
  if (
    url.searchParams.has('error') ||
    !code ||
    code.length > MAX_CODE_CHARS ||
    !/^[A-Za-z0-9_-]+$/.test(code) ||
    url.searchParams.get('state') !== state.value ||
    !allowedOrigins(env).has(state.origin)
  ) {
    return fail(state.origin)
  }

  const session = await exchangeCode(env, code)
  if (!session) return fail(state.origin)

  const response = redirect(state.origin, 'connected', headers)
  response.headers.append('Set-Cookie', await writeSessionCookie(env, session))
  response.headers.append('Set-Cookie', clearStateCookie())
  return response
}

async function handlePlayerState(request: Request, env: SpotifyEnv, headers: Record<string, string>): Promise<Response> {
  if (request.method !== 'GET') return methodNotAllowed(headers)
  if (!isSpotifyConfigured(env)) return notConfigured(headers)

  const resolved = await resolveSession(env, request.headers.get('Cookie'))
  if (!resolved.token) return notConnected(resolved, headers)

  let response: Response
  try {
    response = await timedFetch(`${API_BASE}/me/player`, {
      headers: { Authorization: `Bearer ${resolved.token}`, Accept: 'application/json' },
    })
  } catch {
    return applySession(json({ error: 'failed' }, 502, headers), resolved)
  }

  if (response.status === 401 || response.status === 403) return notConnected(resolved, headers)
  if (response.status === 204) return applySession(json(EMPTY_PLAYBACK, 200, headers), resolved)
  if (!response.ok) return applySession(json({ error: 'failed' }, 502, headers), resolved)

  try {
    return applySession(json(mapPlayback(await response.json()), 200, headers), resolved)
  } catch {
    return applySession(json({ error: 'failed' }, 502, headers), resolved)
  }
}

async function handlePlayerCommand(request: Request, env: SpotifyEnv, headers: Record<string, string>): Promise<Response> {
  if (request.method !== 'POST') return methodNotAllowed(headers)
  if (!isSpotifyConfigured(env)) return notConfigured(headers)

  const body = await readJsonBody(request)
  if (!('value' in body)) return json({ error: 'invalid_request' }, 400, headers)
  if (!isRecord(body.value)) return json({ error: 'invalid_request' }, 400, headers)

  const action = body.value.action
  const uri = body.value.uri
  const volume = body.value.volume
  if (typeof action !== 'string' || !ACTIONS.has(action)) return json({ error: 'invalid_request' }, 400, headers)
  if (action === 'volume' && (typeof volume !== 'number' || !Number.isInteger(volume) || volume < 0 || volume > 100)) {
    return json({ error: 'invalid_request' }, 400, headers)
  }
  if (uri !== undefined && (typeof uri !== 'string' || uri.length > 200)) {
    return json({ error: 'invalid_request' }, 400, headers)
  }
  if (action === 'playUri' && (typeof uri !== 'string' || !validSpotifyUri(uri))) {
    return json({ error: 'invalid_request' }, 400, headers)
  }

  const resolved = await resolveSession(env, request.headers.get('Cookie'))
  if (!resolved.token) return notConnected(resolved, headers)

  const auth = { Authorization: `Bearer ${resolved.token}`, Accept: 'application/json' }
  let endpoint: string
  let method: string
  let upstreamBody: string | undefined

  switch (action) {
    case 'play':
      endpoint = `${API_BASE}/me/player/play`
      method = 'PUT'
      break
    case 'pause':
      endpoint = `${API_BASE}/me/player/pause`
      method = 'PUT'
      break
    case 'next':
      endpoint = `${API_BASE}/me/player/next`
      method = 'POST'
      break
    case 'previous':
      endpoint = `${API_BASE}/me/player/previous`
      method = 'POST'
      break
    case 'volume':
      endpoint = `${API_BASE}/me/player/volume?volume_percent=${volume as number}`
      method = 'PUT'
      break
    default: {
      const playUri = uri as string
      const kind = playUri.split(':')[1]
      endpoint = `${API_BASE}/me/player/play`
      method = 'PUT'
      upstreamBody = JSON.stringify(
        kind === 'track' ? { uris: [playUri] } : { context_uri: playUri },
      )
      break
    }
  }

  const fetchHeaders: Record<string, string> = { ...auth }
  if (upstreamBody) fetchHeaders['Content-Type'] = 'application/json'

  let response: Response
  try {
    response = await timedFetch(endpoint, { method, headers: fetchHeaders, body: upstreamBody })
  } catch {
    return applySession(json({ error: 'failed' }, 502, headers), resolved)
  }

  if (response.ok) return applySession(json({ ok: true }, 200, headers), resolved)
  if (response.status === 401 || response.status === 403) {
    return applySession(json({ error: 'unauthorized' }, 401, headers), resolved)
  }
  if (response.status === 404) {
    let reason = ''
    try {
      reason = await response.text()
    } catch {
      reason = ''
    }
    if (reason.length <= 2048 && /NO_ACTIVE_DEVICE|device not found/i.test(reason)) {
      return applySession(json({ error: 'no_active_device' }, 409, headers), resolved)
    }
  }
  return applySession(json({ error: 'failed' }, 502, headers), resolved)
}

async function handleLogout(request: Request, headers: Record<string, string>): Promise<Response> {
  if (request.method !== 'POST') return methodNotAllowed(headers)
  const response = json({ ok: true }, 200, headers)
  for (const cookie of clearSessionCookies()) response.headers.append('Set-Cookie', cookie)
  return response
}

async function handleSearch(request: Request, env: SpotifyEnv, url: URL, headers: Record<string, string>): Promise<Response> {
  if (request.method !== 'GET') return methodNotAllowed(headers)
  if (!isSpotifyConfigured(env)) return notConfigured(headers)

  const query = (url.searchParams.get('q') ?? '').trim()
  if (!query || query.length > MAX_SEARCH_QUERY) return json({ error: 'invalid_request' }, 400, headers)

  const rawLimit = url.searchParams.get('limit')
  const limit = rawLimit === null ? 5 : Number(rawLimit)
  if (!Number.isInteger(limit) || limit < 1 || limit > MAX_SEARCH_LIMIT) {
    return json({ error: 'invalid_request' }, 400, headers)
  }

  const resolved = await resolveSession(env, request.headers.get('Cookie'))
  if (!resolved.token) return notConnected(resolved, headers)

  const search = new URL(`${API_BASE}/search`)
  search.searchParams.set('q', query)
  search.searchParams.set('type', 'track')
  search.searchParams.set('limit', String(limit))

  let response: Response
  try {
    response = await timedFetch(search.toString(), {
      headers: { Authorization: `Bearer ${resolved.token}`, Accept: 'application/json' },
    })
  } catch {
    return applySession(json({ error: 'failed' }, 502, headers), resolved)
  }

  if (response.status === 401 || response.status === 403) return notConnected(resolved, headers)
  if (!response.ok) return applySession(json({ error: 'failed' }, 502, headers), resolved)

  try {
    const payload: unknown = await response.json()
    const tracks = isRecord(payload) && isRecord(payload.tracks) && Array.isArray(payload.tracks.items)
      ? payload.tracks.items.slice(0, MAX_SEARCH_LIMIT)
      : []
    const items = tracks.map((entry) => {
      const track = isRecord(entry) ? entry : {}
      return {
        name: text(track.name) ?? '',
        artists: Array.isArray(track.artists)
          ? track.artists
              .map((artist) => (isRecord(artist) ? text(artist.name) : null))
              .filter((artist): artist is string => artist !== null)
              .slice(0, 10)
          : [],
        album: isRecord(track.album) ? text(track.album.name) ?? '' : '',
        uri: text(track.uri, 200) ?? '',
        imageUrl: imageUrl(track.album),
      }
    })
    return applySession(json({ items }, 200, headers), resolved)
  } catch {
    return applySession(json({ error: 'failed' }, 502, headers), resolved)
  }
}

export async function handleSpotify(request: Request, env: SpotifyEnv, url: URL): Promise<Response> {
  const headers = allowedOriginCorsHeaders(request.headers.get('Origin'), env)
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers })
  if (url.search.length > MAX_QUERY_CHARS) return json({ error: 'invalid_request' }, 400, headers)

  const path = url.pathname.replace(/\/+$/, '') || '/'
  switch (path) {
    case '/api/spotify/status':
      return handleStatus(request, env, headers)
    case '/api/spotify/login':
      return handleLogin(request, env, url, headers)
    case '/api/spotify/callback':
      return handleCallback(request, env, url, headers)
    case '/api/spotify/me/player':
      return handlePlayerState(request, env, headers)
    case '/api/spotify/player':
      return handlePlayerCommand(request, env, headers)
    case '/api/spotify/logout':
      return handleLogout(request, headers)
    case '/api/spotify/search':
      return handleSearch(request, env, url, headers)
    default:
      return json({ error: 'not_found' }, 404, headers)
  }
}
