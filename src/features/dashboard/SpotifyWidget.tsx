import { useCallback, useEffect, useState } from 'react'
import { Disc3, ExternalLink, Music2, Pause, Play, SkipBack, SkipForward, Unplug, Volume2 } from 'lucide-react'
import {
  connectSpotify,
  disconnectSpotify,
  finishSpotifyAuth,
  formatSpotifyTime,
  getSpotifyPlayback,
  saveSpotifyClientId,
  spotifyClientId,
  spotifyConnected,
  spotifyControl,
  type SpotifyPlayback,
} from '../../services/spotify'

export function SpotifyWidget() {
  const [clientId, setClientId] = useState(spotifyClientId())
  const [connected, setConnected] = useState(spotifyConnected())
  const [playback, setPlayback] = useState<SpotifyPlayback | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [progress, setProgress] = useState(0)

  const refresh = useCallback(async () => {
    if (!spotifyConnected()) return
    try {
      const current = await getSpotifyPlayback()
      setPlayback(current)
      setProgress(current?.progress_ms ?? 0)
      setConnected(true)
      setError('')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível atualizar o Spotify.')
      setConnected(spotifyConnected())
    }
  }, [])

  useEffect(() => {
    let alive = true
    const finish = async () => {
      try {
        const completed = await finishSpotifyAuth()
        if (completed && alive) {
          setConnected(true)
          setError('')
          await refresh()
        }
      } catch (cause) {
        if (alive) setError(cause instanceof Error ? cause.message : 'Falha ao conectar ao Spotify.')
      }
    }
    void finish()
    return () => { alive = false }
  }, [refresh])

  useEffect(() => {
    if (!connected) return
    void refresh()
    const interval = window.setInterval(() => { void refresh() }, 8000)
    return () => window.clearInterval(interval)
  }, [connected, refresh])

  useEffect(() => {
    if (!playback?.is_playing) return
    const timer = window.setInterval(() => {
      setProgress((value) => Math.min(value + 1000, playback.item?.duration_ms ?? value + 1000))
    }, 1000)
    return () => window.clearInterval(timer)
  }, [playback])

  const runControl = async (action: 'play' | 'pause' | 'next' | 'previous') => {
    setLoading(true)
    setError('')
    try {
      await spotifyControl(action)
      await refresh()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível controlar a reprodução.')
    } finally {
      setLoading(false)
    }
  }

  const redirectUri = `${window.location.origin}${window.location.pathname}`
  const track = playback?.item
  const cover = track?.album?.images?.[0]?.url
  const percentage = track?.duration_ms ? Math.min(100, (progress / track.duration_ms) * 100) : 0

  return (
    <section className="spotify-widget" aria-label="Spotify Music Center">
      <div className="spotify-widget__top">
        <div className="spotify-widget__brand">
          <span className="spotify-widget__mark"><Music2 size={17} /></span>
          <div>
            <span className="eyebrow">Music Center</span>
            <h2>Ouvindo agora</h2>
          </div>
        </div>
        <span className={`spotify-widget__status ${connected ? 'is-connected' : ''}`}>
          <span /> {connected ? 'Conectado' : 'Não conectado'}
        </span>
      </div>

      {!connected ? (
        <div className="spotify-widget__connect">
          <div className="spotify-widget__connect-icon"><Disc3 size={26} /></div>
          <div className="spotify-widget__connect-copy">
            <strong>Sua música, dentro do seu espaço.</strong>
            <p>Conecte o Spotify para exibir a faixa atual e controlar a reprodução nos seus dispositivos.</p>
          </div>
          <label className="spotify-widget__client">
            <span>Spotify Client ID</span>
            <input
              value={clientId}
              onChange={(event) => setClientId(event.target.value)}
              placeholder="Cole o Client ID do Spotify"
              autoComplete="off"
              spellCheck={false}
            />
          </label>
          <button
            type="button"
            className="spotify-widget__connect-button"
            disabled={!clientId.trim() || loading}
            onClick={() => {
              saveSpotifyClientId(clientId)
              setLoading(true)
              void connectSpotify().catch((cause) => {
                setError(cause instanceof Error ? cause.message : 'Não foi possível iniciar a conexão.')
                setLoading(false)
              })
            }}
          >
            <ExternalLink size={15} /> Conectar conta
          </button>
          <small>
            Crie um app no <a href="https://developer.spotify.com/dashboard" target="_blank" rel="noreferrer">Spotify Developer Dashboard</a> e cadastre esta Redirect URI:
            <button type="button" className="spotify-widget__copy-uri" onClick={() => {
              void navigator.clipboard.writeText(redirectUri).then(() => setError('Redirect URI copiada.')).catch(() => setError('Não foi possível copiar.'))
            }}>{redirectUri}</button>
          </small>
        </div>
      ) : (
        <div className="spotify-widget__player">
          <div className="spotify-widget__track">
            <div className="spotify-widget__cover">
              {cover ? <img src={cover} alt={`Capa do álbum ${track?.album?.name ?? ''}`} /> : <Disc3 size={28} />}
            </div>
            <div className="spotify-widget__metadata">
              <strong title={track?.name}>{track?.name ?? 'Nada tocando no momento'}</strong>
              <span>{track ? (track.artists ?? []).map((artist) => artist.name).join(', ') : 'Abra o Spotify em um dispositivo para começar'}</span>
              {track?.album?.name && <small>{track.album.name}</small>}
            </div>
            <span className="spotify-widget__sound"><Volume2 size={16} /></span>
          </div>
          <div className="spotify-widget__timeline">
            <div className="spotify-widget__progress"><span style={{ width: `${percentage}%` }} /></div>
            <div><span>{formatSpotifyTime(progress)}</span><span>{formatSpotifyTime(track?.duration_ms ?? 0)}</span></div>
          </div>
          <div className="spotify-widget__controls">
            <button type="button" aria-label="Faixa anterior" disabled={loading || !track} onClick={() => void runControl('previous')}><SkipBack size={18} /></button>
            <button type="button" className="spotify-widget__play" aria-label={playback?.is_playing ? 'Pausar' : 'Reproduzir'} disabled={loading} onClick={() => void runControl(playback?.is_playing ? 'pause' : 'play')}>
              {playback?.is_playing ? <Pause size={17} fill="currentColor" /> : <Play size={17} fill="currentColor" />}
            </button>
            <button type="button" aria-label="Próxima faixa" disabled={loading || !track} onClick={() => void runControl('next')}><SkipForward size={18} /></button>
            <button type="button" className="spotify-widget__disconnect" aria-label="Desconectar Spotify" onClick={() => {
              disconnectSpotify()
              setConnected(false)
              setPlayback(null)
              setError('')
            }}><Unplug size={16} /></button>
          </div>
          {playback?.device && <p className="spotify-widget__device">Reproduzindo em <strong>{playback.device.name}</strong></p>}
        </div>
      )}
      {error && <p className="spotify-widget__error" role="status">{error}</p>}
      <div className="spotify-widget__footer">
        <span>Integração oficial Spotify</span>
        <button type="button" onClick={() => void refresh()} disabled={!connected || loading}>Atualizar</button>
      </div>
    </section>
  )
}
