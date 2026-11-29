import { ChevronRight, MoonStar, Redo2, Sparkles, Star, Undo2 } from 'lucide-react'
import type { Page } from '../../types/domain'
import { IconButton } from '../ui/Button'
import { useWorkspace } from '../../state/context'
import type { View } from './Sidebar'

const THEME_ORDER = ['obsidian', 'dark', 'midnight', 'light', 'pearl', 'lavender', 'sage'] as const

interface TopbarProps {
  view: View
  page: Page | null
  ancestors: Page[]
  onNavigate: (view: View) => void
  onOpenAI: () => void
}

export function Topbar({ view, page, ancestors, onNavigate, onOpenAI }: TopbarProps) {
  const { state, actions, canUndo, canRedo } = useWorkspace()

  const cycleTheme = () => {
    const index = THEME_ORDER.indexOf(state.preferences.theme)
    actions.updatePreferences({ theme: THEME_ORDER[(index + 1) % THEME_ORDER.length] })
  }

  return (
    <header className="topbar">
      <div className="topbar__left">
        <div className="breadcrumbs">
          <button type="button" onClick={() => onNavigate({ kind: 'dashboard' })}>Início</button>
          {view.kind === 'page' && ancestors.map((ancestor) => (
            <span key={ancestor.id} className="breadcrumbs__part">
              <ChevronRight size={13} />
              <button type="button" onClick={() => onNavigate({ kind: 'page', id: ancestor.id })}>{ancestor.title}</button>
            </span>
          ))}
          {view.kind === 'page' && page && (
            <span className="breadcrumbs__part">
              <ChevronRight size={13} />
              <span className="breadcrumbs__current">{page.icon} {page.title}</span>
            </span>
          )}
          {view.kind === 'agenda' && (
            <span className="breadcrumbs__part"><ChevronRight size={13} /><span className="breadcrumbs__current">Agenda</span></span>
          )}
          {view.kind === 'routines' && (
            <span className="breadcrumbs__part"><ChevronRight size={13} /><span className="breadcrumbs__current">Rotinas</span></span>
          )}
          {view.kind === 'settings' && (
            <span className="breadcrumbs__part"><ChevronRight size={13} /><span className="breadcrumbs__current">Configurações</span></span>
          )}
        </div>
      </div>

      <div className="topbar__right">
        <IconButton label="Desfazer" title="Desfazer (até 3 passos)" disabled={!canUndo} onClick={actions.undo}>
          <Undo2 size={17} />
        </IconButton>
        <IconButton label="Refazer" title="Refazer" disabled={!canRedo} onClick={actions.redo}>
          <Redo2 size={17} />
        </IconButton>
        <IconButton label="Alternar tema" title={`Tema: ${state.preferences.theme}`} onClick={cycleTheme}>
          <MoonStar size={17} />
        </IconButton>
        <IconButton label="Abrir Personal AI" onClick={onOpenAI}><Sparkles size={17} /></IconButton>
        {page && (
          <IconButton label={page.favorite ? 'Remover dos favoritos' : 'Adicionar aos favoritos'} active={page.favorite} onClick={() => actions.toggleFavorite(page.id)}>
            <Star size={17} fill={page.favorite ? 'currentColor' : 'none'} />
          </IconButton>
        )}
      </div>
    </header>
  )
}
