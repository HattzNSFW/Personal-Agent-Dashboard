import { useMemo, useState, type FormEvent } from 'react'
import { ExternalLink, Film, Music2, Plus, Trash2 } from 'lucide-react'
import type { MediaItem, MediaKind, MediaStatus } from '../../types/domain'
import { Button, IconButton } from '../../components/ui/Button'
import { EmptyState, Field, Input, Segmented } from '../../components/ui/Controls'
import { ConfirmDialog } from '../../components/ui/Modal'
import { PresetsToolbar } from '../../components/ui/PresetsToolbar'
import { useWorkspace } from '../../state/context'
import { matchesQuery, sortBy, useViewPresets } from '../../lib/viewPresets'

const KIND_LABEL: Record<MediaKind, string> = { music: 'Música', video: 'Vídeo', podcast: 'Podcast', book: 'Livro', article: 'Artigo', other: 'Outro' }
const STATUS_LABEL: Record<MediaStatus, string> = { planned: 'Quero ver/ouvir', doing: 'Em andamento', done: 'Concluído' }

const FILTERS = [
  { id: 'all', label: 'Todos' },
  { id: 'planned', label: 'Quero ver/ouvir' },
  { id: 'doing', label: 'Em andamento' },
  { id: 'done', label: 'Concluídos' },
  { id: 'music', label: 'Música' },
  { id: 'video', label: 'Vídeo' },
  { id: 'podcast', label: 'Podcast' },
]

const SORTS = [
  { id: 'recent', label: 'Recentes' },
  { id: 'title', label: 'Título' },
  { id: 'kind', label: 'Tipo' },
]

function toEmbed(url: string): string | null {
  try {
    const u = new URL(url)
    if (u.hostname.includes('youtube.com')) {
      const id = u.searchParams.get('v')
      return id ? `https://www.youtube.com/embed/${id}` : null
    }
    if (u.hostname === 'youtu.be') return `https://www.youtube.com/embed/${u.pathname.slice(1)}`
    if (u.hostname === 'open.spotify.com') {
      const parts = u.pathname.split('/').filter(Boolean)
      if (parts.length >= 2) return `https://open.spotify.com/embed/${parts[0]}/${parts[1]}`
    }
  } catch { /* ignore */ }
  return null
}

