/**
 * Converte links públicos do Spotify e do YouTube Music em players embutidos.
 * Nenhuma credencial, token ou conta é necessária: apenas os IDs públicos do link.
 */

export type MusicService = 'spotify' | 'youtube'
export type MusicSourceKind = 'track' | 'album' | 'playlist' | 'video'

export interface MusicSource {
  service: MusicService
  kind: MusicSourceKind
  embedUrl: string
}

const SPOTIFY_KINDS = new Set<MusicSourceKind>(['track', 'album', 'playlist'])
const SPOTIFY_ID = /^[A-Za-z0-9]{22}$/
const YOUTUBE_VIDEO_ID = /^[A-Za-z0-9_-]{11}$/
const YOUTUBE_PLAYLIST_ID = /^[A-Za-z0-9_-]{8,64}$/
const YOUTUBE_HOSTS = new Set(['youtube.com', 'm.youtube.com', 'music.youtube.com', 'youtu.be'])

function spotifyEmbed(kind: MusicSourceKind, id: string): MusicSource | null {
  if (!SPOTIFY_KINDS.has(kind)) return null
  if (!SPOTIFY_ID.test(id)) return null
  return { service: 'spotify', kind, embedUrl: `https://open.spotify.com/embed/${kind}/${id}` }
}

function youtubeEmbed(videoId: string | null, playlistId: string | null): MusicSource | null {
  if (videoId && !YOUTUBE_VIDEO_ID.test(videoId)) return null
  if (playlistId && !YOUTUBE_PLAYLIST_ID.test(playlistId)) return null
  if (!videoId && !playlistId) return null

  const query = new URLSearchParams()
  if (videoId) query.set('v', videoId)
  if (playlistId) {
    query.set('list', playlistId)
    if (!videoId) query.set('listType', 'playlist')
  }
  return {
    service: 'youtube',
    kind: videoId ? 'video' : 'playlist',
    embedUrl: `https://www.youtube.com/embed${videoId ? `/${videoId}` : ''}?${query.toString()}`,
  }
}

/** Retorna um player incorporável ou null quando o link não é reconhecido. */
export function parseMusicUrl(value: string): MusicSource | null {
  const trimmed = value.trim()
  if (!trimmed) return null

  let url: URL
  try {
    url = new URL(trimmed)
  } catch {
    return null
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null

  const host = url.hostname.toLowerCase().replace(/^www\./, '')
  if (host === 'open.spotify.com' || host === 'spotify.com') {
    // Links pt-BR costumam vir com prefixo de idioma: /intl-pt-BR/track/<id>.
    const segments = url.pathname.split('/').filter(Boolean)
    const kindIndex = segments.findIndex((segment) => SPOTIFY_KINDS.has(segment as MusicSourceKind))
    if (kindIndex < 0) return null
    return spotifyEmbed(segments[kindIndex] as MusicSourceKind, segments[kindIndex + 1] ?? '')
  }

  if (YOUTUBE_HOSTS.has(host)) {
    const videoId = host === 'youtu.be'
      ? url.pathname.split('/').filter(Boolean)[0] ?? null
      : url.searchParams.get('v')
    const playlistId = url.searchParams.get('list')
    return youtubeEmbed(videoId, playlistId)
  }

  return null
}

/** Liga o autoplay somente quando o usuário acionou o player. */
export function autoplayEmbedUrl(source: MusicSource): string {
  const url = new URL(source.embedUrl)
  url.searchParams.set('autoplay', '1')
  if (source.service === 'youtube') {
    url.searchParams.set('playsinline', '1')
    url.searchParams.set('rel', '0')
  }
  return url.toString()
}

export function musicServiceLabel(service: MusicService): string {
  return service === 'spotify' ? 'Spotify' : 'YouTube Music'
}
