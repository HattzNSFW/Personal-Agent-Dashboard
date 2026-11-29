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

  it('não menciona provedores nem credenciais no prompt', () => {
    const messages = buildExternalMessages({ prompt: 'Oi' })
    const prompt = messages.map((message) => message.content).join(' ')
    expect(prompt).toContain('Personal AI')
    expect(prompt).not.toMatch(/openai|sk-/i)
  })
})
