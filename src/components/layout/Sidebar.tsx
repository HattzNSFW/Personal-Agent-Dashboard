import { useMemo, useState, type DragEvent, type ReactNode } from 'react'
import {
  ArrowDown, ArrowUp, CalendarCheck2, CalendarClock, CheckSquare, ChevronDown, ChevronRight, Clock3, Database, Film, LayoutDashboard, MoreHorizontal, PanelLeftClose,
  PanelLeftOpen, Plus, Search, Settings2, Sparkles, Star, Target, Trash2, TrendingUp, Wallet,
} from 'lucide-react'
import type { ID, Page } from '../../types/domain'
import { IconButton } from '../ui/Button'
import { BrandMark } from '../ui/BrandMark'
import { ConfirmDialog } from '../ui/Modal'
import { useWorkspace } from '../../state/context'
import { childrenOf, descendantIds } from '../../lib/tree'

export type View =
  | { kind: 'dashboard' }
  | { kind: 'agenda' }
  | { kind: 'routines' }
  | { kind: 'goals' }
  | { kind: 'habits' }
  | { kind: 'projects' }
  | { kind: 'databases' }
  | { kind: 'finance' }
  | { kind: 'media' }
  | { kind: 'page'; id: ID }
  | { kind: 'settings' }

interface SidebarProps {
  view: View
  onNavigate: (view: View) => void
  onOpenCommand: () => void
  onOpenAI: () => void
}

