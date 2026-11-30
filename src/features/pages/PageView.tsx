import { useMemo, useState } from 'react'
import { ImageIcon, Plus, Trash2 } from 'lucide-react'
import type { ID, PageProperty } from '../../types/domain'
import { Button, IconButton } from '../../components/ui/Button'
import { EmptyState, Input } from '../../components/ui/Controls'
import { EmojiPicker } from '../../components/ui/EmojiPicker'
import { PresetsToolbar } from '../../components/ui/PresetsToolbar'
import { useWorkspace } from '../../state/context'
import { createId } from '../../lib/id'
import { childrenOf } from '../../lib/tree'
import { matchesQuery, sortBy, useViewPresets } from '../../lib/viewPresets'
import { Banner } from './Banner'
import { BannerEditor } from './BannerEditor'
import { BlockEditor } from './BlockEditor'
import type { View } from '../../components/layout/Sidebar'

interface PageViewProps {
  id: ID
  onNavigate: (view: View) => void
}

const FILTERS = [
  { id: 'all', label: 'Todas' },
  { id: 'favorites', label: 'Favoritas' },
  { id: 'recent', label: 'Recentes' },
]

const SORTS = [
  { id: 'recent', label: 'Recentes' },
  { id: 'name', label: 'Nome' },
  { id: 'updated', label: 'Atualizadas' },
]

const RECENT_WINDOW = 7 * 24 * 60 * 60 * 1000

