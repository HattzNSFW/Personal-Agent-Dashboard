import { describe, expect, it } from 'vitest'
import { buildExternalMessages, parseExternalReply } from './externalAgent'
import { makeBlock, makePage } from './factory'
import { EMPTY_AGENT_MEMORY, setAgentTone } from './memory'

describe('parseExternalReply', () => {
  it('extrai propostas seguras e remove o JSON da resposta', () => {
    const page = makePage({ id: 'page_work', title: 'Trabalho' })
    const content = [
      'Pronto, encontrei um lugar para isso.',
      '```json',
      JSON.stringify({
        kind: 'create-task',
        description: 'Adicionar revisão',
        payload: { text: 'Revisar relatório', pageId: page.id, priority: 3 },
      }),
      '```',
      '```json',
      JSON.stringify({ kind: 'delete-page', payload: { id: page.id } }),
      '```',
    ].join('\n')

    const result = parseExternalReply(content)

    expect(result.message).toBe('Pronto, encontrei um lugar para isso.')
    expect(result.proposals).toHaveLength(1)
    expect(result.proposals[0]).toMatchObject({
      kind: 'create-task',
      description: 'Adicionar revisão',
      requiresApproval: false,
      status: 'pending',
      payload: { text: 'Revisar relatório', pageId: 'page_work', priority: 3 },
    })
  })

  it('normaliza o estilo e limita a três propostas', () => {
    const proposals = Array.from({ length: 5 }, (_, index) => ({
      kind: 'set-tone',
      payload: { tone: index === 0 ? 'direto' : 'detalhista' },
    }))

    const fenced = ['```json', JSON.stringify(proposals), '```'].join('\n')
    const result = parseExternalReply(fenced)

    expect(result.proposals).toHaveLength(3)
    expect(result.proposals[0].payload.tone).toBe('direct')
    expect(result.proposals[1].payload.tone).toBe('detailed')
  })

  it('marca ações destrutivas como confirmação obrigatória', () => {
    const result = parseExternalReply([
      '```json',
      JSON.stringify({ kind: 'delete-agenda-entry', description: 'Cancelar Dentista', payload: { id: 'agenda_1' } }),
      '```',
      '```json',
      JSON.stringify({ kind: 'remember-fact', description: 'Lembrar', payload: { text: 'Gosta de café' } }),
      '```',
    ].join('\n'))
    expect(result.proposals).toHaveLength(2)
    expect(result.proposals[0]).toMatchObject({ kind: 'delete-agenda-entry', requiresApproval: true })
    expect(result.proposals[1]).toMatchObject({ kind: 'remember-fact', requiresApproval: false })
  })

  it('mantém um bloco JSON inválido como texto', () => {
    const result = parseExternalReply('Resposta ```json { inválido } ```')
    expect(result.message).toContain('```json')
    expect(result.proposals).toHaveLength(0)
  })

  it('aceita ações seguras dos novos módulos', () => {
    const result = parseExternalReply([
      '```json',
      JSON.stringify([
        { kind: 'create-goal', payload: { title: 'Correr 10 km', targetDate: '2026-12-31' } },
        { kind: 'create-habit', payload: { name: 'Ler 20 minutos', cadence: 'weekly', targetPerWeek: 4 } },
        { kind: 'add-finance-transaction', payload: { kind: 'expense', amountCents: 2500, category: 'Comida', date: '2026-11-29' } },
      ]),
      '```',
    ].join('\n'))

    expect(result.proposals.map((proposal) => proposal.kind)).toEqual([
      'create-goal', 'create-habit', 'add-finance-transaction',
    ])
    expect(result.proposals[0]).toMatchObject({ description: 'Criar objetivo', requiresApproval: false })
    expect(result.proposals[1].payload).toEqual({ input: { name: 'Ler 20 minutos', cadence: 'weekly', targetPerWeek: 4 } })
    expect(result.proposals[2].payload).toMatchObject({ input: { amountCents: 2500, category: 'Comida' } })
  })

  it('aceita novas ações seguras de acompanhamento e valida payloads', () => {
    const result = parseExternalReply([
      '```json',
      JSON.stringify([
        { kind: 'update-goal', payload: { goalId: 'goal_1', status: 'done', progress: 100 } },
        { kind: 'checkin-habit', payload: { habitId: 'habit_1', date: '2026-11-29' } },
        { kind: 'update-project-status', payload: { projectId: 'proj_1', status: 'paused' } },
      ]),
      '```',
      '```json',
      JSON.stringify([
        { kind: 'toggle-project-task', payload: { projectId: 'proj_1', taskId: 'task_1' } },
        { kind: 'update-media-status', payload: { mediaId: 'media_1', status: 'done' } },
        { kind: 'add-database-row', payload: { databaseId: 'db_1' } },
      ]),
      '```',
    ].join('\n'))

    expect(result.proposals).toHaveLength(3)
    expect(result.proposals.map((p) => p.kind)).toEqual([
      'update-goal', 'checkin-habit', 'update-project-status',
    ])
    expect(result.proposals.every((p) => p.requiresApproval === false)).toBe(true)
  })

  it('aceita Spotify, presets e tarefa de projeto com payloads validados', () => {
    const music = parseExternalReply([
      '```json',
      JSON.stringify([
        { kind: 'spotify-control', payload: { action: 'next' } },
        { kind: 'spotify-play', payload: { query: 'Bohemian Rhapsody' } },
        { kind: 'add-project-task', payload: { projectId: 'proj_1', text: 'Revisar layout' } },
      ]),
      '```',
    ].join('\n'))
    const presets = parseExternalReply([
      '```json',
      JSON.stringify([
        { kind: 'apply-area-preset', payload: { area: 'goals', name: 'Concluídos' } },
        { kind: 'create-area-preset', payload: { area: 'media', name: 'Só filmes', view: { filter: 'video', density: 'compact' } } },
        { kind: 'apply-dashboard-preset', payload: { name: 'Foco' } },
      ]),
      '```',
    ].join('\n'))

    expect(music.proposals.map((proposal) => proposal.kind)).toEqual([
      'spotify-control', 'spotify-play', 'add-project-task',
    ])
    expect(presets.proposals.map((proposal) => proposal.kind)).toEqual([
      'apply-area-preset', 'create-area-preset', 'apply-dashboard-preset',
    ])
    expect(music.proposals[0].payload).toEqual({ action: 'next' })
    expect(presets.proposals[0].payload).toEqual({ area: 'goals', name: 'Concluídos' })
    expect(presets.proposals[1].payload).toEqual({
      area: 'media', name: 'Só filmes', view: { filter: 'video', density: 'compact' },
    })
    expect([...music.proposals, ...presets.proposals].every((proposal) => proposal.requiresApproval === false)).toBe(true)
  })

  it('rejeita ações de Spotify e presets com payloads inseguros', () => {
    const result = parseExternalReply([
      '```json',
      JSON.stringify([
        { kind: 'spotify-control', payload: { action: 'playUri', uri: 'spotify:track:fake' } },
        { kind: 'spotify-play', payload: { uri: 'spotify:track:fake' } },
        { kind: 'apply-area-preset', payload: { area: 'unknown', name: 'X' } },
        { kind: 'create-area-preset', payload: { area: 'goals' } },
        { kind: 'apply-dashboard-preset', payload: {} },
        { kind: 'add-project-task', payload: { projectId: 'proj_1' } },
      ]),
      '```',
    ].join('\n'))

    expect(result.proposals).toHaveLength(0)
  })

  it('rejeita payloads inválidos das novas ações', () => {
    const result = parseExternalReply([
      '```json',
      JSON.stringify([
        { kind: 'update-goal', payload: { goalId: 'goal_1' } },
        { kind: 'checkin-habit', payload: { date: '2026-11-29' } },
        { kind: 'update-project-status', payload: { projectId: 'proj_1', status: 'invalid' } },
        { kind: 'toggle-project-task', payload: { projectId: 'proj_1' } },
        { kind: 'update-media-status', payload: { mediaId: 'media_1', status: 'invalid' } },
        { kind: 'add-database-row', payload: {} },
      ]),
      '```',
    ].join('\n'))

    expect(result.proposals).toHaveLength(0)
  })
})

