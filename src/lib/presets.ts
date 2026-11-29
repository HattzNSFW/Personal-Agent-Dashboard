import type { Block, BlockType, CalloutTone, ChartKind, DetailLevel } from '../types/domain'

export interface PresetBlock {
  type: BlockType
  text: string
  checked?: boolean
  tone?: CalloutTone
  url?: string
  language?: string
  caption?: string
  rows?: string[][]
}

interface TemplatePreset {
  overview: PresetBlock[]
  children: Record<string, PresetBlock[]>
}

const DETAIL_BLOCK_COUNTS: Record<DetailLevel, number> = { 1: 1, 2: 3, 3: 6, 4: 9, 5: 12 }

const paragraph = (text: string): PresetBlock => ({ type: 'paragraph', text })
const todo = (text: string, checked = false): PresetBlock => ({ type: 'todo', text, checked })
const bullet = (text: string): PresetBlock => ({ type: 'bulleted', text })
const callout = (text: string, tone: CalloutTone = 'info'): PresetBlock => ({ type: 'callout', text, tone })
const table = (rows: string[][]): PresetBlock => ({ type: 'table', text: '', rows })
const quote = (text: string): PresetBlock => ({ type: 'quote', text })

/**
 * Presets are editable examples, not fixed content. The first blocks are the
 * essential ones; each extra level reveals one more layer of organization.
 */