export function Sidebar({ view, onNavigate, onOpenCommand, onOpenAI }: SidebarProps) {
  const { state, actions } = useWorkspace()
  const { pages, preferences } = state
  const [expanded, setExpanded] = useState<Set<ID>>(new Set())
  const [menuFor, setMenuFor] = useState<ID | null>(null)
  const [deleteFor, setDeleteFor] = useState<Page | null>(null)
  const [dragging, setDragging] = useState<ID | null>(null)
  const [dropTarget, setDropTarget] = useState<{ id: ID; position: 'before' | 'after' | 'inside' } | null>(null)

  const favorites = useMemo(() => pages.filter((page) => page.favorite), [pages])
  const recent = useMemo(() => [...pages].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 4), [pages])
  const roots = useMemo(() => childrenOf(pages, null), [pages])
  const collapsed = preferences.sidebarCollapsed

  const toggleExpanded = (id: ID) => {
    setExpanded((current) => {
      const next = new Set(current)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const handleDrop = (targetId: ID, position: 'before' | 'after' | 'inside', event: DragEvent) => {
    event.preventDefault()
    if (dragging && dragging !== targetId) actions.movePage(dragging, targetId, position)
    setDragging(null)
    setDropTarget(null)
  }

  const renderRow = (page: Page, depth: number) => {
    const hasChildren = pages.some((entry) => entry.parentId === page.id)
    const isOpen = expanded.has(page.id)
    const isActive = view.kind === 'page' && view.id === page.id
    const isDropping = dropTarget?.id === page.id
    return (
      <div key={page.id}>
        <div
          className={`nav-row ${isActive ? 'is-active' : ''} ${isDropping ? `drop-${dropTarget?.position}` : ''}`}
          style={{ paddingLeft: collapsed ? undefined : 8 + depth * 14 }}
          draggable
          onDragStart={() => setDragging(page.id)}
          onDragEnd={() => { setDragging(null); setDropTarget(null) }}
          onDragOver={(event) => {
            event.preventDefault()
            const rect = event.currentTarget.getBoundingClientRect()
            const ratio = (event.clientY - rect.top) / rect.height
            setDropTarget({ id: page.id, position: ratio < 0.25 ? 'before' : ratio > 0.75 ? 'after' : 'inside' })
          }}
          onDragLeave={() => setDropTarget((current) => (current?.id === page.id ? null : current))}
          onDrop={(event) => dropTarget && handleDrop(page.id, dropTarget.position, event)}
        >
          <button
            type="button"
            className={`nav-row__twisty ${hasChildren ? '' : 'is-empty'}`}
            aria-label={isOpen ? 'Recolher' : 'Expandir'}
            onClick={() => toggleExpanded(page.id)}
          >
            {hasChildren ? (isOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />) : <span />}
          </button>
          <button type="button" className="nav-row__main" onClick={() => onNavigate({ kind: 'page', id: page.id })}>
            <span className="nav-row__icon">{page.icon}</span>
            <span className="nav-row__label">{page.title || 'Sem título'}</span>
          </button>
          <div className="nav-row__actions">
            {page.favorite && <Star size={12} className="nav-row__star" fill="currentColor" />}
            <IconButton label={`Opções de ${page.title}`} onClick={() => setMenuFor(menuFor === page.id ? null : page.id)}>
              <MoreHorizontal size={15} />
            </IconButton>
          </div>
          {menuFor === page.id && (
            <div className="row-menu">
              <button onClick={() => { actions.toggleFavorite(page.id); setMenuFor(null) }}>
                <Star size={14} /> {page.favorite ? 'Remover dos favoritos' : 'Adicionar aos favoritos'}
              </button>
              <button onClick={() => { actions.createPage(page.id); setExpanded((c) => new Set(c).add(page.id)); setMenuFor(null) }}>
                <Plus size={14} /> Nova subpágina
              </button>
              <button disabled={!canNudge(page, pages, 'up')} onClick={() => { actions.nudgePage(page.id, 'up'); setMenuFor(null) }}>
                <ArrowUp size={14} /> Mover para cima
              </button>
              <button disabled={!canNudge(page, pages, 'down')} onClick={() => { actions.nudgePage(page.id, 'down'); setMenuFor(null) }}>
                <ArrowDown size={14} /> Mover para baixo
              </button>
              <button className="is-danger" onClick={() => { setDeleteFor(page); setMenuFor(null) }}>
                <Trash2 size={14} /> Excluir
              </button>
            </div>
          )}
        </div>
        {isOpen && childrenOf(pages, page.id).map((child) => renderRow(child, depth + 1))}
      </div>
    )
  }

  return (
    <aside className={`sidebar ${collapsed ? 'sidebar--collapsed' : ''}`}>
      <div className="sidebar__top">
        <button type="button" className="sidebar__brand" onClick={() => onNavigate({ kind: 'dashboard' })}>
          <BrandMark />
          {!collapsed && <span>Personal OS</span>}
        </button>
        <IconButton
          label={collapsed ? 'Expandir sidebar' : 'Recolher sidebar'}
          onClick={() => actions.updatePreferences({ sidebarCollapsed: !collapsed })}
        >
          {collapsed ? <PanelLeftOpen size={17} /> : <PanelLeftClose size={17} />}
        </IconButton>
      </div>

      {!collapsed && (
        <button type="button" className="sidebar__search" onClick={onOpenCommand}>
          <Search size={15} />
          <span>Buscar ou executar…</span>
          <kbd>⌘ K</kbd>
        </button>
      )}
      {collapsed && (
        <IconButton label="Buscar" onClick={onOpenCommand}><Search size={17} /></IconButton>
      )}

      <nav className="sidebar__nav" aria-label="Navegação principal">
        <NavItem icon={<LayoutDashboard size={16} />} label="Início" collapsed={collapsed} active={view.kind === 'dashboard'} onClick={() => onNavigate({ kind: 'dashboard' })} />
        <NavItem icon={<CalendarClock size={16} />} label="Agenda" collapsed={collapsed} active={view.kind === 'agenda'} onClick={() => onNavigate({ kind: 'agenda' })} />
        <NavItem icon={<CalendarCheck2 size={16} />} label="Rotinas" collapsed={collapsed} active={view.kind === 'routines'} onClick={() => onNavigate({ kind: 'routines' })} />
        <NavItem icon={<Target size={16} />} label="Objetivos" collapsed={collapsed} active={view.kind === 'goals'} onClick={() => onNavigate({ kind: 'goals' })} />
        <NavItem icon={<CheckSquare size={16} />} label="Hábitos" collapsed={collapsed} active={view.kind === 'habits'} onClick={() => onNavigate({ kind: 'habits' })} />
        <NavItem icon={<TrendingUp size={16} />} label="Projetos" collapsed={collapsed} active={view.kind === 'projects'} onClick={() => onNavigate({ kind: 'projects' })} />
        <NavItem icon={<Database size={16} />} label="Bases" collapsed={collapsed} active={view.kind === 'databases'} onClick={() => onNavigate({ kind: 'databases' })} />
        <NavItem icon={<Wallet size={16} />} label="Finanças" collapsed={collapsed} active={view.kind === 'finance'} onClick={() => onNavigate({ kind: 'finance' })} />
        <NavItem icon={<Film size={16} />} label="Mídia" collapsed={collapsed} active={view.kind === 'media'} onClick={() => onNavigate({ kind: 'media' })} />
        <NavItem icon={<Sparkles size={16} />} label="Personal AI" collapsed={collapsed} onClick={onOpenAI} />
        <NavItem icon={<Settings2 size={16} />} label="Configurações" collapsed={collapsed} active={view.kind === 'settings'} onClick={() => onNavigate({ kind: 'settings' })} />
      </nav>

      {!collapsed && (
        <div className="sidebar__sections">
          {favorites.length > 0 && (
            <SidebarSection title="Favoritos" action={<Plus size={14} />} onAction={() => actions.createPage()}>
              {favorites.map((page) => (
                <button
                  key={page.id}
                  type="button"
                  className={`simple-row ${view.kind === 'page' && view.id === page.id ? 'is-active' : ''}`}
                  onClick={() => onNavigate({ kind: 'page', id: page.id })}
                >
                  <span>{page.icon}</span> {page.title}
                </button>
              ))}
            </SidebarSection>
          )}
          <SidebarSection title="Recentes" action={null}>
            {recent.map((page) => (
              <button
                key={page.id}
                type="button"
                className={`simple-row ${view.kind === 'page' && view.id === page.id ? 'is-active' : ''}`}
                onClick={() => onNavigate({ kind: 'page', id: page.id })}
              >
                <Clock3 size={13} /> {page.icon} {page.title}
              </button>
            ))}
            {recent.length === 0 && <p className="sidebar__hint">Páginas que você visitar aparecem aqui.</p>}
          </SidebarSection>
          <SidebarSection title="Espaços" action={<Plus size={14} />} onAction={() => actions.createPage()}>
            {roots.length ? roots.map((page) => renderRow(page, 0)) : (
              <p className="sidebar__hint">Nenhuma página ainda. Crie a primeira com +.</p>
            )}
          </SidebarSection>
        </div>
      )}

      {collapsed && (
        <div className="sidebar__collapsed-pages">
          {roots.map((page) => (
            <IconButton key={page.id} label={page.title} active={view.kind === 'page' && view.id === page.id} onClick={() => onNavigate({ kind: 'page', id: page.id })}>
              <span>{page.icon}</span>
            </IconButton>
          ))}
          <IconButton label="Nova página" onClick={() => actions.createPage()}><Plus size={17} /></IconButton>
        </div>
      )}

      <ConfirmDialog
        open={deleteFor !== null}
        title={`Excluir “${deleteFor?.title ?? ''}”?`}
        description="Esta ação exclui a página, suas subpáginas e todos os blocos. Não é possível desfazer."
        confirmLabel="Excluir"
        onCancel={() => setDeleteFor(null)}
        onConfirm={() => {
          if (deleteFor) {
            if (view.kind === 'page' && descendantIds(pages, deleteFor.id).includes(view.id)) {
              onNavigate({ kind: 'dashboard' })
            }
            if (view.kind === 'page' && view.id === deleteFor.id) onNavigate({ kind: 'dashboard' })
            actions.deletePage(deleteFor.id)
            actions.notify('Página excluída.')
          }
          setDeleteFor(null)
        }}
      />
    </aside>
  )
}

function canNudge(page: Page, pages: Page[], direction: 'up' | 'down'): boolean {
  const siblings = childrenOf(pages, page.parentId)
  const index = siblings.findIndex((entry) => entry.id === page.id)
  return direction === 'up' ? index > 0 : index >= 0 && index < siblings.length - 1
}

function NavItem({ icon, label, collapsed, active = false, onClick }: {
  icon: ReactNode; label: string; collapsed: boolean; active?: boolean; onClick: () => void
}) {
  if (collapsed) {
    return <IconButton label={label} active={active} onClick={onClick}>{icon}</IconButton>
  }
  return (
    <button type="button" className={`nav-item ${active ? 'is-active' : ''}`} onClick={onClick}>
      {icon}<span>{label}</span>
    </button>
  )
}

function SidebarSection({ title, action, onAction, children }: {
  title: string; action: ReactNode; onAction?: () => void; children: ReactNode
}) {
  return (
    <section className="sidebar__section">
      <div className="sidebar__section-head">
        <span>{title}</span>
        {action && <button type="button" aria-label={`Adicionar em ${title}`} onClick={onAction}>{action}</button>}
      </div>
      {children}
    </section>
  )
}
