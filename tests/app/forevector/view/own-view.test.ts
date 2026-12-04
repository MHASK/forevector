import 'fake-indexeddb/auto'
import { afterEach, beforeEach, expect, test } from 'bun:test'

import { followRoomPages } from '@open-pencil/collab'

import { collabEditor } from '@/app/collab/editor'
import { setActiveEditorStore } from '@/app/editor/active-store'
import { createEditorStore } from '@/app/editor/session/create'
import { toast } from '@/app/shell/ui'

/**
 * Forevector: what someone else deletes changes the person's view only where what it showed is
 * gone. A deleted layer leaves the selection quietly; a deleted page moves the view to the page
 * beside it, with a toast, never to some other place.
 */

type EditorStore = ReturnType<typeof createEditorStore>

let store: EditorStore

beforeEach(() => {
  store = createEditorStore()
  setActiveEditorStore(store)
  store.preparationController.acknowledgePresentation({
    renderVersion: Number.MAX_SAFE_INTEGER,
    sceneVersion: Number.MAX_SAFE_INTEGER
  })
  toast.toasts.value = []
})

afterEach(() => {
  store.dispose()
  toast.toasts.value = []
})

/** Lets the edit finish, and a page switch it started land. */
const settled = () =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, 0)
  })

function pages(...names: string[]) {
  const first = store.state.currentPageId
  return [first, ...names.map((name) => store.graph.addPage(name).id)]
}

test('a selected layer someone else deletes leaves the selection, and nothing else changes', async () => {
  const pageId = store.state.currentPageId
  const kept = store.graph.createNode('RECTANGLE', pageId, { x: 0, y: 0, width: 10, height: 10 })
  const frame = store.graph.createNode('FRAME', pageId, { x: 50, y: 0, width: 80, height: 80 })
  const inside = store.graph.createNode('RECTANGLE', frame.id, { width: 10, height: 10 })
  store.select([kept.id, inside.id])
  store.centerOn(40, 40, 2)
  const { panX, panY, zoom } = store.state

  // Another person, or an agent, deletes the frame around one of the selected layers.
  store.graph.deleteNode(frame.id)
  await settled()

  expect([...store.state.selectedIds]).toEqual([kept.id])
  expect({ panX: store.state.panX, panY: store.state.panY, zoom: store.state.zoom }).toEqual({
    panX,
    panY,
    zoom
  })
  expect(store.state.currentPageId).toBe(pageId)
  expect(toast.toasts.value).toEqual([])
})

test('when the last selected layer goes, nothing is selected', async () => {
  const pageId = store.state.currentPageId
  const only = store.graph.createNode('RECTANGLE', pageId, { width: 10, height: 10 })
  store.select([only.id])

  store.graph.deleteNode(only.id)
  await settled()

  expect(store.state.selectedIds.size).toBe(0)
})

test('the page on screen deleted by someone else gives way to the page after it, with a toast', async () => {
  const [first, second, third] = pages('Second', 'Third')
  await store.switchPage(second ?? '')

  store.graph.deleteNode(second ?? '')
  await settled()

  expect(store.state.currentPageId).toBe(third)
  expect(store.state.currentPageId).not.toBe(first)
  expect(toast.toasts.value.map((entry) => entry.message)).toEqual([
    'The page you were on was deleted. You’re on Third now.'
  ])
})

test('the last page deleted gives way to the one before it', async () => {
  const [, second, third] = pages('Second', 'Third')
  await store.switchPage(third ?? '')

  store.graph.deleteNode(third ?? '')
  await settled()

  expect(store.state.currentPageId).toBe(second)
})

test('deleting the page yourself moves on as it always did, without a toast', async () => {
  const [, second, third] = pages('Second', 'Third')
  await store.switchPage(second ?? '')

  store.deletePage(second ?? '')
  await settled()

  expect(store.state.currentPageId).toBe(third)
  expect(toast.toasts.value).toEqual([])
})

test("in a room, a peer deleting the page on screen moves to its neighbour, not the room's first page", async () => {
  const [, second, third] = pages('Second', 'Third')
  await store.switchPage(third ?? '')
  const follow = followRoomPages(collabEditor(store), () => undefined)

  store.graph.deleteNode(third ?? '')
  follow()
  await settled()

  expect(store.state.currentPageId).toBe(second)
  expect(toast.toasts.value).toHaveLength(1)
})