const PRESETS: Record<string, TemplatePreset> = {
  notes: {
    overview: [
      paragraph('Um espaço neutro para pensar, registrar e voltar depois.'),
      callout('Use as páginas abaixo para separar captura rápida, referências e diário.', 'idea'),
      bullet('Escreva primeiro. Organize depois.'),
      quote('Ideias não precisam nascer prontas.'),
      table([['Tipo', 'Onde fica', 'Revisão'], ['Ideia', 'Notas rápidas', 'Semanal']]),
    ],
    children: {
      'Notas rápidas': [
        paragraph('Capture ideias sem precisar organizar nada antes.'),
        todo('Anotar uma ideia que apareceu hoje'),
        todo('Revisar o que anotei esta semana', true),
        callout('Capture sem medo de bagunçar: o importante é registrar.', 'idea'),
        quote('Uma linha hoje pode virar um projeto amanhã.'),
      ],
      Referências: [
        paragraph('Guarde links, livros e materiais que deseja revisitar.'),
        todo('Adicionar uma referência que quero reler'),
        bullet('Livro, artigo ou vídeo — o formato não importa'),
        callout('Escreva por que essa referência importa para você.', 'idea'),
        table([['Referência', 'Por que guardei', 'Revisão'], ['', '', '']]),
      ],
      Diário: [
        paragraph('Registre o que aconteceu e como você se sentiu.'),
        todo('Escrever três linhas sobre o dia'),
        todo('Destacar algo que aprendi', true),
        callout('Escreva como foi, não como deveria ter sido.', 'idea'),
        table([['Data', 'Humor', 'Aprendizado'], ['', '', '']]),
      ],
    },
  },
  tasks: {
    overview: [
      paragraph('Listas de verificação organizadas por contexto.'),
      callout('Checklists aparecem no painel inicial e alimentam o progresso.'),
      todo('Revisar a lista de para fazer'),
      bullet('Use prioridades quando a semana ficar cheia.'),
      table([['Tarefa', 'Prioridade', 'Prazo'], ['', '', '']]),
    ],
    children: {
      'Para fazer': [
        paragraph('Use blocos de checklist para acompanhar cada item.'),
        todo('Primeira tarefa de exemplo'),
        todo('Segunda tarefa de exemplo'),
        callout('Marque como concluído para acompanhar o progresso.', 'info'),
        table([['Tarefa', 'Feito?'], ['', '']]),
      ],
      Concluídas: [
        paragraph('Registre o que já foi finalizado.'),
        todo('Modelo concluído', true),
        bullet('O que funcionou bem?'),
        callout('Registrar conclusões ajuda a ver padrões.', 'success'),
        table([['Tarefa', 'Data'], ['', '']]),
      ],
      Prioridades: [
        paragraph('Separe o que realmente importa nesta semana.'),
        todo('Definir a prioridade da semana'),
        todo('Remover o que não é essencial'),
        callout('Limite a três prioridades por semana.', 'warning'),
        table([['Prioridade', 'Por que importa'], ['', '']]),
      ],
    },
  },
  projects: {
    overview: [
      paragraph('Projetos, etapas e prazos em um só lugar.'),
      callout('Cada projeto pode virar uma página filha com seus próprios blocos.'),
      bullet('Defina objetivo, próximo passo e prazo.'),
      table([['Projeto', 'Objetivo', 'Próximo passo'], ['', '', '']]),
      quote('Grandes entregas começam pequenas.'),
    ],
    children: {
      'Projetos ativos': [
        paragraph('Descreva o objetivo de cada projeto e seu próximo passo.'),
        todo('Escrever o objetivo do projeto'),
        todo('Definir o próximo passo'),
        callout('Se não há próximo passo, o projeto ainda não está pronto.', 'idea'),
        table([['Projeto', 'Objetivo', 'Status'], ['', '', '']]),
      ],
      Planejamento: [
        paragraph('Divida grandes entregas em etapas menores.'),
        bullet('Etapa 1 — descobrir'),
        bullet('Etapa 2 — executar'),
        callout('Divida até caber em uma sessão de trabalho.', 'info'),
        table([['Etapa', 'Responsável', 'Prazo'], ['', '', '']]),
      ],
      Arquivo: [
        paragraph('Projetos encerrados, mantidos para consulta.'),
        todo('Revisar projetos encerrados'),
        bullet('O que aprendi com este projeto?'),
        callout('Arquivo serve para consulta, não para cobrança.', 'success'),
        table([['Projeto', 'Conclusão', 'Aprendizado'], ['', '', '']]),
      ],
    },
  },
  studies: {
    overview: [
      paragraph('Disciplinas, matérias, tarefas e revisões.'),
      callout('Use disciplinas para separar matérias e revisões.'),
      bullet('Registre leituras e exercícios onde fizer sentido.'),
      table([['Matéria', 'Tópico', 'Status'], ['', '', '']]),
      quote('Revisão curta e frequente vence maratona rara.'),
    ],
    children: {
      Disciplinas: [
        paragraph('Liste as disciplinas e matérias que deseja acompanhar.'),
        bullet('Matemática — tópicos'),
        bullet('Português — tópicos'),
        callout('Uma disciplina por página filha funciona bem.', 'idea'),
        table([['Disciplina', 'Professor/a', 'Material'], ['', '', '']]),
      ],
      'Tarefas de estudo': [
        paragraph('Anote leituras, exercícios e entregas.'),
        todo('Ler o capítulo 1'),
        todo('Fazer exercícios de revisão'),
        callout('Transforme “estudar” em uma ação concreta.', 'warning'),
        table([['Tarefa', 'Matéria', 'Prazo'], ['', '', '']]),
      ],
      Revisões: [
        paragraph('Monte um calendário de revisões por matéria.'),
        todo('Revisar o que errei'),
        bullet('Repetir em 1 dia, 7 dias e 30 dias'),
        callout('Revisão espaçada fixa melhor.', 'info'),
        table([['Tópico', 'Última revisão', 'Próxima'], ['', '', '']]),
      ],
      'Banco de questões': [
        paragraph('Registre questões e pontos que precisam de atenção.'),
        todo('Registrar uma questão difícil'),
        bullet('Por que errei?'),
        callout('Escreva o raciocínio, não só a resposta.', 'idea'),
        table([['Questão', 'Erro', 'Acerto'], ['', '', '']]),
      ],
    },
  },
  finance: {
    overview: [
      paragraph('Receitas, despesas, orçamento e acompanhamento.'),
      callout('Números simples já ajudam a decidir.'),
      bullet('Registre entradas e saídas com data.'),
      table([['Tipo', 'Categoria', 'Valor'], ['', '', '']]),
      quote('Clareza financeira começa com registro, não com planilha perfeita.'),
    ],
    children: {
      'Receitas e despesas': [
        paragraph('Registre entradas e saídas com datas e valores.'),
        todo('Anotar gasto de hoje'),
        todo('Conferir entradas da semana'),
        callout('Data + valor + categoria é suficiente.', 'info'),
        table([['Data', 'Descrição', 'Valor'], ['', '', '']]),
      ],
      Orçamento: [
        paragraph('Defina limites por categoria.'),
        todo('Definir limite para alimentação'),
        bullet('Revisar no fim da semana'),
        callout('Limite é guia, não punição.', 'idea'),
        table([['Categoria', 'Limite', 'Gasto'], ['', '', '']]),
      ],
      'Metas financeiras': [
        paragraph('Acompanhe objetivos de curto e longo prazo.'),
        todo('Definir uma meta de curto prazo'),
        bullet('Quanto guardei este mês?'),
        callout('Meta sem prazo é só desejo.', 'warning'),
        table([['Meta', 'Prazo', 'Valor'], ['', '', '']]),
      ],
    },
  },
  health: {
    overview: [
      paragraph('Hábitos, registros pessoais e bem-estar.'),
      callout('Registre sem julgar.'),
      bullet('Hábitos e registros aparecem no painel.'),
      table([['Hábito', 'Frequência', 'Status'], ['', '', '']]),
      quote('Cuidar também é acompanhar.'),
    ],
    children: {
      Hábitos: [
        paragraph('Acompanhe rotinas com listas de verificação.'),
        todo('Beber água'),
        todo('Caminhar 10 minutos'),
        callout('Checklists de hábitos alimentam o progresso.', 'info'),
        table([['Hábito', 'Seg', 'Ter'], ['', '', '']]),
      ],
      Registros: [
        paragraph('Anote observações importantes sobre seu bem-estar.'),
        todo('Anotar como me senti hoje'),
        bullet('Sono, energia, humor'),
        callout('Observar antes de mudar.', 'idea'),
        table([['Data', 'Sono', 'Humor'], ['', '', '']]),
      ],
      'Rotina semanal': [
        paragraph('Planeje uma rotina simples por semana.'),
        todo('Planejar a semana'),
        bullet('Segunda — foco'),
        callout('Rotina é apoio, não prisão.', 'success'),
        table([['Dia', 'Foco', 'Descanso'], ['', '', '']]),
      ],
    },
  },
  work: {
    overview: [
      paragraph('Atividades, compromissos e acompanhamento profissional.'),
      callout('Separe execução de compromissos.'),
      bullet('Use datas para prazos importantes.'),
      table([['Atividade', 'Prazo', 'Status'], ['', '', '']]),
      quote('Trabalho organizado não é trabalho rígido.'),
    ],
    children: {
      Atividades: [
        paragraph('Liste tarefas profissionais e seus responsáveis.'),
        todo('Responder e-mails pendentes'),
        todo('Preparar próxima reunião'),
        callout('Uma atividade por bloco facilita revisar.', 'info'),
        table([['Atividade', 'Responsável', 'Prazo'], ['', '', '']]),
      ],
      Compromissos: [
        paragraph('Registre reuniões e prazos.'),
        todo('Reunião de exemplo — 15:00'),
        bullet('Local ou link'),
        callout('Registre o contexto, não só o horário.', 'idea'),
        table([['Data', 'Compromisso', 'Preparo'], ['', '', '']]),
      ],
      Carreira: [
        paragraph('Acompanhe aprendizados e objetivos profissionais.'),
        todo('Anotar um aprendizado da semana'),
        bullet('Objetivo profissional'),
        callout('Carreira se constrói em pequenos registros.', 'success'),
        table([['Marco', 'Aprendizado', 'Próximo'], ['', '', '']]),
      ],
    },
  },
  languages: {
    overview: [
      paragraph('Vocabulário, prática e acompanhamento de aprendizado.'),
      callout('Colete palavras e transforme em uso.'),
      bullet('Prática curta todos os dias.'),
      table([['Palavra', 'Significado', 'Exemplo'], ['', '', '']]),
      quote('Idioma se aprende usando, não só guardando.'),
    ],
    children: {
      Vocabulário: [
        paragraph('Colete palavras e expressões novas.'),
        todo('Adicionar cinco palavras novas'),
        bullet('palavra — significado'),
        callout('Escreva uma frase de exemplo.', 'idea'),
        table([['Palavra', 'Significado', 'Exemplo'], ['', '', '']]),
      ],
      Prática: [
        paragraph('Registre sessões de escuta, leitura e conversação.'),
        todo('Escutar por 10 minutos'),
        todo('Escrever três frases'),
        callout('Registre o que foi difícil.', 'info'),
        table([['Data', 'Atividade', 'Duração'], ['', '', '']]),
      ],
      Progresso: [
        paragraph('Defina marcos de aprendizado.'),
        todo('Definir marco do mês'),
        bullet('O que já consigo fazer?'),
        callout('Marcos concretos mostram o caminho.', 'success'),
        table([['Marco', 'Status', 'Data'], ['', '', '']]),
      ],
    },
  },
  calendar: {
    overview: [
      paragraph('Compromissos e datas importantes em um espaço único.'),
      callout('Datas importantes aparecem no painel inicial.'),
      bullet('Use propriedades com datas nas páginas.'),
      table([['Data', 'Compromisso', 'Contexto'], ['', '', '']]),
      quote('Agenda é memória externa.'),
    ],
    children: {
      Agenda: [
        paragraph('Anote compromissos com data e contexto.'),
        todo('Compromisso de exemplo'),
        bullet('Preparo necessário'),
        callout('Anote o que precisa levar ou ler antes.', 'info'),
        table([['Data', 'Horário', 'Compromisso'], ['', '', '']]),
      ],
      'Datas importantes': [
        paragraph('Registre aniversários e marcos.'),
        todo('Aniversário de exemplo'),
        bullet('Marco pessoal'),
        callout('Celebrar também é organizar.', 'idea'),
        table([['Data', 'Pessoa/Evento', 'Lembrete'], ['', '', '']]),
      ],
    },
  },
}

