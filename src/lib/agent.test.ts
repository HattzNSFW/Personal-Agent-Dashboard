import { describe, expect, it } from 'vitest'
import { makeChatMessage, normalizeText } from './agent'

describe('normalizeText', () => {
  it('remove acentos e normaliza espaços', () => {
    expect(normalizeText('  SÉGUNDA   feIRA  ')).toBe('segunda feira')
  })
})

describe('makeChatMessage', () => {
  it('cria mensagens com id, papel, texto e horário', () => {
    const message = makeChatMessage('user', 'Olá')
    expect(message).toMatchObject({ role: 'user', text: 'Olá', proposals: [] })
    expect(message.id).toMatch(/^chat_/)
    expect(message.createdAt).toEqual(expect.any(Number))
  })
})