export function MediaView() {
  const { state, actions } = useWorkspace()
  const { filter, sort, query, density } = useViewPresets('media').view
  const [title, setTitle] = useState('')
  const [kind, setKind] = useState<MediaKind>('music')
  const [url, setUrl] = useState('')
  const [status, setStatus] = useState<MediaStatus>('planned')
  const [notes, setNotes] = useState('')
  const [deleteFor, setDeleteFor] = useState<MediaItem | null>(null)

  const visibleMedia = useMemo(() => {
    const filtered = state.media.filter((item) => {
      if (filter === 'planned' && item.status !== 'planned') return false
      if (filter === 'doing' && item.status !== 'doing') return false
      if (filter === 'done' && item.status !== 'done') return false
      if (filter === 'music' && item.kind !== 'music') return false
      if (filter === 'video' && item.kind !== 'video') return false
      if (filter === 'podcast' && item.kind !== 'podcast') return false
      return matchesQuery(query, [
        item.title,
        KIND_LABEL[item.kind],
        STATUS_LABEL[item.status],
        item.notes,
        item.url,
      ])
    })
    return sortBy(filtered, sort, {
      recent: (item) => item.updatedAt,
      title: (item) => item.title,
      kind: (item) => KIND_LABEL[item.kind],
    })
  }, [state.media, filter, sort, query])

  const compact = density === 'compact' ? 'is-compact' : ''

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const t = title.trim()
    if (!t) return
    actions.createMediaItem({ title: t, kind, url: url.trim(), status, notes: notes.trim() })
    setTitle(''); setUrl(''); setNotes(''); setStatus('planned')
  }

  const counts = useMemo(() => ({
    total: state.media.length,
    doing: state.media.filter((m) => m.status === 'doing').length,
  }), [state.media])

  return (
    <div className="content-inner module-view">
      <header className="module-view__header">
        <div>
          <span className="eyebrow">Personal OS</span>
          <h1>Mídia</h1>
          <p>Acompanhe músicas, vídeos, podcasts e leituras. Links e embeds públicos funcionam sem segredos no frontend.</p>
        </div>
        <div className="module-view__summary"><span className="module-view__summary-value">{counts.total}</span><span>itens · {counts.doing} em andamento</span></div>
      </header>

      <form className="module-card module-form" onSubmit={submit}>
        <h2>Adicionar item</h2>
        <div className="module-form__grid">
          <Field label="Título"><Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Nome da mídia" maxLength={160} /></Field>
          <Field label="Tipo">
            <select className="mini-select mini-select--full" value={kind} onChange={(e) => setKind(e.target.value as MediaKind)}>
              {Object.entries(KIND_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
          </Field>
          <Field label="URL (opcional)"><Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://..." maxLength={1000} /></Field>
          <Field label="Status">
            <Segmented ariaLabel="Status" value={status} options={[{ value: 'planned', label: 'Quero' }, { value: 'doing', label: 'Agora' }, { value: 'done', label: 'Feito' }]} onChange={setStatus} />
          </Field>
        </div>
        <Field label="Notas (opcional)"><Input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Por que vale a pena?" maxLength={2000} /></Field>
        <div className="module-form__actions"><Button type="submit" variant="primary" icon={<Plus size={16} />}>Adicionar</Button></div>
      </form>

      <section className="module-card">
        <div className="module-card__head"><h2><Music2 size={17} /> Biblioteca</h2><span className="badge">{visibleMedia.length}</span></div>
        <PresetsToolbar area="media" filters={FILTERS} sorts={SORTS} placeholder="Buscar mídia..." />
        {visibleMedia.length ? (
          <ul className={`module-list ${compact}`}>
            {visibleMedia.map((item) => {
              const embed = item.url ? toEmbed(item.url) : null
              return (
                <li key={item.id} className="module-row module-row--media">
                  <div className="module-row__body">
                    <div className="module-row__title">
                      <strong>{item.title}</strong>
                      <span className="status-pill">{KIND_LABEL[item.kind]}</span>
                      <span className={`status-pill status-pill--${item.status === 'done' ? 'done' : item.status === 'doing' ? 'active' : 'paused'}`}>{STATUS_LABEL[item.status]}</span>
                    </div>
                    {item.notes && <p className="module-row__desc">{item.notes}</p>}
                    {embed && <div className="media-embed"><iframe src={embed} title={item.title} loading="lazy" allow="autoplay; clipboard-write; encrypted-media; picture-in-picture" allowFullScreen /></div>}
                    <div className="module-row__actions" style={{ justifyContent: 'flex-start', marginTop: 8 }}>
                      {item.url && <a className="button button--ghost button--sm" href={item.url} target="_blank" rel="noreferrer"><ExternalLink size={14} /> Abrir</a>}
                      <select className="mini-select" value={item.status} onChange={(e) => actions.updateMediaItem(item.id, { status: e.target.value as MediaStatus })}>
                        <option value="planned">Quero</option><option value="doing">Agora</option><option value="done">Feito</option>
                      </select>
                    </div>
                  </div>
                  <div className="module-row__actions"><IconButton label="Excluir" onClick={() => setDeleteFor(item)}><Trash2 size={16} /></IconButton></div>
                </li>
              )
            })}
          </ul>
        ) : (
          <EmptyState
            icon={<Film size={22} />}
            title={state.media.length ? 'Nenhum item corresponde' : 'Nenhum item de mídia'}
            description={state.media.length ? 'Ajuste os filtros ou a busca para ver sua biblioteca.' : 'Adicione links de música, vídeo, podcast ou leitura para acompanhar aqui.'}
          />
        )}
      </section>

      <ConfirmDialog open={!!deleteFor} title={`Excluir “${deleteFor?.title ?? ''}”?`} description="Este item será removido da sua biblioteca." confirmLabel="Excluir" onCancel={() => setDeleteFor(null)} onConfirm={() => { if (deleteFor) actions.deleteMediaItem(deleteFor.id); setDeleteFor(null) }} />
    </div>
  )
}