describe('buildExternalMessages', () => {
  const page = makePage({ id: 'page_work', title: 'Trabalho' })
  const task = makeBlock(page.id, 'todo', { id: 'block_1', text: 'Revisar', priority: 3 })

  it('envia estilo, contexto interno e o pedido sem expor credenciais', () => {
    const messages = buildExternalMessages({
      prompt: 'Onde vai revisar?',
      context: {
        pages: [page],
        blocks: [task],
        routines: { tasks: [], history: {} },
        suggestionCount: 0,
        memory: setAgentTone(EMPTY_AGENT_MEMORY, 'direct'),
      },
    })

    expect(messages).toHaveLength(2)
    expect(messages[0].role).toBe('system')
    expect(messages[0].content).toContain('Direto')
    expect(messages[0].content).toContain('[id=page_work] "Trabalho"')
    expect(messages[0].content).toContain('[id=block_1] "Revisar"')
    expect(messages[0].content).toContain('08:00-18:00')
    expect(messages[1]).toEqual({ role: 'user', content: 'Onde vai revisar?' })
    expect(JSON.stringify(messages)).not.toContain('sk-')
  })

  it('instrui a não pedir IDs ao usuário e a resolver por nome/data/horário', () => {
    const agenda = {
      id: 'agenda_1',
      title: 'Dentista',
      date: '2026-11-30',
      start: '14:00',
      end: '15:00',
      pageId: 'page_work',
      notes: '',
      createdAt: 0,
      updatedAt: 0,
    }
    const messages = buildExternalMessages({
      prompt: 'Cancela meu dentista de amanhã',
      context: {
        pages: [page],
        blocks: [task],
        routines: { tasks: [], history: {} },
        agenda: [agenda],
        suggestionCount: 0,
        memory: EMPTY_AGENT_MEMORY,
        now: new Date('2026-11-29T12:00:00.000Z'),
      },
    })

    const system = messages[0].content
    expect(system).toContain('Nunca peça ou mencione IDs ao usuário')
    expect(system).toContain('localize a página correspondente no contexto e use o ID interno dela no payload')
    expect(system).toContain('identifique pelo título, data e horário')
    expect(system).toContain('nunca por ID')
    expect(system).toContain('[id=agenda_1] "Dentista" em 2026-11-30 das 14:00 às 15:00')
    expect(system).toContain('página: Trabalho')
  })

  it('resume objetivos, hábitos, projetos, bases, finanças e mídia', () => {
    const messages = buildExternalMessages({
      prompt: 'Como estou indo?',
      context: {
        pages: [],
        blocks: [],
        routines: { tasks: [], history: {} },
        suggestionCount: 0,
        goals: [{ id: 'goal_1', title: 'Correr 10 km', description: '', status: 'active', targetDate: null, progress: 40, createdAt: 0, updatedAt: 0 }],
        habits: [{ id: 'habit_1', name: 'Ler', cadence: 'weekly', targetPerWeek: 3, checkins: {}, archived: false, createdAt: 0, updatedAt: 0 }],
        projects: [{ id: 'proj_1', name: 'Site', description: '', status: 'active', dueDate: null, tasks: [{ id: 'task_1', text: 'Publicar', done: false }], createdAt: 0, updatedAt: 0 }],
        databases: [{ id: 'db_1', name: 'Livros', description: '', columns: [], rows: [], createdAt: 0, updatedAt: 0 }],
        finance: { transactions: [{ id: 'fin_1', kind: 'expense', amountCents: 2500, category: 'Comida', note: '', date: '2026-11-29', createdAt: 0 }] },
        media: [{ id: 'media_1', title: 'Podcast X', kind: 'podcast', url: '', status: 'doing', notes: '', createdAt: 0, updatedAt: 0 }],
      },
    })

    const system = messages[0].content
    expect(system).toContain('"Correr 10 km" (active, 40%)')
    expect(system).toContain('"Ler" (weekly, 0/3 esta semana)')
    expect(system).toContain('1 aberta(s)')
    expect(system).toContain('"Livros" (0 colunas, 0 linhas)')
    expect(system).toContain('saídas R$ 25.00')
    expect(system).toContain('"Podcast X" (podcast, doing)')
  })

  it('resume Spotify e presets sem expor tokens', () => {
    const messages = buildExternalMessages({
      prompt: 'Aplique o preset Foco e toque algo',
      context: {
        pages: [],
        blocks: [],
        routines: { tasks: [], history: {} },
        suggestionCount: 0,
        spotify: { configured: true, connected: true },
        viewPresets: {
          goals: {
            current: { filter: 'all', sort: 'recent', density: 'comfortable', query: '' },
            activeId: null,
            presets: [{
              id: 'preset_1', name: 'Concluídos', area: 'goals',
              view: { filter: 'done', sort: 'recent', density: 'comfortable', query: '' },
              createdAt: 0, updatedAt: 0,
            }],
          },
        },
      },
    })

    const system = messages[0].content
    expect(system).toContain('Spotify: login disponível; conta conectada.')
    expect(system).toContain('goals: Concluídos')
    expect(system).toContain('Presets do dashboard: Completo, Essencial, Foco, Minimalista.')
    expect(system).toContain('spotify-control')
    expect(system).toContain('spotify-play')
    expect(system).toContain('apply-area-preset')
    expect(system).not.toMatch(/sk-[A-Za-z0-9]{8,}|Bearer\s+\w+|client_secret/i)
  })

  it('funciona sem contexto do espaço', () => {
    const messages = buildExternalMessages({ prompt: 'Oi' })
    expect(messages[0].content).toContain('Sem acesso aos dados')
    expect(messages[1].content).toBe('Oi')
  })

  it('inclui o histórico recente e mantém o pedido atual por último', () => {
    const messages = buildExternalMessages({
      prompt: 'E agora?',
      history: [
        { role: 'user', text: 'Crie uma tarefa' },
        { role: 'agent', text: 'Pronto, qual prioridade?' },
      ],
    })
    expect(messages.map((message) => message.role)).toEqual(['system', 'user', 'assistant', 'user'])
    expect(messages[1].content).toBe('Crie uma tarefa')
    expect(messages[3].content).toBe('E agora?')
  })

  it('inclui preferências e resumos acionáveis no contexto', () => {
    const messages = buildExternalMessages({
      prompt: 'Resumo do dia',
      context: {
        pages: [page],
        blocks: [],
        routines: { tasks: [], history: {} },
        suggestionCount: 0,
        now: new Date('2026-11-29T12:00:00.000Z'),
        preferences: { theme: 'dark', accent: 'violet', font: 'inter' },
        goals: [{ id: 'goal_1', title: 'Correr 10 km', description: '', status: 'active', targetDate: '2026-12-31', progress: 40, createdAt: 0, updatedAt: 0 }],
        habits: [{ id: 'habit_1', name: 'Ler', cadence: 'weekly', targetPerWeek: 3, checkins: { '2026-11-28': true }, archived: false, createdAt: 0, updatedAt: 0 }],
        projects: [{ id: 'proj_1', name: 'Site', description: '', status: 'active', dueDate: '2026-12-10', tasks: [{ id: 'task_1', text: 'Publicar', done: false }], createdAt: 0, updatedAt: 0 }],
        databases: [{ id: 'db_1', name: 'Livros', description: '', columns: [{ id: 'c1', name: 'Nome', type: 'text' }], rows: [{ id: 'r1', cells: {} }], createdAt: 0, updatedAt: 0 }],
        finance: { transactions: [
          { id: 'fin_1', kind: 'expense', amountCents: 2500, category: 'Comida', note: '', date: '2026-11-29', createdAt: 0 },
          { id: 'fin_2', kind: 'income', amountCents: 10000, category: 'Salário', note: '', date: '2026-11-28', createdAt: 0 },
        ] },
        media: [{ id: 'media_1', title: 'Podcast X', kind: 'podcast', url: '', status: 'doing', notes: '', createdAt: 0, updatedAt: 0 }],
      },
    })

    const system = messages[0].content
    expect(system).toContain('Hoje: 2026-11-29')
    expect(system).toContain('tema dark, destaque violet, fonte inter')
    expect(system).toContain('prazo 2026-12-31')
    expect(system).toContain('1/3 esta semana')
    expect(system).toContain('abertas: "Publicar" [id=task_1]')
    expect(system).toContain('categorias: Comida R$ 25.00')
    expect(system).toContain('Mídia: doing: 1')
  })

  it('não menciona provedores nem credenciais no prompt', () => {
    const messages = buildExternalMessages({ prompt: 'Oi' })
    const prompt = messages.map((message) => message.content).join(' ')
    expect(prompt).toContain('Personal AI')
    expect(prompt).not.toMatch(/openai|sk-/i)
  })
})
