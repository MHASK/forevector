import 'fake-indexeddb/auto'
import { afterEach, expect, test } from 'bun:test'

import { createEditorStore } from '@/app/editor/session/create'
import { createAgentView } from '@/app/presence/agent-view'
import { addAgent, follow, presenceOf } from '@/app/presence/registry'

/**
 * Forevector: only following moves the person's view to where an agent works, and stopping, by
 * a click on its face again, or by moving the view themselves, leaves the view where it is.
 */

type EditorStore = ReturnType<typeof createEditorStore>

const stores: EditorStore[] = []
afterEach(() => {
  for (const store of stores.splice(0)) store.dispose()
})

function setup() {
  const store = createEditorStore()
  stores.push(store)
  store.setViewportSize(1000, 600)
  // No canvas presents frames here; every page switch counts as shown.
  store.preparationController.acknowledgePresentation({
    renderVersion: Number.MAX_SAFE_INTEGER,
    sceneVersion: Number.MAX_SAFE_INTEGER
  })
  const a = store.state.currentPageId
  const b = store.graph.addPage('B').id
  store.centerOn(50, 60, 1.5)
  const agent = addAgent(store, 'chat')
  agent.update({ status: 'editing' })
  const view = createAgentView(store, a, (presence) => agent.update(presence))
  return { store, a, b, agent, view }
}

/** The canvas point at the middle of the person's view, and its zoom. */
function looking(store: EditorStore) {
  const { panX, panY, zoom, currentPageId } = store.state
  const { width, height } = store.getViewportSize()
  return {
    pageId: currentPageId,
    x: (width / 2 - panX) / zoom,
    y: (height / 2 - panY) / zoom,
    zoom
  }
}

const pageChange = (store: EditorStore) =>
  new Promise<string>((resolve) => {
    const stop = store.onEditorEvent('page:changed', (pageId) => {
      stop()
      resolve(pageId)
    })
  })

test('an agent moving about leaves the view alone until the person follows it', async () => {
  const { store, b, agent, view } = setup()
  const before = looking(store)

  view.moveTo(b)
  view.look({ pageId: b, center: { x: 300, y: 200 }, zoom: 2 })
  expect(looking(store)).toEqual(before)

  const switched = pageChange(store)
  follow(store, { kind: 'agent', agentId: agent.id })
  expect(await switched).toBe(b)
  expect(looking(store)).toEqual({ pageId: b, x: 300, y: 200, zoom: 2 })

  view.look({ pageId: b, center: { x: 500, y: 100 }, zoom: 0.5 })
  expect(looking(store)).toEqual({ pageId: b, x: 500, y: 100, zoom: 0.5 })

  // Clicking its face again stops following; where it goes next is its own business.
  follow(store, null)
  view.look({ pageId: b, center: { x: 900, y: 900 }, zoom: 3 })
  expect(looking(store)).toEqual({ pageId: b, x: 500, y: 100, zoom: 0.5 })
  expect(presenceOf(store).following.value).toBeNull()
})

test('panning or zooming yourself stops following', () => {
  const { store, a, agent, view } = setup()
  view.look({ pageId: a, center: { x: 300, y: 200 }, zoom: 1 })
  follow(store, { kind: 'agent', agentId: agent.id })
  expect(looking(store)).toMatchObject({ x: 300, y: 200 })

  store.applyZoom(-100, 500, 300)
  expect(presenceOf(store).following.value).toBeNull()
  const held = looking(store)
  view.look({ pageId: a, center: { x: 10, y: 10 }, zoom: 1 })
  expect(looking(store)).toEqual(held)
})

test('switching page yourself stops following', async () => {
  const { store, a, b, agent, view } = setup()
  view.look({ pageId: a, center: { x: 300, y: 200 }, zoom: 1 })
  follow(store, { kind: 'agent', agentId: agent.id })

  await store.switchPage(b)
  view.look({ pageId: a, center: { x: 10, y: 10 }, zoom: 1 })

  expect(presenceOf(store).following.value).toBeNull()
  expect(store.state.currentPageId).toBe(b)
})
