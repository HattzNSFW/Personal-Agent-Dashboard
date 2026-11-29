import { useRef, useState } from 'react'
import { Download, RotateCcw, Sparkles, Upload } from 'lucide-react'
import type { AccentColor, AreaId, BackupFile, FontName, ThemeName } from '../../types/domain'
import { Button } from '../../components/ui/Button'
import { Toggle } from '../../components/ui/Controls'
import { ConfirmDialog } from '../../components/ui/Modal'
import { downloadBackup, readBackupFile } from '../../lib/backup'
import { useWorkspace } from '../../state/context'

const THEMES: Array<{ id: ThemeName; label: string; description: string }> = [
  { id: 'obsidian', label: 'Obsidian', description: 'Dark luxury, contraste refinado' },
  { id: 'dark', label: 'Dark', description: 'Escuro equilibrado' },
  { id: 'midnight', label: 'Midnight', description: 'Azul profundo' },
  { id: 'light', label: 'Light', description: 'Claro e limpo' },
  { id: 'pearl', label: 'Pearl', description: 'Quente e suave' },
  { id: 'lavender', label: 'Lavender', description: 'Violeta discreto' },
  { id: 'sage', label: 'Sage', description: 'Verde sereno' },
]

const ACCENTS: Array<{ id: AccentColor; label: string; color: string }> = [
  { id: 'blue', label: 'Azul', color: '#8fa8ff' },
  { id: 'silver', label: 'Prata', color: '#b8c0cc' },
  { id: 'violet', label: 'Violeta', color: '#a89bff' },
  { id: 'emerald', label: 'Esmeralda', color: '#7ccba0' },
  { id: 'amber', label: 'Âmbar', color: '#e0b15e' },
  { id: 'rose', label: 'Rosé', color: '#e79ab0' },
  { id: 'cyan', label: 'Ciano', color: '#76c7d6' },
]

const FONTS: Array<{ id: FontName; label: string; description: string }> = [
  { id: 'system', label: 'Sistema', description: 'Padrão do seu dispositivo' },
  { id: 'inter', label: 'Inter', description: 'Moderna e limpa' },
  { id: 'manrope', label: 'Manrope', description: 'Suave e arredondada' },
  { id: 'dm-sans', label: 'DM Sans', description: 'Geométrica e amigável' },
  { id: 'serif', label: 'Lora', description: 'Serif elegante' },
]

const AREAS: Array<{ id: AreaId; label: string }> = [
  { id: 'dashboard', label: 'Dashboard' },
  { id: 'pages', label: 'Páginas' },
  { id: 'routines', label: 'Rotinas' },
  { id: 'agenda', label: 'Agenda' },
  { id: 'goals', label: 'Objetivos' },
  { id: 'habits', label: 'Hábitos' },
  { id: 'projects', label: 'Projetos' },
  { id: 'databases', label: 'Bases' },
  { id: 'finance', label: 'Finanças' },
  { id: 'media', label: 'Mídia' },
  { id: 'settings', label: 'Configurações' },
  { id: 'ai', label: 'Personal AI' },
]

