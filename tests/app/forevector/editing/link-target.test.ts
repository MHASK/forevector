import { describe, expect, test } from 'bun:test'

import { firstPageId, makeSceneGraph } from '@open-pencil/test-support/scene'

import type { FocusStore } from '@/app/editor/selection/focus'
import { focusLinkedName, focusLinkedNode } from '@/app/forevector/editing/link-target'

/** Two pages, the second holding a frame, and a store that only records. */
function twoPages() {
  const graph = makeSceneGraph()
  const first = firstPageId(graph)
  const second = graph.addPage('Checkout').id
  const card = graph.createNode('FRAME', second, { name: 'Card' }).id
  const selected: string[][] = []
  let switches = 0
  const store: FocusStore = {
    graph,
    state: { currentPageId: first },
    select: (ids) => void selected.push(ids),
    zoomToSelection: () => undefined,
    loadPageNodes: async () => undefined,
    switchPage: async (id) => {
      switches++
      store.state.currentPageId = id
    },
    pageSwitchCount: () => switches
  }
  return { store, selected, first, second, card }
}

describe('what a copied link opens', () => {
  test('a page’s link opens the page and selects nothing', async () => {
    const { store, selected, second } = twoPages()
    expect(await focusLinkedNode(store, second)).toBe(true)
    expect(store.state.currentPageId).toBe(second)
    expect(selected).toEqual([])
  })

  test('a layer’s link selects it on its own page', async () => {
    const { store, selected, second, card } = twoPages()
    expect(await focusLinkedNode(store, card)).toBe(true)
    expect(store.state.currentPageId).toBe(second)
    expect(selected).toEqual([[card]])
  })

  test('a desktop link names a layer first, then a page', async () => {
    const { store, selected, first, second, card } = twoPages()
    expect(await focusLinkedName(store, 'Card')).toBe('found')
    expect(selected).toEqual([[card]])
    store.state.currentPageId = first
    expect(await focusLinkedName(store, 'Checkout')).toBe('found')
    expect(store.state.currentPageId).toBe(second)
    expect(await focusLinkedName(store, 'Nowhere')).toBe('missing')
  })
})
