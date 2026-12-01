import { useCallback, useEffect, useMemo, useState } from 'react'
import { CalendarCheck2, CalendarClock, Home, Search, Settings2, Sparkles } from 'lucide-react'
import { Sidebar, type View } from './components/layout/Sidebar'
import { Topbar } from './components/layout/Topbar'
import { CommandPalette } from './components/layout/CommandPalette'
import { Toast } from './components/ui/Toast'
import { BrandMark } from './components/ui/BrandMark'
import { PersonalSetup } from './features/onboarding/PersonalSetup'
import { Dashboard } from './features/dashboard/Dashboard'
import { AgendaView } from './features/agenda/AgendaView'
import { RoutinesView } from './features/routines/RoutinesView'
import { GoalsView } from './features/goals/GoalsView'
import { HabitsView } from './features/habits/HabitsView'
import { ProjectsView } from './features/projects/ProjectsView'
import { DatabasesView } from './features/databases/DatabasesView'
import { FinanceView } from './features/finance/FinanceView'
import { MediaView } from './features/media/MediaView'
import { PageView } from './features/pages/PageView'
import { SettingsView } from './features/settings/SettingsView'
import { AIPanel } from './features/ai/AIPanel'
import { useWorkspace } from './state/context'
import type { Page } from './types/domain'

export default function App() {
  const { state } = useWorkspace()
  const [view, setView] = useState<View>({ kind: 'dashboard' })
  const [commandOpen, setCommandOpen] = useState(false)
  const [aiOpen, setAIOpen] = useState(false)

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setCommandOpen((current) => !current)
      }
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [])

  const navigate = useCallback((next: View) => {
    setView(next)
    document.querySelector('.content-scroll')?.scrollTo({ top: 0 })
  }, [])

  const page = view.kind === 'page' ? state.pages.find((entry) => entry.id === view.id) ?? null : null
  const ancestors = useMemo<Page[]>(() => {
    const chain: Page[] = []
    let current = page?.parentId ?? null
    while (current) {
      const parent = state.pages.find((entry) => entry.id === current)
      if (!parent) break
      chain.unshift(parent)
      current = parent.parentId
    }
    return chain
  }, [page, state.pages])

  if (!state.ready) {
    return (
      <div className="loading-screen">
        <BrandMark className="brand-mark--large" />
        <p>Preparando seu espaço…</p>
      </div>
    )
  }

  if (!state.setup.completed) {
    return (
      <>
        <PersonalSetup />
        <Toast />
      </>
    )
  }

  return (
    <div className={`app-shell ${state.preferences.sidebarCollapsed ? 'is-collapsed' : ''}`}>
      <Sidebar view={view} onNavigate={navigate} onOpenCommand={() => setCommandOpen(true)} onOpenAI={() => setAIOpen(true)} />
      <div className="main-area">
        <Topbar
          view={view}
          page={page}
          ancestors={ancestors}
          onNavigate={navigate}
          onOpenAI={() => setAIOpen(true)}
        />
        <main className="content-scroll" data-accent={state.preferences.accentByArea[view.kind === 'page' ? 'pages' : view.kind] ?? undefined}>
          {view.kind === 'dashboard' && <Dashboard onNavigate={navigate} onOpenAI={() => setAIOpen(true)} />}
          {view.kind === 'agenda' && <AgendaView onOpenAI={() => setAIOpen(true)} />}
          {view.kind === 'routines' && <RoutinesView />}
          {view.kind === 'goals' && <GoalsView />}
          {view.kind === 'habits' && <HabitsView />}
          {view.kind === 'projects' && <ProjectsView />}
          {view.kind === 'databases' && <DatabasesView />}
          {view.kind === 'finance' && <FinanceView />}
          {view.kind === 'media' && <MediaView />}
          {view.kind === 'page' && <PageView id={view.id} onNavigate={navigate} />}
          {view.kind === 'settings' && <SettingsView />}
        </main>
      </div>

      <nav className="mobile-nav" aria-label="Navegação móvel">
        <button type="button" className={view.kind === 'dashboard' ? 'is-active' : ''} onClick={() => navigate({ kind: 'dashboard' })}>
          <Home size={18} /><span>Início</span>
        </button>
        <button type="button" className={view.kind === 'agenda' ? 'is-active' : ''} onClick={() => navigate({ kind: 'agenda' })}>
          <CalendarClock size={18} /><span>Agenda</span>
        </button>
        <button type="button" className={view.kind === 'routines' ? 'is-active' : ''} onClick={() => navigate({ kind: 'routines' })}>
          <CalendarCheck2 size={18} /><span>Rotinas</span>
        </button>
        <button type="button" onClick={() => setCommandOpen(true)}>
          <Search size={18} /><span>Buscar</span>
        </button>
        <button type="button" onClick={() => setAIOpen(true)}>
          <Sparkles size={18} /><span>IA</span>
        </button>
        <button type="button" className={view.kind === 'settings' ? 'is-active' : ''} onClick={() => navigate({ kind: 'settings' })}>
          <Settings2 size={18} /><span>Ajustes</span>
        </button>
      </nav>

      <CommandPalette open={commandOpen} onClose={() => setCommandOpen(false)} onNavigate={navigate} />
      <div data-accent={state.preferences.accentByArea.ai ?? undefined}>
        <AIPanel
          open={aiOpen}
          onClose={() => setAIOpen(false)}
          onOpenSettings={() => navigate({ kind: 'settings' })}
        />
      </div>
      <Toast />
    </div>
  )
}