export function SettingsView() {
  const { state, actions } = useWorkspace()
  const { preferences } = state
  const [pendingBackup, setPendingBackup] = useState<{ file: File; backup: BackupFile } | null>(null)
  const [resetOpen, setResetOpen] = useState(false)
  const [setupOpen, setSetupOpen] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  const handleExport = async () => {
    try {
      downloadBackup(await actions.exportBackup())
      actions.notify('Backup exportado.')
    } catch {
      actions.notify('Não foi possível exportar o backup.')
    }
  }

  const handleImport = async (file: File | undefined) => {
    if (!file) return
    try {
      const backup = await readBackupFile(file)
      setPendingBackup({ file, backup })
    } catch (error) {
      actions.notify(error instanceof Error ? error.message : 'Backup inválido.')
    }
  }

  return (
    <div className="content-inner settings">
      <header className="settings__header">
        <span className="eyebrow">Personal OS</span>
        <h1>Configurações</h1>
        <p>Aparência, dados e integrações ficam sob seu controle, neste dispositivo.</p>
      </header>

      <section className="settings__section">
        <div className="settings__section-head">
          <h2>Aparência</h2>
          <p>Escolha o tema. A consistência dos tokens é preservada em todos eles.</p>
        </div>
        <div className="theme-grid">
          {THEMES.map((theme) => (
            <button
              key={theme.id}
              type="button"
              className={`theme-card ${preferences.theme === theme.id ? 'is-active' : ''}`}
              onClick={() => actions.updatePreferences({ theme: theme.id })}
            >
              <div className="theme-preview" data-theme={theme.id}>
                <span className="theme-preview__sidebar" />
                <span className="theme-preview__body">
                  <span className="theme-preview__line" />
                  <span className="theme-preview__line is-short" />
                  <span className="theme-preview__card" />
                </span>
              </div>
              <strong>{theme.label}</strong>
              <small>{theme.description}</small>
            </button>
          ))}
        </div>
        <div className="settings__subsection">
          <h3>Cor de destaque</h3>
          <p>Personalize o accent do sistema sem perder consistência.</p>
          <div className="accent-grid">
            {ACCENTS.map((accent) => (
              <button
                key={accent.id}
                type="button"
                className={`accent-swatch ${preferences.accent === accent.id ? 'is-active' : ''}`}
                onClick={() => actions.updatePreferences({ accent: accent.id })}
                aria-label={`Accent ${accent.label}`}
                title={accent.label}
              >
                <span style={{ background: accent.color }} />
                <small>{accent.label}</small>
              </button>
            ))}
          </div>
        </div>
        <div className="settings__subsection">
          <h3>Acento por área</h3>
          <p>Opcional: defina um accent diferente para áreas específicas. Se vazio, usa o accent global.</p>
          <div className="area-accent-grid">
            {AREAS.map((area) => {
              const value = preferences.accentByArea[area.id] ?? ''
              return (
                <label key={area.id} className="area-accent-row">
                  <span>{area.label}</span>
                  <select
                    value={value}
                    onChange={(e) => {
                      const next = e.target.value as AccentColor | ''
                      const accentByArea = { ...preferences.accentByArea }
                      if (next) accentByArea[area.id] = next
                      else delete accentByArea[area.id]
                      actions.updatePreferences({ accentByArea })
                    }}
                  >
                    <option value="">Padrão (global)</option>
                    {ACCENTS.map((accent) => <option key={accent.id} value={accent.id}>{accent.label}</option>)}
                  </select>
                </label>
              )
            })}
          </div>
        </div>
        <div className="settings__subsection">
          <h3>Fonte</h3>
          <p>Escolha a tipografia do app.</p>
          <div className="font-grid">
            {FONTS.map((font) => (
              <button
                key={font.id}
                type="button"
                className={`font-card ${preferences.font === font.id ? 'is-active' : ''}`}
                onClick={() => actions.updatePreferences({ font: font.id })}
                data-font={font.id}
              >
                <strong>{font.label}</strong>
                <small>{font.description}</small>
              </button>
            ))}
          </div>
        </div>
        <div className="settings__toggles">
          <Toggle
            label="Sidebar recolhida"
            description="Começa com a navegação reduzida a ícones."
            checked={preferences.sidebarCollapsed}
            onChange={(sidebarCollapsed) => actions.updatePreferences({ sidebarCollapsed })}
          />
        </div>
      </section>

      <section className="settings__section">
        <div className="settings__section-head">
          <h2>Backup e restauração</h2>
          <p>Os dados ficam no IndexedDB deste navegador. Exporte cópias regularmente.</p>
        </div>
        <div className="settings__actions">
          <Button icon={<Download size={16} />} onClick={() => void handleExport()}>Exportar backup</Button>
          <Button icon={<Upload size={16} />} onClick={() => fileRef.current?.click()}>Restaurar backup</Button>
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            className="sr-only"
            onChange={(event) => {
              void handleImport(event.target.files?.[0])
              event.target.value = ''
            }}
          />
        </div>
        <p className="settings__note">
          Restaurar substitui páginas, blocos, arquivos e preferências atuais. O arquivo é validado antes de qualquer alteração.
        </p>
        <div className="settings__actions">
          <Button variant="danger" icon={<RotateCcw size={16} />} onClick={() => setResetOpen(true)}>Recomeçar do zero</Button>
        </div>
      </section>

      <section className="settings__section">
        <div className="settings__section-head">
          <h2>Personal Setup</h2>
          <p>Revise as respostas e gere outra estrutura quando quiser testar o questionário novamente.</p>
        </div>
        <div className="settings__actions">
          <Button icon={<Sparkles size={16} />} onClick={() => setSetupOpen(true)}>Refazer Personal Setup</Button>
        </div>
        <p className="settings__note">
          Abrir o questionário não apaga nada. Suas páginas atuais ficam intactas até você concluir; ao criar o novo espaço, elas são substituídas.
        </p>
      </section>

      <section className="settings__section">
        <div className="settings__section-head">
          <h2>Personal AI</h2>
          <p>As respostas vêm do serviço de IA do Personal OS. Não há chave, modelo ou endereço para configurar.</p>
        </div>
        <p className="settings__note">
          O texto da conversa e, se permitido abaixo, um resumo do espaço são enviados ao serviço de IA para gerar a resposta. Nenhuma credencial fica no navegador, e toda alteração só acontece depois da sua confirmação no chat.
        </p>
        <p className="settings__note">
          O estilo das respostas (Amigável, Direto ou Detalhista) fica em <strong>Personal AI → Ferramentas → Como ela fala</strong>.
        </p>
        <div className="settings__toggles">
          <Toggle label="Permitir leitura de dados" description="Permite enviar um resumo de páginas, tarefas, rotinas e agenda junto com a mensagem." checked={preferences.aiPermissions.readData} onChange={(value) => actions.updatePermission('readData', value)} />
          <Toggle label="Permitir sugestões" description="Permite que a Personal AI sugira ações e mudanças no seu espaço." checked={preferences.aiPermissions.suggestions} onChange={(value) => actions.updatePermission('suggestions', value)} />
          <Toggle label="Permitir escrita" description="Ações seguras podem ser aplicadas automaticamente; ações destrutivas ou ambíguas pedem confirmação." checked={preferences.aiPermissions.writeData} onChange={(value) => actions.updatePermission('writeData', value)} />
          <Toggle label="Operações destrutivas" description="Ações destrutivas só acontecem com sua confirmação explícita." checked={preferences.aiPermissions.destructive} onChange={(value) => actions.updatePermission('destructive', value)} />
        </div>
      </section>

      <ConfirmDialog
        open={pendingBackup !== null}
        title="Restaurar backup?"
        description={`O arquivo contém ${pendingBackup?.backup.data.pages.length ?? 0} páginas, ${pendingBackup?.backup.data.blocks.length ?? 0} blocos e ${pendingBackup?.backup.data.assets.length ?? 0} arquivos. Todos os dados atuais serão substituídos.`}
        confirmLabel="Restaurar"
        onCancel={() => setPendingBackup(null)}
        onConfirm={() => {
          if (pendingBackup) {
            actions.importBackup(pendingBackup.file)
              .then(() => actions.notify('Backup restaurado com sucesso.'))
              .catch((error: unknown) => actions.notify(error instanceof Error ? error.message : 'Não foi possível restaurar o backup.'))
          }
          setPendingBackup(null)
        }}
      />

      <ConfirmDialog
        open={setupOpen}
        title="Refazer o Personal Setup?"
        description="O questionário será aberto novamente. Suas páginas atuais ficam intactas até você criar um novo espaço; ao concluir, elas serão substituídas pelo novo plano. Exporte um backup se quiser guardar tudo."
        confirmLabel="Refazer questionário"
        onCancel={() => setSetupOpen(false)}
        onConfirm={() => {
          actions.reopenSetup()
          actions.notify('Questionário reaberto.')
          setSetupOpen(false)
        }}
      />

      <ConfirmDialog
        open={resetOpen}
        title="Recomeçar do zero?"
        description="Todas as páginas, blocos e arquivos deste navegador serão excluídos. Esta ação não pode ser desfeita."
        confirmLabel="Excluir tudo"
        onCancel={() => setResetOpen(false)}
        onConfirm={() => {
          actions.resetWorkspace()
          actions.notify('Espaço reiniciado.')
          setResetOpen(false)
        }}
      />
    </div>
  )
}
