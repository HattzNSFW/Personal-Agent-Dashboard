import { AI_PROXY_URL } from './externalAIClient'

/**
 * Cliente da integração com Spotify. O login e os tokens ficam no Worker:
 * o navegador recebe apenas estado de reprodução e comandos, nunca credenciais.
 */

export interface SpotifyStatus {
  configured: boolean
  connected: boolean
  premiumHint?: boolean
}

export interface SpotifyTrack {
  name: string
  artists: string
  album: string
  imageUrl: string | null
  durationMs: number
  progressMs: number
  uri: string
  id: string
}

export interface SpotifyPlayerState {
  playing: boolean
  track: SpotifyTrack | null
  device: string | null
  volume: number | null
}

export interface SpotifySearchItem {
  name: string
  artists: string
  album: string
  uri: string
  imageUrl: string | null
}

export type SpotifyAction = 'play' | 'pause' | 'next' | 'previous' | 'playUri' | 'volume'

const TIMEOUT_MS = 12000

function spotifyBase(): string {
  try {
    const url = new URL(AI_PROXY_URL, typeof window === 'undefined' ? 'http://localhost' : window.location.href)
    if (url.pathname.endsWith('/api/chat')) return url.pathname.slice(0, -'/api/chat'.length)
    return url.pathname.replace(/[^/]*$/, '')
  } catch {
    return '/'
  }
}

const BASE = spotifyBase()

function endpoint(path: string): string {
  return `${BASE}${path}`.replace(/([^:])\/{2,}/g, '$1/')
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)
  try {
    const response = await fetch(endpoint(path), {
      ...init,
      credentials: 'include',
      signal: controller.signal,
      headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
    })
    const data = await response.json().catch(() => null) as Record<string, unknown> | null
    if (!response.ok) {
      const code = typeof data?.error === 'string' ? data.error : 'failed'
      throw new Error(spotifyErrorMessage(code, response.status))
    }
    return data as T
  } catch (error) {
    if (error instanceof Error && (error.name === 'AbortError' || error.message.includes('demorou'))) {
      throw new Error('O Spotify demorou para responder. Tente novamente.')
    }
    if (error instanceof Error && error.message !== 'failed') throw error
    throw new Error('Não foi possível falar com o Spotify agora. Tente novamente.')
  } finally {
    clearTimeout(timer)
  }
}

function spotifyErrorMessage(code: string, status: number): string {
  if (code === 'not_connected') return 'Conecte sua conta do Spotify para controlar a reprodução.'
  if (code === 'no_active_device') return 'Abra o Spotify em um dispositivo para começar a ouvir.'
  if (code === 'unauthorized' || status === 401 || status === 403) return 'A conexão com o Spotify expirou. Conecte novamente.'
  if (status === 429) return 'Muitas solicitações ao Spotify. Espere um pouco e tente de novo.'
  if (status >= 500) return 'O Spotify está indisponível no momento. Tente novamente.'
  return 'Não foi possível concluir a ação no Spotify. Tente novamente.'
}

export async function spotifyStatus(): Promise<SpotifyStatus> {
  try {
    const result = await request<Partial<SpotifyStatus>>('api/spotify/status')
    return {
      configured: result.configured === true,
      connected: result.connected === true,
      premiumHint: typeof result.premiumHint === 'boolean' ? result.premiumHint : undefined,
    }
  } catch {
    return { configured: false, connected: false }
  }
}

export function spotifyLoginUrl(): string {
  const origin = typeof window === 'undefined' ? '' : window.location.origin + window.location.pathname
  return endpoint(`api/spotify/login?origin=${encodeURIComponent(origin)}`)
}

export async function spotifyNowPlaying(): Promise<SpotifyPlayerState> {
  const result = await request<Partial<SpotifyPlayerState>>('api/spotify/me/player')
  return {
    playing: result.playing === true,
    track: result.track && typeof result.track === 'object' ? result.track as SpotifyTrack : null,
    device: typeof result.device === 'string' ? result.device : null,
    volume: typeof result.volume === 'number' && Number.isFinite(result.volume)
      ? Math.min(100, Math.max(0, Math.round(result.volume)))
      : null,
  }
}

export async function spotifyControl(action: SpotifyAction, uri?: string): Promise<void> {
  await request('api/spotify/player', {
    method: 'POST',
    body: JSON.stringify({ action, uri }),
  })
}

/** Ajusta o volume do dispositivo ativo (0 a 100). */
export async function spotifySetVolume(value: number): Promise<void> {
  const volume = Math.min(100, Math.max(0, Math.round(value)))
  await request('api/spotify/player', {
    method: 'POST',
    body: JSON.stringify({ action: 'volume', volume }),
  })
}

export async function spotifySearch(query: string, limit = 6): Promise<SpotifySearchItem[]> {
  const result = await request<{ items?: SpotifySearchItem[] }>(`api/spotify/search?q=${encodeURIComponent(query.trim().slice(0, 120))}&limit=${Math.min(10, Math.max(1, limit))}`)
  return Array.isArray(result.items) ? result.items.slice(0, 10) : []
}

export async function spotifyLogout(): Promise<void> {
  await request('api/spotify/logout', { method: 'POST' })
}