interface Extras {
  chart?: ChartKind
  calendar?: boolean
}

const CHART_LABELS: Record<ChartKind, string> = {
  tasks: 'Progresso das tarefas · dados reais',
  spaces: 'Blocos por espaço · dados reais',
  activity: 'Atividade dos últimos 7 dias · dados reais',
  routines: 'Rotinas concluídas',
  manual: 'Valores manuais · comece zerado',
}

const OVERVIEW_EXTRAS: Record<string, Extras> = {
  tasks: { chart: 'tasks', calendar: true },
  projects: { chart: 'spaces', calendar: true },
  studies: { chart: 'tasks', calendar: true },
  finance: { chart: 'manual', calendar: true },
  health: { chart: 'routines', calendar: true },
  work: { chart: 'spaces', calendar: true },
  languages: { chart: 'activity' },
  calendar: { chart: 'activity', calendar: true },
}

const CHILD_EXTRAS: Record<string, Extras> = {
  'tasks:Para fazer': { chart: 'tasks', calendar: true },
  'tasks:Concluídas': { chart: 'tasks' },
  'tasks:Prioridades': { calendar: true },
  'projects:Projetos ativos': { chart: 'spaces', calendar: true },
  'projects:Planejamento': { calendar: true },
  'projects:Arquivo': { chart: 'activity' },
  'studies:Disciplinas': { chart: 'spaces' },
  'studies:Tarefas de estudo': { chart: 'tasks' },
  'studies:Revisões': { calendar: true },
  'studies:Banco de questões': { chart: 'activity' },
  'finance:Receitas e despesas': { chart: 'manual' },
  'finance:Orçamento': { chart: 'manual' },
  'finance:Metas financeiras': { chart: 'manual', calendar: true },
  'health:Hábitos': { chart: 'routines' },
  'health:Registros': { chart: 'activity' },
  'health:Rotina semanal': { calendar: true },
  'work:Atividades': { chart: 'spaces' },
  'work:Compromissos': { calendar: true },
  'work:Carreira': { chart: 'activity' },
  'languages:Prática': { chart: 'activity' },
  'languages:Progresso': { chart: 'manual' },
  'calendar:Agenda': { calendar: true },
  'calendar:Datas importantes': { calendar: true },
}

