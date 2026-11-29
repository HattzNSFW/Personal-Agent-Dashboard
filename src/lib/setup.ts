import type { DetailLevel, SetupAnswers } from '../types/domain'

export const DETAIL_LEVELS: readonly DetailLevel[] = [1, 2, 3, 4, 5]
export const DEFAULT_DETAIL: DetailLevel = 3

export interface SetupOption {
  value: string
  label: string
  description?: string
  icon?: string
}

export type QuestionKind = 'single' | 'multi' | 'scale' | 'text'

export interface SetupQuestion {
  id: keyof SetupAnswers
  kind: QuestionKind
  title: string
  subtitle: string
  options?: SetupOption[]
  minLabel?: string
  maxLabel?: string
  allowOther?: boolean
  optional: boolean
  visibleWhen?: (answers: SetupAnswers) => boolean
}

export const emptyAnswers: SetupAnswers = {
  organize: [],
  goals: [],
  routines: [],
  style: [],
  tracking: [],
  metrics: [],
  detail: DEFAULT_DETAIL,
  notes: {},
}

export const SETUP_QUESTIONS: SetupQuestion[] = [
  {
    id: 'organize',
    kind: 'multi',
    title: 'O que você deseja organizar?',
    subtitle: 'Escolha tudo que faz parte da sua vida hoje. Não precisa acertar agora.',
    optional: false,
    allowOther: true,
    options: [
      { value: 'Estudos', label: 'Estudos', icon: '📚', description: 'Matérias, leituras e revisões' },
      { value: 'Trabalho', label: 'Trabalho', icon: '💼', description: 'Projetos, tarefas e reuniões' },
      { value: 'Finanças', label: 'Finanças', icon: '💳', description: 'Gastos, receitas e metas' },
      { value: 'Saúde', label: 'Saúde', icon: '🌿', description: 'Rotinas, hábitos e registros' },
      { value: 'Projetos', label: 'Projetos', icon: '🧩', description: 'Ideias que viram entregas' },
      { value: 'Idiomas', label: 'Idiomas', icon: '🗣️', description: 'Vocabulário e prática' },
      { value: 'Vida pessoal', label: 'Vida pessoal', icon: '🏡', description: 'Rotina, casa e relações' },
      { value: 'Outro', label: 'Outro', icon: '✨', description: 'Conte com as suas palavras' },
    ],
  },
  {
    id: 'goals',
    kind: 'multi',
    title: 'Quais são seus principais objetivos?',
    subtitle: 'Eles aparecerão como referência no seu espaço, sem virar cobrança.',
    optional: true,
    allowOther: true,
    options: [
      { value: 'Organizar a rotina', label: 'Organizar a rotina', icon: '🧭' },
      { value: 'Aprender algo novo', label: 'Aprender algo novo', icon: '🌱' },
      { value: 'Cumprir prazos', label: 'Cumprir prazos', icon: '⏱️' },
      { value: 'Cuidar da saúde', label: 'Cuidar da saúde', icon: '💚' },
      { value: 'Economizar', label: 'Economizar', icon: '🏦' },
      { value: 'Criar projetos', label: 'Criar projetos', icon: '🚀' },
      { value: 'Outro', label: 'Outro', icon: '✨' },
    ],
  },
  {
    id: 'routines',
    kind: 'multi',
    title: 'Quais áreas fazem parte da sua rotina?',
    subtitle: 'Isso ajuda a sugerir espaços úteis, nunca a limitar o que você pode criar.',
    optional: true,
    allowOther: true,
    options: [
      { value: 'Manhã', label: 'Manhã', icon: '🌤️' },
      { value: 'Trabalho ou estudo', label: 'Trabalho ou estudo', icon: '🧑‍💻' },
      { value: 'Tarde', label: 'Tarde', icon: '☀️' },
      { value: 'Noite', label: 'Noite', icon: '🌙' },
      { value: 'Fim de semana', label: 'Fim de semana', icon: '🗓️' },
      { value: 'Outro', label: 'Outro', icon: '✨' },
    ],
  },
  {
    id: 'style',
    kind: 'single',
    title: 'Como você prefere organizar suas atividades?',
    subtitle: 'Escolha o que parece mais natural para você.',
    optional: true,
    options: [
      { value: 'Listas simples', label: 'Listas simples', icon: '☑️', description: 'Rápido e direto' },
      { value: 'Datas e prazos', label: 'Datas e prazos', icon: '📅', description: 'Organizado no tempo' },
      { value: 'Projetos', label: 'Projetos', icon: '🧩', description: 'Agrupado por iniciativa' },
      { value: 'Fluxo livre', label: 'Fluxo livre', icon: '🌊', description: 'Sem regras fixas' },
    ],
  },
  {
    id: 'tracking',
    kind: 'multi',
    title: 'O que deseja acompanhar?',
    subtitle: 'Você poderá mudar tudo depois.',
    optional: true,
    allowOther: true,
    options: [
      { value: 'Hábitos', label: 'Hábitos', icon: '🔄' },
      { value: 'Tarefas', label: 'Tarefas', icon: '✅' },
      { value: 'Projetos', label: 'Projetos', icon: '🧩' },
      { value: 'Compromissos', label: 'Compromissos', icon: '📆' },
      { value: 'Anotações', label: 'Anotações', icon: '📝' },
      { value: 'Outro', label: 'Outro', icon: '✨' },
    ],
  },
  {
    id: 'metrics',
    kind: 'multi',
    title: 'Quais indicadores gostaria de ver?',
    subtitle: 'Só o que você escolher aparecerá no seu painel.',
    optional: true,
    allowOther: true,
    visibleWhen: (answers) => answers.tracking.length > 0 || answers.goals.length > 0,
    options: [
      { value: 'Tarefas concluídas', label: 'Tarefas concluídas', icon: '✔️' },
      { value: 'Progresso de hábitos', label: 'Progresso de hábitos', icon: '📈' },
      { value: 'Páginas ativas', label: 'Páginas ativas', icon: '📄' },
      { value: 'Atividade recente', label: 'Atividade recente', icon: '🕒' },
      { value: 'Outro', label: 'Outro', icon: '✨' },
    ],
  },
  {
    id: 'detail',
    kind: 'scale',
    title: 'Qual nível de detalhe combina com você?',
    subtitle: 'Cada número muda os modelos iniciais. O nível 3 é o ponto de equilíbrio.',
    optional: true,
    minLabel: '1 · Essencial',
    maxLabel: '5 · Completo',
  },
  {
    id: 'notes',
    kind: 'text',
    title: 'Algo que devemos saber? (opcional)',
    subtitle: 'Escreva livremente. Isso fica apenas no seu dispositivo.',
    optional: true,
    visibleWhen: (answers) => answers.organize.includes('Outro') || Boolean(answers.notes.geral),
  },
]

export function visibleQuestions(answers: SetupAnswers): SetupQuestion[] {
  return SETUP_QUESTIONS.filter((question) => !question.visibleWhen || question.visibleWhen(answers))
}

export function answerValue(answers: SetupAnswers, id: keyof SetupAnswers): string[] {
  const value = answers[id]
  return Array.isArray(value) ? value : value ? [String(value)] : []
}

export function toggleAnswer(answers: SetupAnswers, id: keyof SetupAnswers, value: string): SetupAnswers {
  if (id === 'notes' || id === 'detail') return answers
  const current = answerValue(answers, id)
  const next = current.includes(value) ? current.filter((item) => item !== value) : [...current, value]
  return { ...answers, [id]: next }
}

export function setAnswer(answers: SetupAnswers, id: keyof SetupAnswers, value: string | null): SetupAnswers {
  switch (id) {
    case 'notes':
      return { ...answers, notes: { ...answers.notes, geral: value ?? '' } }
    case 'detail': {
      const level = Number(value)
      return {
        ...answers,
        detail: DETAIL_LEVELS.includes(level as DetailLevel) ? level as DetailLevel : DEFAULT_DETAIL,
      }
    }
    default:
      return { ...answers, [id]: value ? [value] : [] }
  }
}
