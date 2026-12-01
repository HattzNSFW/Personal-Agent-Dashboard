import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { CalendarCheck2, CalendarClock, CheckSquare, CornerDownLeft, Database, FileText, Film, Home, MoonStar, Plus, Search, Settings2, Target, TrendingUp, Wallet } from 'lucide-react'
import type { Page } from '../../types/domain'
import { useWorkspace } from '../../state/context'
import type { View } from './Sidebar'

type CommandItem =
  | { kind: 'command'; id: string; label: string; hint: string; icon: ReactNode; run: () => void }
  | { kind: 'page'; id: string; page: Page }

interface CommandPaletteProps {
  open: boolean
  onClose: () => void
  onNavigate: (view: View) => void
}

export function CommandPalette({ open, onClose, onNavigate }: CommandPaletteProps) {
  const { state, actions } = useWorkspace()
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (open) {
      setQuery('')
      setSelected(0)
      const frame = requestAnimationFrame(() => inputRef.current?.focus())
      return () => cancelAnimationFrame(frame)
    }
  }, [open])

  const items = useMemo<CommandItem[]>(() => {
    const term = query.trim().toLocaleLowerCase('pt-BR')
    const commands: CommandItem[] = [
      { kind: 'command', id: 'new-page', label: 'Criar nova página', hint: 'Ação', icon: <Plus size={16} />, run: () => {
        const id = actions.createPage()
        onNavigate({ kind: 'page', id })
      } },
      { kind: 'command', id: 'home', label: 'Ir para o início', hint: 'Navegação', icon: <Home size={16} />, run: () => onNavigate({ kind: 'dashboard' }) },
      { kind: 'command', id: 'agenda', label: 'Abrir agenda', hint: 'Navegação', icon: <CalendarClock size={16} />, run: () => onNavigate({ kind: 'agenda' }) },
      { kind: 'command', id: 'routines', label: 'Abrir rotinas', hint: 'Navegação', icon: <CalendarCheck2 size={16} />, run: () => onNavigate({ kind: 'routines' }) },
      { kind: 'command', id: 'goals', label: 'Abrir objetivos', hint: 'Navegação', icon: <Target size={16} />, run: () => onNavigate({ kind: 'goals' }) },
      { kind: 'command', id: 'habits', label: 'Abrir hábitos', hint: 'Navegação', icon: <CheckSquare size={16} />, run: () => onNavigate({ kind: 'habits' }) },
      { kind: 'command', id: 'projects', label: 'Abrir projetos', hint: 'Navegação', icon: <TrendingUp size={16} />, run: () => onNavigate({ kind: 'projects' }) },
      { kind: 'command', id: 'databases', label: 'Abrir bases de dados', hint: 'Navegação', icon: <Database size={16} />, run: () => onNavigate({ kind: 'databases' }) },
      { kind: 'command', id: 'finance', label: 'Abrir finanças', hint: 'Navegação', icon: <Wallet size={16} />, run: () => onNavigate({ kind: 'finance' }) },
      { kind: 'command', id: 'media', label: 'Abrir mídia', hint: 'Navegação', icon: <Film size={16} />, run: () => onNavigate({ kind: 'media' }) },
      { kind: 'command', id: 'settings', label: 'Abrir configurações', hint: 'Navegação', icon: <Settings2 size={16} />, run: () => onNavigate({ kind: 'settings' }) },
      { kind: 'command', id: 'theme', label: 'Alternar tema', hint: 'Aparência', icon: <MoonStar size={16} />, run: () => actions.notify(`Tema atual: ${state.preferences.theme}. Escolha outro em Configurações.`) },
    ]
    const pages: CommandItem[] = state.pages.map((page) => ({ kind: 'page', id: page.id, page }))
    const all = [...commands, ...pages]
    if (!term) return all
    return all.filter((item) => {
      if (item.kind === 'command') return item.label.toLocaleLowerCase('pt-BR').includes(term)
      const blockText = state.blocks
        .filter((block) => block.pageId === item.page.id)
        .map((block) => block.text)
        .join(' ')
        .toLocaleLowerCase('pt-BR')
      return `${item.page.title} ${item.page.description} ${blockText}`.toLocaleLowerCase('pt-BR').includes(term)
    })
  }, [query, state.pages, state.blocks, state.preferences.theme, actions, onNavigate])

  useEffect(() => setSelected(0), [query])

  if (!open) return null

  const activate = (item: CommandItem) => {
    if (item.kind === 'command') item.run()
    else onNavigate({ kind: 'page', id: item.page.id })
    onClose()
  }

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape') onClose()
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setSelected((current) => Math.min(current + 1, items.length - 1))
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault()
      setSelected((current) => Math.max(current - 1, 0))
    }
    if (event.key === 'Enter' && items[selected]) {
      event.preventDefault()
      activate(items[selected])
    }
  }

  return createPortal(
    <div className="command-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <div className="command" role="dialog" aria-modal="true" aria-label="Busca e comandos" onKeyDown={onKeyDown}>
        <div className="command__input">
          <Search size={18} />
          <input
            ref={inputRef}
            value={query}
            placeholder="Buscar páginas ou executar um comando…"
            aria-label="Buscar"
            onChange={(event) => setQuery(event.target.value)}
          />
          <kbd>ESC</kbd>
        </div>
        <div className="command__results">
          {items.length === 0 && <p className="command__empty">Nenhum resultado para “{query}”.</p>}
          {items.map((item, index) => (
            <button
              key={item.id}
              type="button"
              className={`command__item ${selected === index ? 'is-selected' : ''}`}
              onMouseEnter={() => setSelected(index)}
              onClick={() => activate(item)}
            >
              <span className="command__item-icon">
                {item.kind === 'command' ? item.icon : <FileText size={16} />}
              </span>
              <span>{item.kind === 'command' ? item.label : `${item.page.icon}  ${item.page.title}`}</span>
              <small>{item.kind === 'command' ? item.hint : 'Página'}</small>
              {selected === index && <CornerDownLeft size={14} />}
            </button>
          ))}
        </div>
      </div>
    </div>,
    document.body,
  )
}
