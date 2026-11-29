import { useEffect, useRef, useState, type FormEvent } from 'react'
import { createPortal } from 'react-dom'
import { LockKeyhole, Send, Settings2, ShieldCheck, Sparkles, Trash2, X } from 'lucide-react'
import type {
  AISuggestion, AgentTone, Block, ChartKind, ID, Page, Priority,
} from '../../types/domain'
import { makeChatMessage, type AgentMessage, type AgentProposal } from '../../lib/agent'
import {
  AGENT_INTRO, AGENT_TONE_OPTIONS, addRoute, agentTone, agentToneLabel, forgetFact, forgetRoute,
  parseAgentTone, rememberFact, setAgentIntroSeen, setAgentTone, setWorkWindow, workWindow,
} from '../../lib/memory'
import { isValidDateKey, type AgendaInput } from '../../lib/schedule'
import type { RoutineInput } from '../../lib/routines'
import { IconButton } from '../../components/ui/Button'
import { ConfirmDialog } from '../../components/ui/Modal'
import { askConversation, conversationStatus, type AIStatus } from '../../services/aiClient'
import { useWorkspace } from '../../state/context'

interface AIPanelProps {
  open: boolean
  onClose: () => void
  onOpenSettings: () => void
}

type IntroStep = 'idle' | 'choosing' | 'done'
type PanelTab = 'chat' | 'tools'

const CHART_LABELS: Record<ChartKind, string> = {
  tasks: 'Tarefas',
  spaces: 'Blocos por espaço',
  activity: 'Atividade',
  routines: 'Rotinas',
  manual: 'Valores manuais',
}

const QUICK_PROMPTS = [
  'Adicione tarefa revisar relatório com prioridade alta',
  'Agende reunião amanhã às 14h',
  'Quais horários estão livres amanhã?',
  'Relatórios vão em Trabalho',
  'Onde vai isso?',
  'Fale de forma direta',
]

