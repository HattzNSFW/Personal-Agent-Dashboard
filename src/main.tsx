import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import { WorkspaceProvider } from './state/WorkspaceProvider'
import './styles/tokens.css'
import './styles/global.css'
import './styles/ui.css'
import './styles/layout.css'
import './styles/dashboard.css'
import './styles/charts.css'
import './styles/pages.css'
import './styles/setup.css'
import './styles/settings.css'
import './styles/routines.css'
import './styles/agenda.css'
import './styles/agent.css'
import './styles/modules.css'
import './styles/surface.css'

const root = document.getElementById('root')
if (!root) throw new Error('Elemento #root não encontrado.')

createRoot(root).render(
  <StrictMode>
    <WorkspaceProvider>
      <App />
    </WorkspaceProvider>
  </StrictMode>,
)
