const CLIENT_ID_KEY = 'personal-os.spotify.client-id'
const REFRESH_TOKEN_KEY = 'personal-os.spotify.refresh-token'
const ACCESS_TOKEN_KEY = 'personal-os.spotify.access-token'
const EXPIRES_AT_KEY = 'personal-os.spotify.expires-at'
const VERIFIER_KEY = 'personal-os.spotify.pkce-verifier'
const STATE_KEY = 'personal-os.spotify.oauth-state'

const SCOPES = [
  'user-read-currently-playing',
  'user-read-playback-state',
  'user-modify-playback-state',
  'user-read-private',
  'playlist-read-private',
  'playlist-read-collaborative',
  'user-library-read',
].join(' ')

export interface SpotifyTrack {
  id: string
  name: string
  uri: string
  duration_ms?: number
  artists?: Array<{ name: string }>
  album?: { name?: string; images?: Array<{ url: string; width?: number; height?: number }> }
}

export interface SpotifyPlayback {
  is_playing: boolean
  progress_ms: number
  item: SpotifyTrack | null
  device?: { id: string | null; name: string; type: string; is_active: boolean } | null
}

interface SpotifyTokenResponse {
  access_token: string
  token_type: string
  expires_in: number
  refresh_token?: string
  scope?: string
}

const spotifyApi = 'https://api.spotify.com/v1'
const authUrl = 'https://accounts.spotify.com/authorize'
const tokenUrl = 'https://accounts.spotify.com/api/token'

function randomString(length: number): string {
  const bytes = crypto.getRandomValues(new Uint8Array(length))
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
}

function base64Url(bytes: ArrayBuffer): string {
  const binary = String.fromCharCode(...new Uint8Array(bytes))
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '')
}

async function createChallenge(verifier: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))
  return base64Url(digest)
}

export function spotifyClientId(): string {
  return localStorage.getItem(CLIENT_ID_KEY) ?? ''
}

export function saveSpotifyClientId(value: string): void {
  localStorage.setItem(CLIENT_ID_KEY, value.trim())
}

export function spotifyConnected(): boolean {
  return Boolean(localStorage.getItem(REFRESH_TOKEN_KEY) || sessionStorage.getItem(ACCESS_TOKEN_KEY))
}

export function disconnectSpotify(): void {
  localStorage.removeItem(REFRESH_TOKEN_KEY)
  sessionStorage.removeItem(ACCESS_TOKEN_KEY)
  sessionStorage.removeItem(EXPIRES_AT_KEY)
  sessionStorage.removeItem(VERIFIER_KEY)
  sessionStorage.removeItem(STATE_KEY)
}

export async function connectSpotify(): Promise<void> {
  const clientId = spotifyClientId()
  if (!clientId) throw new Error('Informe o Client ID do Spotify antes de conectar.')
  const verifier = randomString(48)
  const state = randomString(16)
  sessionStorage.setItem(VERIFIER_KEY, verifier)
  sessionStorage.setItem(STATE_KEY, state)
  const challenge = await createChallenge(verifier)
  const redirectUri = `${window.location.origin}${window.location.pathname}`
  const params = new URLSearchParams({
    client_id: clientId,
    response_type: 'code',
    redirect_uri: redirectUri,
    code_challenge_method: 'S256',
    code_challenge: challenge,
    state,
    scope: SCOPES,
  })
  window.location.assign(`${authUrl}?${params.toString()}`)
}

async function saveToken(token: SpotifyTokenResponse): Promise<void> {
  sessionStorage.setItem(ACCESS_TOKEN_KEY, token.access_token)
  sessionStorage.setItem(EXPIRES_AT_KEY, String(Date.now() + token.expires_in * 1000 - 60_000))
  if (token.refresh_token) localStorage.setItem(REFRESH_TOKEN_KEY, token.refresh_token)
}