export function AIPanel({ open, onClose, onOpenSettings }: AIPanelProps) {
  const { state, actions } = useWorkspace()
  const chat = state.agentChat
  const [tab, setTab] = useState<PanelTab>('chat')
  const [introStep, setIntroStep] = useState<IntroStep>('idle')
  const [status, setStatus] = useState<AIStatus>({ available: false, reason: 'Verificando a IA…' })
  const [input, setInput] = useState('')
  const [deleteFor, setDeleteFor] = useState<AISuggestion | null>(null)
  const [clearChatOpen, setClearChatOpen] = useState(false)
  const [sending, setSending] = useState(false)
  const chatEndRef = useRef<HTMLDivElement>(null)
  const busyRef = useRef(false)

  const preferences = state.preferences

  useEffect(() => {
    let active = true
    void conversationStatus().then((next) => {
      if (active) setStatus(next)
    })
    return () => { active = false }
  }, [])

  useEffect(() => {
    setIntroStep(state.agentMemory.introSeen ? 'done' : 'idle')
  }, [state.agentMemory.introSeen])

  useEffect(() => {
    if (!open) return
    const onKeyDown = (event: KeyboardEvent) => event.key === 'Escape' && onClose()
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [open, onClose])

  useEffect(() => {
    if (open) chatEndRef.current?.scrollIntoView({ block: 'nearest' })
  }, [chat, introStep, open])

  const askAgent = async (raw: string) => {
    const prompt = raw.trim()
    if (!prompt || busyRef.current) return
    busyRef.current = true
    setSending(true)

    // O histórico entra antes da mensagem atual, sem duplicar o pedido.
    const history = chat.slice(-8).map((message) => ({ role: message.role, text: message.text }))
    const nextChat = [...chat, makeChatMessage('user', prompt)]
    actions.setAgentChat(nextChat)
    setInput('')

    const context = preferences.aiPermissions.readData
      ? {
        pages: state.pages,
        blocks: state.blocks,
        routines: state.routines,
        suggestionCount: state.aiSuggestions.length,
        agenda: state.agenda,
        memory: state.agentMemory,
        now: new Date(),
      }
      : undefined

    try {
      const response = await askConversation({ prompt, context, history })
      actions.setAgentChat([
        ...nextChat,
        makeChatMessage('agent', response.message, response.proposals),
      ])
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Não foi possível falar com a Personal AI.'
      actions.setAgentChat([...nextChat, makeChatMessage('agent', message)])
      actions.notify(message)
    } finally {
      busyRef.current = false
      setSending(false)
    }
  }

  const presentIntro = () => {
    if (!chat.some((message) => message.role === 'agent' && message.text === AGENT_INTRO)) {
      actions.setAgentChat([...chat, makeChatMessage('agent', AGENT_INTRO)])
    }
    setIntroStep('choosing')
  }

  const chooseIntroTone = (tone: AgentTone) => {
    actions.setAgentMemory(setAgentIntroSeen(setAgentTone(state.agentMemory, tone)))
    const confirmation = [
      `Pronto. Vou responder no estilo ${agentToneLabel(tone)}.`,
      'Você pode trocar quando quiser em Ferramentas → “Como ela fala”.',
    ].join('\n')
    actions.setAgentChat([...chat, makeChatMessage('agent', confirmation)])
    setIntroStep('done')
  }

  const setProposalStatus = (messageId: ID, proposalId: ID, status: AgentProposal['status']) => {
    actions.setAgentChat(state.agentChat.map((message) => message.id === messageId
      ? {
        ...message,
        proposals: message.proposals?.map((proposal) =>
          proposal.id === proposalId ? { ...proposal, status } : proposal),
      }
      : message))
  }

  const applyProposal = (message: AgentMessage, proposal: AgentProposal) => {
    const payload = proposal.payload
    switch (proposal.kind) {
      case 'create-page': {
        actions.createPage((payload.parentId as ID | null) ?? null, String(payload.title || 'Nova página'))
        break
      }
      case 'create-task': {
        const pageId = String(payload.pageId ?? '')
        const text = String(payload.text ?? '').trim()
        if (!text || !state.pages.some((page) => page.id === pageId)) return
        const priority = Number(payload.priority) as Priority
        const blockId = actions.createBlock(pageId, 'todo')
        actions.updateBlock(blockId, {
          text,
          priority: priority === 2 || priority === 3 ? priority : 1,
        })
        break
      }
      case 'create-routine': {
        const input = payload.input as RoutineInput | undefined
        if (!input?.text?.trim()) return
        actions.addRoutine(input)
        break
      }
      case 'set-priority': {
        const priority = Number(payload.priority) as Priority
        if (![1, 2, 3].includes(priority)) return
        actions.setBlockPriority(String(payload.blockId ?? ''), priority)
        break
      }
      case 'complete-task': {
        actions.completeTask(String(payload.blockId ?? ''))
        break
      }
      case 'update-chart': {
        actions.updateChartWithAI(String(payload.blockId ?? ''))
        break
      }
      case 'create-block': {
        const pageId = String(payload.pageId ?? '')
        const type = String(payload.type ?? 'paragraph') as Block['type']
        if (!state.pages.some((page) => page.id === pageId)) return
        const blockId = actions.createBlock(pageId, type)
        if (payload.text) actions.updateBlock(blockId, { text: String(payload.text) })
        break
      }
      case 'create-agenda-entry': {
        const input = payload.input as AgendaInput | undefined
        if (!input?.title?.trim() || !isValidDateKey(input.date)) return
        actions.addAgendaEntry(input)
        break
      }
      case 'delete-agenda-entry': {
        const id = String(payload.id ?? '')
        if (!state.agenda.some((entry) => entry.id === id)) return
        actions.deleteAgendaEntry(id)
        break
      }
      case 'remember-fact': {
        const text = String(payload.text ?? '').trim()
        if (!text) return
        actions.setAgentMemory(rememberFact(state.agentMemory, text))
        break
      }
      case 'add-route': {
        const keywords = Array.isArray(payload.keywords)
          ? payload.keywords.filter((word): word is string => typeof word === 'string')
          : []
        const pageId = String(payload.pageId ?? '')
        if (!keywords.length || !state.pages.some((page) => page.id === pageId)) return
        actions.setAgentMemory(addRoute(state.agentMemory, keywords, pageId))
        break
      }
      case 'forget-fact': {
        const factId = String(payload.factId ?? '')
        if (!state.agentMemory.facts.some((fact) => fact.id === factId)) return
        actions.setAgentMemory(forgetFact(state.agentMemory, factId))
        break
      }
      case 'forget-route': {
        const routeId = String(payload.routeId ?? '')
        if (!state.agentMemory.routes.some((route) => route.id === routeId)) return
        actions.setAgentMemory(forgetRoute(state.agentMemory, routeId))
        break
      }
      case 'set-work-window': {
        const next = setWorkWindow(
          state.agentMemory,
          typeof payload.start === 'string' ? payload.start : '',
          typeof payload.end === 'string' ? payload.end : '',
        )
        if (next === state.agentMemory) return
        actions.setAgentMemory(next)
        break
      }
      case 'set-tone': {
        const tone = parseAgentTone(String(payload.tone ?? ''))
        if (!tone) return
        actions.setAgentMemory(setAgentTone(state.agentMemory, tone))
        break
      }
      default: {
        actions.notify('Esta proposta precisa ser aplicada na própria página.')
        return
      }
    }
    setProposalStatus(message.id, proposal.id, 'applied')
    actions.notify(`Aplicado: ${proposal.description}`)
  }

  const submit = (event: FormEvent) => {
    event.preventDefault()
    void askAgent(input)
  }

  if (!open) return null

  const permissions = state.preferences.aiPermissions
  const enabled = Object.entries(permissions).filter(([, value]) => value).map(([key]) => key)
  const pageMap = new Map(state.pages.map((page) => [page.id, page]))
  const charts = state.blocks
    .filter((block) => block.type === 'chart')
    .map((block) => ({ block, page: pageMap.get(block.pageId) }))
    .filter((entry): entry is { block: Block; page: Page } => Boolean(entry.page))
  const suggestions = state.aiSuggestions.filter((item) =>
    state.blocks.some((block) => block.id === item.blockId),
  )

  return createPortal(
    <>
    <div className="ai-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <aside className="ai-panel" role="dialog" aria-modal="true" aria-label="Personal AI">
        <header className="ai-panel__header">
          <div>
            <span className="eyebrow">Personal AI</span>
            <h2>{tab === 'chat' ? 'Conversa' : 'Ferramentas'}</h2>
          </div>
          <div className="ai-panel__header-actions">
            <button
              type="button"
              className={tab === 'chat' ? 'is-active' : ''}
              aria-pressed={tab === 'chat'}
              onClick={() => setTab('chat')}
            >
              Conversa
            </button>
            <button
              type="button"
              className={tab === 'tools' ? 'is-active' : ''}
              aria-pressed={tab === 'tools'}
              onClick={() => setTab('tools')}
            >
              Ferramentas
            </button>
            <IconButton label="Fechar painel" onClick={onClose}><X size={18} /></IconButton>
          </div>
        </header>

        {tab === 'chat' ? (
          <div className="ai-panel__chat">
            <div className="ai-chat__status">
              <span className="ai-status__icon"><Sparkles size={18} /></span>
              <div>
                <strong>{status.available ? 'Personal AI pronta' : 'Personal AI indisponível'}</strong>
                <p>{status.reason ?? 'Conversando com a Personal AI.'}</p>
              </div>
            </div>

            {chat.length > 0 && (
              <div className="ai-chat__tools">
                <button type="button" onClick={() => setClearChatOpen(true)}>
                  <Trash2 size={14} /> Limpar conversa
                </button>
              </div>
            )}

            {introStep !== 'done' ? (
              <div className="ai-intro">
                <span className="ai-intro__mark"><Sparkles size={26} /></span>
                {introStep === 'idle' ? (
                  <>
                    <h3>Oi, prazer em te conhecer.</h3>
                    <p>Posso organizar suas páginas, tarefas, rotinas e agenda com você. Quer que eu me apresente?</p>
                    <button type="button" className="ai-intro__button" onClick={presentIntro}>
                      Apresentar-se
                    </button>
                  </>
                ) : (
                  <>
                    <h3>Como prefere que eu responda?</h3>
                    <p>Escolha um estilo para começarmos. Depois você pode mudar quando quiser.</p>
                    <div className="ai-intro__tones" role="group" aria-label="Estilo da primeira conversa">
                      {AGENT_TONE_OPTIONS.map((option) => (
                        <button key={option.value} type="button" onClick={() => chooseIntroTone(option.value)}>
                          <strong>{option.label}</strong>
                          <small>{option.description}</small>
                        </button>
                      ))}
                    </div>
                  </>
                )}
              </div>
            ) : (
              <>
                <div className="ai-chat__quick">
                  {QUICK_PROMPTS.map((prompt) => (
                    <button key={prompt} type="button" onClick={() => void askAgent(prompt)}>{prompt}</button>
                  ))}
                </div>
                <div className="ai-chat__log" aria-live="polite">
                  {chat.map((message) => (
                    <div key={message.id} className={`ai-chat__message ai-chat__message--${message.role}`}>
                      <span className="ai-chat__role">{message.role === 'user' ? 'Você' : 'Personal AI'}</span>
                      <div className="ai-chat__bubble">{message.text}</div>
                      {message.proposals?.map((proposal) => (
                        proposal.status === 'pending' ? (
                          <div className="ai-chat__proposal" key={proposal.id}>
                            <strong>{proposal.description}</strong>
                            <div className="ai-chat__proposal-actions">
                              <button type="button" onClick={() => applyProposal(message, proposal)}>Aplicar</button>
                              <button type="button" onClick={() => setProposalStatus(message.id, proposal.id, 'dismissed')}>
                                Dispensar
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div className="ai-chat__proposal is-resolved" key={proposal.id}>
                            {proposal.description} · {proposal.status === 'applied' ? 'Aplicado' : 'Dispensado'}
                          </div>
                        )
                      ))}
                    </div>
                  ))}
                  <div ref={chatEndRef} />
                </div>
                {sending && (
                  <div className="ai-chat__thinking" role="status">
                    Personal AI está pensando<span className="ai-chat__dots" aria-hidden="true" />
                  </div>
                )}
                <form className="ai-chat__form" onSubmit={submit}>
                  <input
                    value={input}
                    onChange={(event) => setInput(event.target.value)}
                    placeholder="Converse com sua IA pessoal…"
                    aria-label="Mensagem para a IA"
                    maxLength={4000}
                    disabled={sending}
                  />
                  <button type="submit" aria-label="Enviar mensagem" disabled={sending}><Send size={16} /></button>
                </form>
                <p className="ai-panel__note">
                  {preferences.aiPermissions.readData
                    ? 'Sua mensagem e um resumo do espaço são enviados ao serviço de IA do Personal OS.'
                    : 'Sua mensagem é enviada ao serviço de IA do Personal OS; dados do espaço não são compartilhados.'}
                  {' '}Nada é alterado sem sua confirmação.
                </p>
              </>
            )}
          </div>
        ) : (
          <div className="ai-panel__body">
            <section className="ai-panel__section ai-tone">
              <h3>Como ela fala</h3>
              <p>Escolha o estilo da conversa. A preferência fica salva neste navegador e entra no backup.</p>
              <div className="ai-tone__options" role="group" aria-label="Modo de fala da Personal AI">
                {AGENT_TONE_OPTIONS.map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    className={option.value === agentTone(state.agentMemory) ? 'is-active' : ''}
                    aria-pressed={option.value === agentTone(state.agentMemory)}
                    onClick={() => actions.setAgentMemory(setAgentTone(state.agentMemory, option.value))}
                  >
                    <strong>{option.label}</strong>
                    <small>{option.description}</small>
                  </button>
                ))}
              </div>
              <p className="ai-panel__note">Estilo atual: {agentToneLabel(agentTone(state.agentMemory))}.</p>
            </section>

            <section className="ai-panel__section">
              <h3>Memória da Personal AI</h3>
              <p>
                A Personal AI lembra de preferências e regras de organização que você confirma. Peça “esqueça …”
                para remover um item.
              </p>
              {state.agentMemory.facts.length || state.agentMemory.routes.length ? (
                <div className="ai-suggestion-list">
                  {state.agentMemory.facts.map((fact) => (
                    <div className="ai-suggestion" key={fact.id}>
                      <div><strong>{fact.text}</strong><small>Lembrete</small></div>
                    </div>
                  ))}
                  {state.agentMemory.routes.map((route) => {
                    const page = pageMap.get(route.pageId)
                    return (
                      <div className="ai-suggestion" key={route.id}>
                        <div>
                          <strong>{route.keywords.join(', ')} → {page ? page.title : 'espaço removido'}</strong>
                          <small>Onde vai cada coisa</small>
                        </div>
                      </div>
                    )
                  })}
                </div>
              ) : (
                <p className="ai-panel__note">Nada guardado ainda. Diga “lembre que …” ou “relatórios vão em Trabalho”.</p>
              )}
              <p className="ai-panel__note">
                Janela para horários livres: {workWindow(state.agentMemory).start} às {workWindow(state.agentMemory).end}.
              </p>
            </section>

            <section className="ai-panel__section">
              <h3>Sugestões do Personal AI</h3>
              <p>
                Ao concluir uma checklist, a cópia vai para “Concluídas” e o app sugere apagar o
                original. Nada é removido sem sua confirmação.
              </p>
              {suggestions.length ? (
                <div className="ai-suggestion-list">
                  {suggestions.map((suggestion) => {
                    const source = pageMap.get(suggestion.sourcePageId)
                    const destination = pageMap.get(suggestion.destinationPageId)
                    return (
                      <div className="ai-suggestion" key={suggestion.id}>
                        <div>
                          <strong>{suggestion.text || 'Tarefa sem descrição'}</strong>
                          <small>
                            {source?.icon} {source?.title} → {destination?.icon} {destination?.title}
                          </small>
                        </div>
                        <div className="ai-suggestion__actions">
                          <button type="button" onClick={() => actions.resolveAISuggestion(suggestion.id, false)}>
                            Manter
                          </button>
                          <button
                            type="button"
                            className="ai-suggestion__danger"
                            onClick={() => setDeleteFor(suggestion)}
                          >
                            Apagar
                          </button>
                        </div>
                      </div>
                    )
                  })}
                </div>
              ) : (
                <p className="ai-panel__note">Nenhuma sugestão pendente.</p>
              )}
            </section>

            <section className="ai-panel__section">
              <h3>Gráficos do espaço</h3>
              <p>
                Os gráficos leem apenas a página de cada bloco e suas subpáginas. Os checklists de
                rotina concluídos viram dados reais; você também pode editar os valores à mão.
              </p>
              {charts.length ? (
                <div className="ai-chart-list">
                  {charts.map(({ block, page }) => {
                    const kind = CHART_LABELS[block.caption as ChartKind] ? block.caption as ChartKind : 'manual'
                    return (
                      <div className="ai-chart-item" key={block.id}>
                        <div>
                          <strong>{block.text || 'Gráfico sem título'}</strong>
                          <small>{page.icon} {page.title} · {CHART_LABELS[kind]}</small>
                        </div>
                        <button type="button" onClick={() => actions.updateChartWithAI(block.id)}>
                          <Sparkles size={13} /> Atualizar
                        </button>
                      </div>
                    )
                  })}
                </div>
              ) : (
                <p className="ai-panel__note">Adicione um bloco de gráfico em uma página para atualizá-lo por aqui.</p>
              )}
            </section>

            <section className="ai-panel__section">
              <h3>Permissões configuradas</h3>
              <p>As permissões abaixo controlam o que a Personal AI recebe e o que pode propor. Toda escrita exige sua confirmação.</p>
              <div className="ai-permissions">
                <div><LockKeyhole size={15} /> Leitura de dados: <strong>{permissions.readData ? 'permitida' : 'bloqueada'}</strong></div>
                <div><ShieldCheck size={15} /> Sugestões: <strong>{permissions.suggestions ? 'permitidas' : 'bloqueadas'}</strong></div>
                <div><LockKeyhole size={15} /> Escrita: <strong>{permissions.writeData ? 'permitida com aprovação' : 'bloqueada'}</strong></div>
                <div><ShieldCheck size={15} /> Exclusões: <strong>sempre exigem confirmação</strong></div>
              </div>
              <p className="ai-panel__note">Ativadas: {enabled.length ? enabled.join(', ') : 'nenhuma'}.</p>
              <button type="button" className="text-action" onClick={() => { onClose(); onOpenSettings() }}>
                <Settings2 size={14} /> Abrir ajustes
              </button>
            </section>
          </div>
        )}
      </aside>
    </div>
    <ConfirmDialog
      open={deleteFor !== null}
      title="Apagar tarefa original?"
      description={`“${deleteFor?.text || 'Tarefa'}” já foi copiada para “Concluídas”. O original será removido permanentemente; a cópia será mantida.`}
      confirmLabel="Apagar original"
      onCancel={() => setDeleteFor(null)}
      onConfirm={() => {
        if (deleteFor) actions.resolveAISuggestion(deleteFor.id, true)
        setDeleteFor(null)
      }}
    />
    <ConfirmDialog
      open={clearChatOpen}
      title="Limpar conversa?"
      description="As mensagens deste chat serão removidas deste navegador. Memória, estilo e permissões da Personal AI ficam intactos."
      confirmLabel="Limpar conversa"
      onCancel={() => setClearChatOpen(false)}
      onConfirm={() => {
        actions.setAgentChat([])
        setInput('')
        setIntroStep(state.agentMemory.introSeen ? 'done' : 'idle')
        setClearChatOpen(false)
        actions.notify('Conversa limpa.')
      }}
    />
    </>,
    document.body,
  )
}
