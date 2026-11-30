import { useMemo, useState, type FormEvent } from 'react'
import { ListMusic, Music2, Pause, Play, Plus, SkipBack, SkipForward } from 'lucide-react'
import type { MediaItem } from '../../types/domain'
import { Button, IconButton } from '../../components/ui/Button'
import { useWorkspace } from '../../state/context'
import { autoplayEmbedUrl, musicServiceLabel, parseMusicUrl, type MusicSource } from '../../lib/player'

interface QueueEntry {
  item: MediaItem
  source: MusicSource
}

interface MusicWidgetProps {
  sizeClass: string
}

/** Player fixo do dashboard: uma telinha com fila, pular faixas e play/pause. */
export function MusicWidget({ sizeClass }: MusicWidgetProps) {
  const { state, actions } = useWorkspace()
  const [index, setIndex] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [urlDraft, setUrlDraft] = useState('')
  const [error, setError] = useState('')

  const queue = useMemo<QueueEntry[]>(() => state.media
    .filter((item) => item.kind === 'music' && item.url)
    .map((item) => ({ item, source: parseMusicUrl(item.url) }))
    .filter((entry): entry is QueueEntry => entry.source !== null), [state.media])

  const currentIndex = queue.length ? Math.min(index, queue.length - 1) : 0
  const current = queue[currentIndex]

  const goTo = (nextIndex: number) => {
    if (!queue.length) return
    setIndex(((nextIndex % queue.length) + queue.length) % queue.length)
    setPlaying(true)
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

  return (
    <section className={`widget widget--music ${sizeClass}`}>
      <div className="widget__head">
        <span className="widget__icon"><Music2 size={17} /></span>
        <h2>Música</h2>
        <small>{queue.length ? `${currentIndex + 1}/${queue.length}` : 'Fila vazia'}</small>
      </div>

      <div className={`music-player ${playing ? 'is-playing' : ''}`}>
        <div className="music-player__screen">
          <div className="music-player__glow" aria-hidden="true" />
          <div className="music-player__screen-top">
            <span className="music-player__service">{current ? musicServiceLabel(current.source.service) : 'Personal OS'}</span>
            <span className={`music-player__bars ${playing ? 'is-live' : ''}`} aria-hidden="true">
              <i /><i /><i /><i />
            </span>
          </div>
          <strong className="music-player__title">{current?.item.title ?? 'Sua trilha começa aqui'}</strong>
          <span className="music-player__subtitle">
            {current
              ? current.source.kind === 'playlist' ? 'Playlist pronta para tocar' : 'Pronto para tocar'
              : 'Adicione um link do Spotify ou YouTube Music abaixo'}
          </span>
        </div>

        <div className="music-player__stage">
          {current && playing ? (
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
              disabled={!current}
              onClick={() => setPlaying(true)}
              aria-label={current ? `Tocar ${current.item.title}` : 'Adicione uma música para tocar'}
            >
              <span><Play size={22} fill="currentColor" /></span>
              <small>{current ? 'Toque para ouvir' : 'Sem faixas na fila'}</small>
            </button>
          )}
        </div>

        <div className="music-player__controls">
          <IconButton label="Faixa anterior" disabled={!queue.length} onClick={() => goTo(currentIndex - 1)}>
            <SkipBack size={18} fill="currentColor" />
          </IconButton>
          <button
            type="button"
            className="music-player__play"
            disabled={!current}
            onClick={() => setPlaying((value) => !value)}
            aria-label={playing ? 'Pausar' : 'Tocar'}
          >
            {playing ? <Pause size={20} fill="currentColor" /> : <Play size={20} fill="currentColor" />}
          </button>
          <IconButton label="Próxima faixa" disabled={!queue.length} onClick={() => goTo(currentIndex + 1)}>
            <SkipForward size={18} fill="currentColor" />
          </IconButton>
        </div>
      </div>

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
      {error && <p className="music-player__error" role="alert">{error}</p>}
    </section>
  )
}