const TAIL: PresetBlock[] = [
  bullet('Revise este espaço uma vez por semana.'),
  callout('Tudo aqui é exemplo: edite, mova ou remova os blocos.', 'idea'),
  table([['Item', 'Status', 'Próxima ação'], ['', '', '']]),
  quote('Estrutura é apoio, não obrigação.'),
  todo('Personalizar este espaço'),
]

/** Gráfico entra no nível 3 e calendário no nível 4; o restante completa o nível 5. */
function enrich(base: PresetBlock[], extras: Extras): PresetBlock[] {
  const withChart = extras.chart
    ? [
      ...base.slice(0, 3),
      {
        type: 'chart',
        text: CHART_LABELS[extras.chart],
        caption: extras.chart,
        // Gráficos manuais e de rotina começam zerados; nada é inventado.
        rows: extras.chart === 'manual'
          ? [['Item', 'Valor'], ['', '']]
          : extras.chart === 'routines'
            ? [['Rotina', 'Concluídas'], ['', '']]
            : [],
      } as PresetBlock,
      ...base.slice(3),
    ]
    : base
  const withCalendar = extras.calendar
    ? [
      ...withChart,
      {
        type: 'calendar',
        text: 'Calendário e datas importantes',
        rows: [],
      } as PresetBlock,
    ]
    : withChart
  return [...withCalendar, ...TAIL]
}