export function PageView({ id, onNavigate }: PageViewProps) {
  const { state, actions } = useWorkspace()
  const { filter, sort, query, density } = useViewPresets('pages').view
  const [bannerOpen, setBannerOpen] = useState(false)
  const [newProperty, setNewProperty] = useState(false)
  const [propertyDraft, setPropertyDraft] = useState({ key: '', value: '' })
  const page = state.pages.find((entry) => entry.id === id)

  const visiblePages = useMemo(() => {
    const cutoff = Date.now() - RECENT_WINDOW
    const filtered = state.pages.filter((entry) => {
      if (filter === 'favorites' && !entry.favorite) return false
      if (filter === 'recent' && entry.updatedAt < cutoff) return false
      return matchesQuery(query, [
        entry.title,
        entry.icon,
        entry.description,
        ...entry.properties.flatMap((property) => [property.key, property.value]),
      ])
    })
    return sortBy(filtered, sort, {
      recent: (entry) => entry.createdAt,
      name: (entry) => entry.title,
      updated: (entry) => entry.updatedAt,
    })
  }, [state.pages, filter, sort, query])

  const compact = density === 'compact' ? 'is-compact' : ''

  if (!page) {
    return (
      <div className="content-inner">
        <EmptyState
          icon={<span>📄</span>}
          title="Página não encontrada"
          description="Ela pode ter sido excluída ou o link pode estar desatualizado."
          action={<Button variant="primary" onClick={() => onNavigate({ kind: 'dashboard' })}>Voltar ao início</Button>}
        />
      </div>
    )
  }

  const childCount = childrenOf(state.pages, page.id).length
  const updateProperty = (propertyId: string, patch: Partial<PageProperty>) => {
    actions.updatePage(page.id, {
      properties: page.properties.map((property) =>
        property.id === propertyId ? { ...property, ...patch } : property,
      ),
    })
  }

  const addProperty = () => {
    if (!propertyDraft.key.trim()) return
    actions.updatePage(page.id, {
      properties: [...page.properties, { id: createId('prop'), key: propertyDraft.key.trim(), value: propertyDraft.value }],
    })
    setPropertyDraft({ key: '', value: '' })
    setNewProperty(false)
  }

  return (
    <div className="content-inner page-view">
      <div className="page-header">
        {page.banner ? (
          <div className={`page-header__cover banner--${page.banner.ratio}`}>
            <Banner config={page.banner} />
            <button type="button" className="page-header__cover-edit" onClick={() => setBannerOpen(true)}>
              <ImageIcon size={14} /> Editar capa
            </button>
          </div>
        ) : (
          <button type="button" className="page-header__cover page-header__cover--empty" onClick={() => setBannerOpen(true)}>
            <ImageIcon size={15} /> Adicionar capa
          </button>
        )}

        <div className={`page-header__body ${page.banner ? 'has-cover' : ''}`}>
          <div className="page-header__title-row">
            <EmojiPicker value={page.icon} onChange={(icon) => actions.updatePage(page.id, { icon })} label="Escolher ícone da página" />
            <input
              className="page-header__title"
              value={page.title}
              placeholder="Sem título"
              aria-label="Título da página"
              onChange={(event) => actions.updatePage(page.id, { title: event.target.value })}
            />
          </div>
          <textarea
            className="page-header__description"
            value={page.description}
            placeholder="Adicione uma descrição (opcional)"
            aria-label="Descrição da página"
            rows={1}
            onChange={(event) => actions.updatePage(page.id, { description: event.target.value })}
          />
          <div className="page-header__meta">
            <span>{childCount} {childCount === 1 ? 'subpágina' : 'subpáginas'}</span>
            <button type="button" onClick={() => {
              const childId = actions.createPage(page.id)
              onNavigate({ kind: 'page', id: childId })
            }}>
              <Plus size={13} /> Nova subpágina
            </button>
          </div>
        </div>
      </div>

      <section className="module-card page-explorer">
        <div className="module-card__head"><h2>Páginas</h2><span className="badge">{visiblePages.length}</span></div>
        <PresetsToolbar area="pages" filters={FILTERS} sorts={SORTS} placeholder="Buscar páginas..." />
        {visiblePages.length ? (
          <ul className={`module-list ${compact}`}>
            {visiblePages.map((entry) => (
              <li key={entry.id} className={`module-row ${entry.id === page.id ? 'is-active' : ''}`}>
                <button type="button" className="page-explorer__link" onClick={() => onNavigate({ kind: 'page', id: entry.id })}>
                  <span aria-hidden="true">{entry.icon}</span>
                  <span className="module-row__body">
                    <strong>{entry.title}</strong>
                    <small className="muted">{entry.description || 'Sem descrição'}</small>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState
            icon={<span>📄</span>}
            title="Nenhuma página corresponde"
            description="Ajuste os filtros ou a busca para encontrar outra página."
          />
        )}
      </section>

      {(page.properties.length > 0 || newProperty) && (
        <section className="page-properties">
          <h2>Propriedades</h2>
          {page.properties.map((property) => (
            <div className="property-row" key={property.id}>
              <input value={property.key} aria-label="Nome da propriedade" onChange={(event) => updateProperty(property.id, { key: event.target.value })} />
              <input value={property.value} aria-label="Valor da propriedade" placeholder="Valor" onChange={(event) => updateProperty(property.id, { value: event.target.value })} />
              <IconButton label={`Remover propriedade ${property.key}`} onClick={() => actions.updatePage(page.id, {
                properties: page.properties.filter((entry) => entry.id !== property.id),
              })}><Trash2 size={14} /></IconButton>
            </div>
          ))}
          {newProperty && (
            <div className="property-row">
              <Input value={propertyDraft.key} placeholder="Nome (ex.: Prazo)" aria-label="Nome da nova propriedade" onChange={(event) => setPropertyDraft((draft) => ({ ...draft, key: event.target.value }))} />
              <Input value={propertyDraft.value} placeholder="Valor" aria-label="Valor da nova propriedade" onChange={(event) => setPropertyDraft((draft) => ({ ...draft, value: event.target.value }))} />
              <Button size="sm" variant="primary" onClick={addProperty}>Adicionar</Button>
              <IconButton label="Cancelar" onClick={() => setNewProperty(false)}><Trash2 size={14} /></IconButton>
            </div>
          )}
        </section>
      )}

      <section className="page-content">
        <BlockEditor pageId={page.id} />
      </section>

      {!newProperty && page.properties.length === 0 && (
        <button type="button" className="page-add-property" onClick={() => setNewProperty(true)}>
          <Plus size={14} /> Adicionar propriedade
        </button>
      )}

      <BannerEditor
        open={bannerOpen}
        value={page.banner}
        onClose={() => setBannerOpen(false)}
        onSave={(banner) => actions.updatePage(page.id, { banner })}
      />
    </div>
  )
}
