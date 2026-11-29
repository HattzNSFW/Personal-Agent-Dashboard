import type { ID, Page } from '../types/domain'

export function childrenOf(pages: Page[], parentId: ID | null): Page[] {
  return pages.filter((page) => page.parentId === parentId).sort((a, b) => a.order - b.order)
}

export function descendantIds(pages: Page[], id: ID): ID[] {
  const result: ID[] = []
  const visit = (parentId: ID) => {
    for (const child of pages.filter((page) => page.parentId === parentId)) {
      result.push(child.id)
      visit(child.id)
    }
  }
  visit(id)
  return result
}

export function movePage(
  pages: Page[],
  id: ID,
  targetId: ID,
  position: 'before' | 'after' | 'inside',
): Page[] {
  const moving = pages.find((page) => page.id === id)
  const target = pages.find((page) => page.id === targetId)
  if (!moving || !target || id === targetId) return pages
  if (descendantIds(pages, id).includes(targetId)) return pages

  const newParentId = position === 'inside' ? target.id : target.parentId
  const siblings = childrenOf(pages, newParentId).filter((page) => page.id !== id)
  const targetIndex = siblings.findIndex((page) => page.id === targetId)
  const index = position === 'inside'
    ? siblings.length
    : position === 'before'
      ? Math.max(0, targetIndex)
      : targetIndex < 0
        ? siblings.length
        : targetIndex + 1

  const updatedSiblings = [...siblings]
  updatedSiblings.splice(index, 0, { ...moving, parentId: newParentId })
  const changes = new Map<ID, { parentId: ID | null; order: number }>()
  updatedSiblings.forEach((page, order) => changes.set(page.id, { parentId: newParentId, order }))

  if (moving.parentId !== newParentId) {
    childrenOf(pages, moving.parentId)
      .filter((page) => page.id !== id)
      .forEach((page, order) => changes.set(page.id, { parentId: moving.parentId, order }))
  }

  const now = Date.now()
  return pages.map((page) => {
    const change = changes.get(page.id)
    if (!change || (change.parentId === page.parentId && change.order === page.order)) return page
    return { ...page, parentId: change.parentId, order: change.order, updatedAt: now }
  })
}

export function nudgePage(pages: Page[], id: ID, direction: 'up' | 'down'): Page[] {
  const page = pages.find((entry) => entry.id === id)
  if (!page) return pages
  const siblings = childrenOf(pages, page.parentId)
  const index = siblings.findIndex((entry) => entry.id === id)
  const swapIndex = direction === 'up' ? index - 1 : index + 1
  if (swapIndex < 0 || swapIndex >= siblings.length) return pages
  const other = siblings[swapIndex]
  const now = Date.now()
  return pages.map((entry) => {
    if (entry.id === page.id) return { ...entry, order: other.order, updatedAt: now }
    if (entry.id === other.id) return { ...entry, order: page.order, updatedAt: now }
    return entry
  })
}

export function nudgeOrder<T extends { id: ID; order: number }>(items: T[], id: ID, direction: 'up' | 'down'): T[] {
  const sorted = [...items].sort((a, b) => a.order - b.order)
  const index = sorted.findIndex((item) => item.id === id)
  const swapIndex = direction === 'up' ? index - 1 : index + 1
  if (index < 0 || swapIndex < 0 || swapIndex >= sorted.length) return items
  const current = sorted[index]
  const other = sorted[swapIndex]
  return items.map((item) => {
    if (item.id === current.id) return { ...item, order: other.order }
    if (item.id === other.id) return { ...item, order: current.order }
    return item
  })
}
