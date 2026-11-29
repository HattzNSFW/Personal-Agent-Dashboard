import type { BlockType } from '../types/domain'

export interface BlockTypeInfo {
  type: BlockType
  label: string
  icon: string
  hint: string
}

export const BLOCK_TYPES: BlockTypeInfo[] = [
  { type: 'paragraph', label: 'Texto', icon: '¶', hint: 'Parágrafo simples' },
  { type: 'heading', label: 'Título', icon: 'H', hint: 'Título de seção' },
  { type: 'subheading', label: 'Subtítulo', icon: 'h', hint: 'Subtítulo de seção' },
  { type: 'bulleted', label: 'Lista', icon: '•', hint: 'Lista com marcadores' },
  { type: 'numbered', label: 'Lista numerada', icon: '1.', hint: 'Lista ordenada' },
  { type: 'todo', label: 'Checklist', icon: '☑', hint: 'Item que pode ser concluído' },
  { type: 'divider', label: 'Divisor', icon: '—', hint: 'Separador visual' },
  { type: 'callout', label: 'Callout', icon: '💡', hint: 'Destaque com tom' },
  { type: 'image', label: 'Imagem', icon: '🖼', hint: 'Imagem salva localmente' },
  { type: 'file', label: 'Arquivo', icon: '📎', hint: 'Arquivo salvo localmente' },
  { type: 'link', label: 'Link', icon: '🔗', hint: 'Endereço com descrição' },
  { type: 'table', label: 'Tabela', icon: '▦', hint: 'Tabela simples' },
  { type: 'quote', label: 'Citação', icon: '❝', hint: 'Texto em destaque' },
  { type: 'code', label: 'Código', icon: '</>', hint: 'Trecho de código' },
  { type: 'chart', label: 'Gráfico', icon: '▥', hint: 'Dados do espaço, rotinas ou valores manuais' },
  { type: 'calendar', label: 'Calendário', icon: '▦', hint: 'Datas das páginas e eventos locais' },
]
