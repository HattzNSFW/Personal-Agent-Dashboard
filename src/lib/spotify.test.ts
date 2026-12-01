import { describe, expect, it } from 'vitest'
import { formatSpotifyTime } from '../services/spotify'

describe('Spotify helpers', () => {
  it('formats track progress as minutes and seconds', () => {
    expect(formatSpotifyTime(0)).toBe('0:00')
    expect(formatSpotifyTime(65_000)).toBe('1:05')
    expect(formatSpotifyTime(3_599_000)).toBe('59:59')
  })

  it('clamps negative progress to zero', () => {
    expect(formatSpotifyTime(-5_000)).toBe('0:00')
  })
})
