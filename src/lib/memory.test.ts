import { describe, expect, it } from 'vitest'
import {
  EMPTY_AGENT_MEMORY, addRoute, agentTone, agentToneLabel, findPageByTitle, formatMemory,
  forgetFact, forgetRoute, normalizeAgentChat, normalizeAgentMemory, parseAgentTone,
  parseRouteRule, rememberFact, routePage, setAgentIntroSeen, setAgentTone, setWorkWindow,
} from './memory'
import { makePage } from './factory'

describe('normalizeAgentMemory', () => {
  it('recupera fatos, rotas e janela, descartando dados inválidos', () => {
    const memory = normalizeAgentMemory({
      facts: [
        { id: 'f1', text: 'Prefiro resumos curtos', createdAt: 10 },
        { id: 'f2', text: '   ' },
      ],
      routes: [
        { id: 'r1', keywords: ['relatórios', 'x'], pageId: 'page-1', createdAt: 20 },
        { id: 'r2', keywords: [], pageId: 'page-2' },
      ],
      window: { start: '09:00', end: '18:00' },
      tone: 'direct',
      introSeen: true,
    })

    expect(memory.facts.map((fact) => fact.text)).toEqual(['Prefiro resumos curtos'])
    expect(memory.routes.map((route) => route.keywords)).toEqual([['relatorios']])
    expect(memory.window).toEqual({ start: '09:00', end: '18:00' })
    expect(memory.tone).toBe('direct')
    expect(memory.introSeen).toBe(true)
  })

  it('volta ao padrão quando o valor não é utilizável', () => {
    expect(normalizeAgentMemory(null).window).toEqual({ start: '08:00', end: '18:00' })
    expect(normalizeAgentMemory(null).tone).toBe('friendly')
    expect(normalizeAgentMemory({ tone: 'estranho' }).tone).toBe('friendly')
    expect(normalizeAgentMemory(null).introSeen).toBe(false)
  })
})

describe('normalizeAgentChat', () => {
  it('preserva mensagens e normaliza o status das propostas', () => {
    const chat = normalizeAgentChat([
      { id: 'm1', role: 'user', text: 'oi' },
      {
        id: 'm2',
        role: 'agent',
        text: 'respondido',
        proposals: [{
          id: 'p1', kind: 'remember-fact', description: 'Guardar', payload: { text: 'x' }, status: 'estranho',
        }],
      },
      { id: 'm3', role: 'sistema', text: 'descartar' },
    ])

    expect(chat).toHaveLength(2)
    expect(chat[1].proposals?.[0].status).toBe('pending')
  })
})

describe('memória local', () => {
  const work = makePage({ title: 'Trabalho', icon: '💼' })

  it('guarda e remove fatos e rotas sem alterar o objeto original', () => {
    const withFact = rememberFact(EMPTY_AGENT_MEMORY, 'Prefiro resumos curtos')
    expect(EMPTY_AGENT_MEMORY.facts).toHaveLength(0)
    expect(withFact.facts[0].text).toBe('Prefiro resumos curtos')

    const withRoute = addRoute(withFact, ['Relatórios', 'relatorios'], work.id)
    expect(withRoute.routes[0].keywords).toEqual(['relatorios'])
    expect(forgetFact(withRoute, withFact.facts[0].id).facts).toHaveLength(0)
    expect(forgetRoute(withRoute, withRoute.routes[0].id).routes).toHaveLength(0)
  })

  it('ajusta a janela de horários e rejeita intervalo invertido', () => {
    const next = setWorkWindow(EMPTY_AGENT_MEMORY, '09:00', '18:00')
    expect(next.window).toEqual({ start: '09:00', end: '18:00' })
    expect(setWorkWindow(next, '18:00', '09:00')).toBe(next)
  })

  it('reconhece regras de destino e encontra a página', () => {
    expect(parseRouteRule('relatórios vão em Trabalho')).toEqual({
      keywords: ['relatorios'], pageTitle: 'trabalho',
    })
    expect(findPageByTitle([work], 'trabalho')?.id).toBe(work.id)

    const memory = addRoute(EMPTY_AGENT_MEMORY, ['relatorios'], work.id)
    const decision = routePage('enviar relatorios hoje', [work], memory)
    expect(decision.page?.id).toBe(work.id)
    expect(decision.reason).toContain('combinou')
  })

  it('descreve a memória para o usuário', () => {
    const memory = rememberFact(
      addRoute(EMPTY_AGENT_MEMORY, ['relatorios'], work.id),
      'Prefiro resumos curtos',
    )
    const text = formatMemory(memory, [work])
    expect(text).toContain('Prefiro resumos curtos')
    expect(text).toContain('relatorios → Trabalho')
    expect(text).toContain('08:00 às 18:00')
    expect(text).toContain('Estilo de conversa: Amigável')
  })

  it('reconhece e troca o estilo de conversa sem alterar o original', () => {
    expect(parseAgentTone('fale de forma direta')).toBe('direct')
    expect(parseAgentTone('seja mais detalhista')).toBe('detailed')
    expect(parseAgentTone('continue amigável')).toBe('friendly')
    expect(parseAgentTone('direct')).toBe('direct')
    expect(parseAgentTone('detailed')).toBe('detailed')
    expect(parseAgentTone('friendly')).toBe('friendly')
    expect(parseAgentTone('xyzzy')).toBeNull()

    const direct = setAgentTone(EMPTY_AGENT_MEMORY, 'direct')
    expect(agentTone(direct)).toBe('direct')
    expect(agentToneLabel(direct.tone)).toBe('Direto')
    expect(EMPTY_AGENT_MEMORY.tone).toBe('friendly')
    expect(setAgentTone(direct, 'direct')).toBe(direct)
    expect(EMPTY_AGENT_MEMORY.introSeen).toBe(false)
    const introduced = setAgentIntroSeen(EMPTY_AGENT_MEMORY)
    expect(introduced.introSeen).toBe(true)
    expect(setAgentIntroSeen(introduced)).toBe(introduced)
  })
})
