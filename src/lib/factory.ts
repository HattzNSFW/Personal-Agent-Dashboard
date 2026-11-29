import type { BannerConfig, Block, BlockType, ID, Page } from '../types/domain'
import { createId } from './id'

export const DEFAULT_BANNER: BannerConfig = {
  kind: 'color',
  color: '#6d7fa8',
  galleryId: null,
  assetId: null,
  positionX: 50,
  positionY: 50,
  zoom: 1,
  overlay: 'dark',
  overlayIntensity: 45,
  contrast: 100,
  ratio: 'wide',
}

export function makePage(partial: Partial<Page> = {}): Page {
  const now = Date.now()
  return {
    id: partial.id ?? createId('page'),
    parentId: partial.parentId ?? null,
    title: partial.title ?? 'Sem título',
    icon: partial.icon ?? '📄',
    description: partial.description ?? '',
    order: partial.order ?? 0,
    favorite: partial.favorite ?? false,
    banner: partial.banner ?? null,
    properties: partial.properties ?? [],
    templateKey: partial.templateKey ?? null,
    createdAt: partial.createdAt ?? now,
    updatedAt: partial.updatedAt ?? now,
  }
}

export function makeBlock(pageId: ID, type: BlockType, partial: Partial<Block> = {}): Block {
  const now = Date.now()
  return {
    id: partial.id ?? createId('block'),
    pageId,
    type,
    order: partial.order ?? 0,
    text: partial.text ?? '',
    checked: partial.checked ?? false,
    example: partial.example ?? false,
    priority: partial.priority ?? (type === 'todo' ? 1 : undefined),
    url: partial.url ?? '',
    assetId: partial.assetId ?? null,
    caption: partial.caption ?? (type === 'chart' ? 'tasks' : type === 'calendar' ? 'month' : ''),
    language: partial.language ?? 'typescript',
    rows: partial.rows ?? (
      type === 'chart'
        ? [['Item', 'Valor'], ['', '']]
        : type === 'calendar'
          ? [['', '']]
          : [
            ['Coluna 1', 'Coluna 2'],
            ['', ''],
          ]
    ),
    tone: partial.tone ?? 'info',
    createdAt: partial.createdAt ?? now,
    updatedAt: partial.updatedAt ?? now,
  }
}