async function exchangeToken(params: URLSearchParams): Promise<SpotifyTokenResponse> {
  const response = await fetch(tokenUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: params.toString(),
  })
  const payload = await response.json() as SpotifyTokenResponse & { error_description?: string }
  if (!response.ok) throw new Error(payload.error_description || 'Não foi possível autenticar com o Spotify.')
  return payload
}

export async function finishSpotifyAuth(): Promise<boolean> {
  const url = new URL(window.location.href)
  const code = url.searchParams.get('code')
  const error = url.searchParams.get('error')
  if (!code && !error) return false
  const returnedState = url.searchParams.get('state')
  const expectedState = sessionStorage.getItem(STATE_KEY)
  const verifier = sessionStorage.getItem(VERIFIER_KEY)
  window.history.replaceState({}, document.title, `${url.origin}${url.pathname}${url.hash}`)
  sessionStorage.removeItem(STATE_KEY)
  sessionStorage.removeItem(VERIFIER_KEY)
  if (error) throw new Error('A conexão com o Spotify foi cancelada.')
  if (!code) throw new Error('O Spotify não devolveu o código de autorização.')
  if (!returnedState || returnedState !== expectedState || !verifier) {
    throw new Error('A validação de segurança do Spotify falhou. Tente conectar novamente.')
  }
  const clientId = spotifyClientId()
  const redirectUri = `${window.location.origin}${window.location.pathname}`
  const token = await exchangeToken(new URLSearchParams({
    client_id: clientId,
    grant_type: 'authorization_code',
    code,
    redirect_uri: redirectUri,
    code_verifier: verifier,
  }))
  await saveToken(token)
  return true
}

async function accessToken(): Promise<string> {
  const token = sessionStorage.getItem(ACCESS_TOKEN_KEY)
  const expiresAt = Number(sessionStorage.getItem(EXPIRES_AT_KEY) ?? 0)
  if (token && Date.now() < expiresAt) return token

  const refreshToken = localStorage.getItem(REFRESH_TOKEN_KEY)
  const clientId = spotifyClientId()
  if (!refreshToken || !clientId) throw new Error('Conecte sua conta do Spotify para continuar.')
  const refreshed = await exchangeToken(new URLSearchParams({
    client_id: clientId,
    grant_type: 'refresh_token',
    refresh_token: refreshToken,
  }))
  await saveToken(refreshed)
  return refreshed.access_token
}

async function spotifyRequest<T>(path: string, init: RequestInit = {}): Promise<T | null> {
  const token = await accessToken()
  const response = await fetch(`${spotifyApi}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      ...init.headers,
    },
  })
  if (response.status === 204) return null
  if (response.status === 401) {
    disconnectSpotify()
    throw new Error('Sua sessão do Spotify expirou. Conecte novamente.')
  }
  if (!response.ok) {
    if (response.status === 403) throw new Error('O Spotify não permite esse controle neste dispositivo ou plano.')
    if (response.status === 404) throw new Error('Abra o Spotify em um dispositivo para iniciar a reprodução.')
    throw new Error('Não foi possível acessar o Spotify agora.')
  }
  if (response.headers.get('content-length') === '0') return null
  return response.json() as Promise<T>
}

export async function getSpotifyPlayback(): Promise<SpotifyPlayback | null> {
  return spotifyRequest<SpotifyPlayback>('/me/player')
}

export async function spotifyControl(action: 'play' | 'pause' | 'next' | 'previous'): Promise<void> {
  const method = action === 'next' || action === 'previous' ? 'POST' : 'PUT'
  const endpoint = action === 'play' ? '/me/player/play'
    : action === 'pause' ? '/me/player/pause'
      : action === 'next' ? '/me/player/next' : '/me/player/previous'
  await spotifyRequest<unknown>(endpoint, { method })
}

export function formatSpotifyTime(milliseconds: number): string {
  const total = Math.max(0, Math.floor(milliseconds / 1000))
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`
}
