import { describe, expect, it } from 'vitest'
import { autoplayEmbedUrl, musicServiceLabel, parseMusicUrl } from './player'

const SPOTIFY_ID = '0eGsygTp906u18L0Oimnem'
const YOUTUBE_ID = 'dQw4w9WgXcQ'
const PLAYLIST_ID = 'PL1234567890abcdef'

describe('parseMusicUrl', () => {
  it('converts Spotify track, album and playlist links into embeds', () => {
    expect(parseMusicUrl(`https://open.spotify.com/track/${SPOTIFY_ID}?si=abc`)).toEqual({
      service: 'spotify',
      kind: 'track',
      embedUrl: `https://open.spotify.com/embed/track/${SPOTIFY_ID}`,
    })
    expect(parseMusicUrl(`https://open.spotify.com/album/${SPOTIFY_ID}`)?.kind).toBe('album')
    expect(parseMusicUrl(`https://open.spotify.com/playlist/${SPOTIFY_ID}`)?.embedUrl)
      .toBe(`https://open.spotify.com/embed/playlist/${SPOTIFY_ID}`)
    expect(parseMusicUrl(`https://open.spotify.com/intl-pt-BR/track/${SPOTIFY_ID}?si=abc`)?.embedUrl)
      .toBe(`https://open.spotify.com/embed/track/${SPOTIFY_ID}`)
  })

  it('converts YouTube and YouTube Music watch links', () => {
    expect(parseMusicUrl(`https://www.youtube.com/watch?v=${YOUTUBE_ID}`)?.embedUrl)
      .toBe(`https://www.youtube.com/embed/${YOUTUBE_ID}?v=${YOUTUBE_ID}`)
    expect(parseMusicUrl(`https://music.youtube.com/watch?v=${YOUTUBE_ID}&list=${PLAYLIST_ID}`)?.service)
      .toBe('youtube')
    expect(parseMusicUrl(`https://m.youtube.com/watch?v=${YOUTUBE_ID}`)?.kind).toBe('video')
  })

  it('converts short links and playlist-only links', () => {
    expect(parseMusicUrl(`https://youtu.be/${YOUTUBE_ID}`)?.embedUrl)
      .toBe(`https://www.youtube.com/embed/${YOUTUBE_ID}?v=${YOUTUBE_ID}`)
    expect(parseMusicUrl(`https://music.youtube.com/playlist?list=${PLAYLIST_ID}`)).toEqual({
      service: 'youtube',
      kind: 'playlist',
      embedUrl: `https://www.youtube.com/embed?list=${PLAYLIST_ID}&listType=playlist`,
    })
  })

  it('rejects unsupported links and malformed IDs', () => {
    expect(parseMusicUrl('')).toBeNull()
    expect(parseMusicUrl('https://example.com/watch?v=123')).toBeNull()
    expect(parseMusicUrl('https://open.spotify.com/track/short-id')).toBeNull()
    expect(parseMusicUrl('https://www.youtube.com/watch?v=bad')).toBeNull()
    expect(parseMusicUrl('javascript:alert(1)')).toBeNull()
  })
})

describe('autoplayEmbedUrl', () => {
  it('adds autoplay only after the user starts the player', () => {
    const source = parseMusicUrl(`https://youtu.be/${YOUTUBE_ID}`)!
    const embed = new URL(autoplayEmbedUrl(source))
    expect(embed.searchParams.get('autoplay')).toBe('1')
    expect(embed.searchParams.get('playsinline')).toBe('1')
    expect(embed.pathname).toBe(`/embed/${YOUTUBE_ID}`)
  })
})

describe('musicServiceLabel', () => {
  it('uses friendly service names', () => {
    expect(musicServiceLabel('spotify')).toBe('Spotify')
    expect(musicServiceLabel('youtube')).toBe('YouTube Music')
  })
})
