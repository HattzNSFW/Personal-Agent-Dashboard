import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Disc3, ListMusic, Music2, Pause, Play, Plus, Search, SkipBack, SkipForward, Sparkles, Volume2, VolumeX, X } from 'lucide-react'
import type { MediaItem } from '../../types/domain'
import { Button, IconButton } from '../../components/ui/Button'
import { useWorkspace } from '../../state/context'
import { autoplayEmbedUrl, musicServiceLabel, parseMusicUrl, type MusicSource } from '../../lib/player'
import {
  spotifyControl, spotifyLoginUrl, spotifyLogout, spotifyNowPlaying, spotifySearch, spotifySetVolume, spotifyStatus,
  type SpotifyAction, type SpotifyPlayerState, type SpotifySearchItem, type SpotifyStatus,
} from '../../services/spotifyClient'

interface QueueEntry {
  item: MediaItem
  source: MusicSource
}

interface MusicWidgetProps {
  sizeClass: string
}

/** Player fixo do dashboard: conta Spotify conectada ou fila por links públicos. */
export function MusicWidget({ sizeClass }: MusicWidgetProps) {
  const { state, actions } = useWorkspace()
  const [index, setIndex] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [urlDraft, setUrlDraft] = useState('')
  const [error, setError] = useState('')

  const [spotify, setSpotify] = useState<SpotifyStatus | null>(null)
  const [player, setPlayer] = useState<SpotifyPlayerState | null>(null)
  const [spotifyBusy, setSpotifyBusy] = useState(false)
  const [spotifyError, setSpotifyError] = useState('')
  const [searchDraft, setSearchDraft] = useState('')
  const [searchResults, setSearchResults] = useState<SpotifySearchItem[]>([])
  const [muted, setMuted] = useState(false)
  const muteTimer = useRef<number | null>(null)
  const volumeBeforeMute = useRef<number | null>(null)

  const queue = useMemo<QueueEntry[]>(() => state.media
    .filter((item) => item.kind === 'music' && item.url)
    .map((item) => ({ item, source: parseMusicUrl(item.url) }))
    .filter((entry): entry is QueueEntry => entry.source !== null), [state.media])

  const currentIndex = queue.length ? Math.min(index, queue.length - 1) : 0
  const current = queue[currentIndex]
  const connected = spotify?.connected === true
  const track = connected ? player?.track ?? null : null
  const spotifyPlaying = connected && player?.playing === true

  const refreshPlayer = useCallback(async () => {
    try {
      setPlayer(await spotifyNowPlaying())
    } catch {
      // Um dispositivo fechado não deve derrubar o widget.
    }
  }, [])

  useEffect(() => {
    let alive = true
    const params = new URLSearchParams(window.location.search)
    if (params.get('spotify') === 'connected') {
      window.history.replaceState(null, '', `${window.location.pathname}${window.location.hash}`)
      actions.notify('Spotify conectado. Sua música aparece no dashboard.')
    }
    void (async () => {
      const status = await spotifyStatus()
      if (!alive) return
      setSpotify(status)
      if (status.connected) await refreshPlayer()
    })()
    return () => { alive = false }
  }, [actions, refreshPlayer])

  useEffect(() => {
    if (!connected) return
    const timer = window.setInterval(() => { void refreshPlayer() }, 15000)
    return () => window.clearInterval(timer)
  }, [connected, refreshPlayer])

  const runSpotify = async (action: SpotifyAction, uri?: string) => {
    setSpotifyBusy(true)
    setSpotifyError('')
    try {
      await spotifyControl(action, uri)
      await refreshPlayer()
    } catch (controlError) {
      setSpotifyError(controlError instanceof Error ? controlError.message : 'Não foi possível controlar o Spotify.')
    } finally {
      setSpotifyBusy(false)
    }
  }

  const doSearch = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!searchDraft.trim()) return
    try {
      setSpotifyError('')
      setSearchResults(await spotifySearch(searchDraft))
    } catch (searchError) {
      setSpotifyError(searchError instanceof Error ? searchError.message : 'Não foi possível buscar no Spotify.')
    }
  }

  const restoreSound = useCallback(async () => {
    if (muteTimer.current !== null) {
      window.clearTimeout(muteTimer.current)
      muteTimer.current = null
    }
    const volume = volumeBeforeMute.current
    volumeBeforeMute.current = null
    setMuted(false)
    if (volume === null) return
    try {
      await spotifySetVolume(Math.max(20, volume))
      await refreshPlayer()
    } catch {
      setSpotifyError('Não foi possível restaurar o volume. Ajuste no Spotify.')
    }
  }, [refreshPlayer])

  useEffect(() => () => {
    if (muteTimer.current !== null) window.clearTimeout(muteTimer.current)
  }, [])

  const muteAds = async () => {
    setSpotifyError('')
    try {
      if (volumeBeforeMute.current === null) {
        const state = await spotifyNowPlaying()
        setPlayer(state)
        volumeBeforeMute.current = state.volume ?? 40
      }
      await spotifySetVolume(0)
      setMuted(true)
      if (muteTimer.current !== null) window.clearTimeout(muteTimer.current)
      muteTimer.current = window.setTimeout(() => { void restoreSound() }, 30_000)
      actions.notify('Som silenciado por 30 segundos. O volume volta automaticamente.')
    } catch (muteError) {
      setSpotifyError(muteError instanceof Error ? muteError.message : 'Não foi possível silenciar o Spotify.')
    }
  }

  const switchAccount = async () => {
    setSpotifyBusy(true)
    setSpotifyError('')
    try {
      await spotifyLogout()
      window.location.assign(spotifyLoginUrl())
    } catch (switchError) {
      setSpotifyError(switchError instanceof Error ? switchError.message : 'Não foi possível trocar de conta.')
      setSpotifyBusy(false)
    }
  }

  const goTo = (nextIndex: number) => {
    if (!queue.length) return
    setIndex(((nextIndex % queue.length) + queue.length) % queue.length)
    setPlaying(true)
  }

  const togglePlay = () => {
    if (connected) {
      void runSpotify(spotifyPlaying ? 'pause' : 'play')
      return
    }
    if (current) setPlaying((value) => !value)
  }

  const next = () => {
    if (connected) { void runSpotify('next'); return }
    goTo(currentIndex + 1)
  }

  const previous = () => {
    if (connected) { void runSpotify('previous'); return }
    goTo(currentIndex - 1)
  }

  const addTrack = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const url = urlDraft.trim()
    const source = parseMusicUrl(url)
    if (!source) {
      setError('Cole um link público do Spotify ou do YouTube Music.')
      return
    }
    actions.createMediaItem({
      title: `${musicServiceLabel(source.service)} · ${queue.length + 1}`,
      kind: 'music',
      url,
      status: 'doing',
    })
    // Novos itens entram no início da biblioteca, então viram a faixa atual.
    setIndex(0)
    setPlaying(true)
    setUrlDraft('')
    setError('')
  }

  const progress = track && track.durationMs > 0 ? Math.min(100, (track.progressMs / track.durationMs) * 100) : 0

  return (
    <section className={`widget widget--music ${sizeClass}`}>
      <div className="widget__head">
        <span className="widget__icon"><Music2 size={17} /></span>
        <h2>Música</h2>
        <span className="music-player__source-badge">{connected ? 'Spotify conectado' : 'Player'}</span>
      </div>

      <div className={`music-player ${spotifyPlaying || (!connected && playing) ? 'is-playing' : ''}`}>
        <div className="music-player__screen">
          <div className="music-player__glow" aria-hidden="true" />
          <div className="music-player__screen-top">
            <span className="music-player__service">{connected ? 'Spotify' : current ? musicServiceLabel(current.source.service) : 'Personal OS'}</span>
            <span className={`music-player__bars ${spotifyPlaying || (!connected && playing) ? 'is-live' : ''}`} aria-hidden="true">
              <i /><i /><i /><i />
            </span>
          </div>

          {track?.imageUrl ? (
            <div className={`music-player__cover ${spotifyPlaying ? 'is-spinning' : ''}`}>
              <img src={track.imageUrl} alt="" loading="lazy" referrerPolicy="no-referrer" />
            </div>
          ) : null}

          <strong className="music-player__title">{track?.name ?? current?.item.title ?? 'Sua trilha começa aqui'}</strong>
          <span className="music-player__subtitle">
            {track
              ? `${track.artists}${track.album ? ` · ${track.album}` : ''}`
              : current
                ? current.source.kind === 'playlist' ? 'Playlist pronta para tocar' : 'Pronto para tocar'
                : connected ? 'Toque no Spotify e volta aqui para ver tocando' : 'Conecte o Spotify ou adicione um link abaixo'}
          </span>
          {connected && track && (
            <div className="music-player__progress" aria-label="Progresso da faixa">
              <span style={{ width: `${progress}%` }} />
            </div>
          )}
        </div>

        <div className="music-player__stage">
          {connected ? (
            <div className="spotify-stage">
              <div className="spotify-stage__icon"><Disc3 size={34} className={spotifyPlaying ? 'is-spinning' : ''} /></div>
              <strong>{track ? 'Tocando agora' : 'Spotify conectado'}</strong>
              <small>{player?.device ? `Dispositivo: ${player.device}` : 'Abra o Spotify em um dispositivo para tocar'}</small>
              <div className="spotify-stage__actions">
                <button
                  type="button"
                  disabled={spotifyBusy}
                  onClick={() => { void (muted ? restoreSound() : muteAds()) }}
                  aria-label={muted ? 'Restaurar som' : 'Silenciar por 30 segundos'}
                >
                  {muted ? <Volume2 size={13} /> : <VolumeX size={13} />}
                  {muted ? 'Restaurar som' : 'Silenciar 30s'}
                </button>
                <button type="button" disabled={spotifyBusy} onClick={() => { void switchAccount() }}>
                  Trocar conta
                </button>
                <button type="button" onClick={() => { void spotifyLogout(); setSpotify({ configured: true, connected: false }); setPlayer(null) }}>
                  Desconectar
                </button>
              </div>
              <small className="spotify-stage__hint">Cada pessoa conecta a própria conta neste navegador; as sessões ficam separadas.</small>
              <small className="spotify-stage__hint">O anúncio não pode ser detectado pela API: toque quando ele começar.</small>
            </div>
          ) : current && playing ? (
            <iframe
              key={`${current.item.id}-${currentIndex}`}
              src={autoplayEmbedUrl(current.source)}
              title={current.item.title}
              allow="autoplay; encrypted-media; clipboard-write; picture-in-picture"
              allowFullScreen
              loading="eager"
              referrerPolicy="strict-origin-when-cross-origin"
            />
          ) : (
            <button
              type="button"
              className="music-player__play-overlay"
              disabled={!current && !spotify?.configured}
              onClick={() => spotify?.configured ? window.location.assign(spotifyLoginUrl()) : setPlaying(true)}
              aria-label={spotify?.configured ? 'Conectar Spotify' : current ? `Tocar ${current.item.title}` : 'Adicione uma música para tocar'}
            >
              <span>{spotify?.configured ? <Sparkles size={22} /> : <Play size={22} fill="currentColor" />}</span>
              <small>{spotify?.configured ? 'Conectar conta Spotify' : current ? 'Toque para ouvir' : 'Sem faixas na fila'}</small>
            </button>
          )}
        </div>

        <div className="music-player__controls">
          <IconButton label="Faixa anterior" disabled={spotifyBusy} onClick={previous}>
            <SkipBack size={18} fill="currentColor" />
          </IconButton>
          <button
            type="button"
            className="music-player__play"
            disabled={spotifyBusy || (!connected && !current)}
            onClick={togglePlay}
            aria-label={spotifyPlaying || (!connected && playing) ? 'Pausar' : 'Tocar'}
          >
            {spotifyPlaying || (!connected && playing) ? <Pause size={20} fill="currentColor" /> : <Play size={20} fill="currentColor" />}
          </button>
          <IconButton label="Próxima faixa" disabled={spotifyBusy} onClick={next}>
            <SkipForward size={18} fill="currentColor" />
          </IconButton>
        </div>
      </div>

      {connected && (
        <form className="music-player__search" onSubmit={doSearch}>
          <Search size={14} aria-hidden="true" />
          <input value={searchDraft} onChange={(event) => setSearchDraft(event.target.value)} placeholder="Buscar música no Spotify" aria-label="Buscar música no Spotify" maxLength={120} />
          <button type="submit" disabled={!searchDraft.trim()}>Buscar</button>
        </form>
      )}
      {connected && searchResults.length > 0 && (
        <div className="music-player__results">
          {searchResults.map((result) => (
            <div key={result.uri} className="music-player__result">
              <button type="button" onClick={() => { void runSpotify('playUri', result.uri); setSearchResults([]) }}>
                <span>{result.name}</span><small>{result.artists}</small>
              </button>
              <IconButton label={`Limpar ${result.name}`} onClick={() => setSearchResults((items) => items.filter((item) => item.uri !== result.uri))}>
                <X size={13} />
              </IconButton>
            </div>
          ))}
        </div>
      )}

      {!connected && spotify?.configured === false && (
        <p className="music-player__hint">Login do Spotify ainda não configurado neste serviço. O player por link continua funcionando.</p>
      )}
      {(spotifyError || error) && <p className="music-player__error" role="alert">{spotifyError || error}</p>}

      {queue.length > 1 && (
        <div className="music-player__queue" aria-label="Próximas faixas">
          <span className="music-player__queue-label"><ListMusic size={14} /> Fila</span>
          <div className="music-player__queue-list">
            {queue.slice(0, 6).map((entry, entryIndex) => (
              <button
                key={entry.item.id}
                type="button"
                className={`music-player__queue-item ${entryIndex === currentIndex ? 'is-current' : ''}`}
                onClick={() => goTo(entryIndex)}
                title={entry.item.title}
              >
                <strong>{entry.item.title}</strong>
                <small>{musicServiceLabel(entry.source.service)}</small>
              </button>
            ))}
          </div>
        </div>
      )}

      <form className="music-player__add" onSubmit={addTrack}>
        <input
          value={urlDraft}
          onChange={(event) => { setUrlDraft(event.target.value); setError('') }}
          placeholder="Link do Spotify ou YouTube Music"
          aria-label="Link da música"
          maxLength={500}
        />
        <Button type="submit" size="sm" icon={<Plus size={14} />} disabled={!urlDraft.trim()}>
          Adicionar
        </Button>
      </form>
    </section>
  )
}
