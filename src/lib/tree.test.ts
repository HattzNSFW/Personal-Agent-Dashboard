import { describe, expect, it } from 'vitest'
import { makePage } from './factory'
import { childrenOf, descendantIds, movePage, nudgePage } from './tree'

describe('tree', () => {
  it('lists all descendants recursively', () => {
    const root = makePage({ title: 'Root' })
    const child = makePage({ title: 'Child', parentId: root.id })
    const grandchild = makePage({ title: 'Grandchild', parentId: child.id })
    const pages = [root, child, grandchild]
    expect(descendantIds(pages, root.id)).toEqual([child.id, grandchild.id])
  })

  it('refuses to move a page into its own descendant', () => {
    const root = makePage()
    const child = makePage({ parentId: root.id })
    const pages = [root, child]
    expect(movePage(pages, root.id, child.id, 'inside')).toBe(pages)
  })

  it('moves a page to a new parent at the end', () => {
    const first = makePage({ order: 0 })
    const second = makePage({ order: 1 })
    const target = makePage({ order: 2 })
    const pages = [first, second, target]
    const result = movePage(pages, first.id, target.id, 'inside')
    expect(result.find((page) => page.id === first.id)?.parentId).toBe(target.id)
    expect(childrenOf(result, null).map((page) => page.id)).toEqual([second.id, target.id])
    expect(childrenOf(result, target.id).map((page) => page.id)).toEqual([first.id])
  })

  it('nudges a page among siblings without changing other parents', () => {
    const first = makePage({ order: 0 })
    const second = makePage({ order: 1 })
    const other = makePage({ parentId: first.id })
    const result = nudgePage([first, second, other], first.id, 'down')
    expect(childrenOf(result, null).map((page) => page.id)).toEqual([second.id, first.id])
    expect(result.find((page) => page.id === other.id)?.parentId).toBe(first.id)
  })
})