export function presetForOverview(templateKey: string, description: string, level: DetailLevel): PresetBlock[] {
  const preset = PRESETS[templateKey]?.overview ?? [
    paragraph(description),
    callout('Edite estes blocos para transformar este espaço no seu.', 'idea'),
    bullet('Comece pelo essencial.'),
    quote('Este é apenas um ponto de partida.'),
    table([['Item', 'Detalhe'], ['', '']]),
  ]
  return enrich(preset, OVERVIEW_EXTRAS[templateKey] ?? {}).slice(0, DETAIL_BLOCK_COUNTS[level])
}

export function presetForChild(
  templateKey: string,
  title: string,
  hint: string,
  level: DetailLevel,
): PresetBlock[] {
  const preset = PRESETS[templateKey]?.children[title] ?? [
    paragraph(hint || `Organize ${title} aqui.`),
    todo('Primeiro item de exemplo'),
    bullet('O que precisa ser lembrado?'),
    callout('Edite ou remova estes blocos à vontade.', 'idea'),
    quote('Estrutura é apoio, não regra.'),
  ]
  return enrich(preset, CHILD_EXTRAS[`${templateKey}:${title}`] ?? {}).slice(0, DETAIL_BLOCK_COUNTS[level])
}

const PRESET_SIGNATURES = new Set<string>(
  [
    ...Object.values(PRESETS).flatMap((entry) => [
      ...entry.overview,
      ...Object.values(entry.children).flat(),
    ]),
    ...TAIL,
    ...Object.entries(CHART_LABELS).map(([kind, text]) => ({ type: 'chart' as const, text, caption: kind })),
    { type: 'calendar' as const, text: 'Calendário e datas importantes' },
    paragraph('Edite estes blocos para transformar este espaço no seu.'),
    bullet('Comece pelo essencial.'),
    quote('Este é apenas um ponto de partida.'),
    todo('Primeiro item de exemplo'),
    bullet('O que precisa ser lembrado?'),
    callout('Edite ou remova estes blocos à vontade.', 'idea'),
    quote('Estrutura é apoio, não regra.'),
  ].map((item) => `${item.type}|${item.text.trim()}`),
)

/** Reconhece blocos gerados por presets mesmo em backups sem o campo `example`. */
export function isPresetSignature(block: Pick<Block, 'type' | 'text'>): boolean {
  return PRESET_SIGNATURES.has(`${block.type}|${block.text.trim()}`)
}

/** Um bloco antigo só é exemplo se nunca tinha sido alterado e bate com um preset. */
export function inferExampleStatus(
  block: Pick<Block, 'type' | 'text' | 'createdAt' | 'updatedAt'>,
): boolean {
  return block.createdAt === block.updatedAt && isPresetSignature(block)
}
