import 'fake-indexeddb/auto'
import { afterEach, describe, expect, test } from 'bun:test'

import { exportFigFile, parseFigFile } from '@open-pencil/core/io/formats/fig'
import { initCodec } from '@open-pencil/kiwi/fig/codec'
import { SceneGraph } from '@open-pencil/scene-graph'
import { expectDefined } from '@open-pencil/test-support/assert'

import { createEditorStore, type EditorStore } from '@/app/editor/session'

import { cleanups, openRoom, runCleanups, startRelay, until } from '#tests/helpers/collab/cloud'

afterEach(runCleanups)

/** A stored document of two pages, the second holding two sections. */
async function twoPageFile() {
  await initCodec()
  const graph = new SceneGraph()
  const first = expectDefined(graph.getPages()[0], 'first page')
  graph.createNode('RECTANGLE', first.id, { name: 'Card' })
  const second = graph.addPage('Second')
  graph.createNode('FRAME', second.id, { name: 'Section A', x: 10 })
  graph.createNode('FRAME', second.id, { name: 'Section B', x: 500 })
  return exportFigFile(graph)
}

/** Opens the stored document as a tab does: only the page it shows loads before the room opens. */
async function openStored(bytes: Uint8Array): Promise<EditorStore> {
  const graph = await parseFigFile(Uint8Array.from(bytes).buffer, { populate: 'none' })
  const store = createEditorStore(graph)
  cleanups.push(() => store.preparationController.dispose())
  const prepared = await store.preparePage(firstPage(store).id)
  if (prepared) store.commitPageSwitch(prepared)
  return store
}

const firstPage = (store: EditorStore) => expectDefined(store.graph.getPages()[0], 'first page')
const secondPage = (store: EditorStore) => expectDefined(store.graph.getPages()[1], 'second page')

const layersOf = (graph: SceneGraph, pageId: string) =>
  graph.getChildren(pageId).map((node) => node.name)

const sections = (store: EditorStore) => layersOf(store.graph, secondPage(store).id).sort()

/** Grace opens the stored document, shares it into an empty room, and loads its second page. */
async function sharedRoom(bytes: Uint8Array) {
  const relay = await startRelay()
  const documentId = crypto.randomUUID()
  const grace = await openStored(bytes)
  const room = openRoom(relay, grace, { documentId, name: 'Grace' })
  await until(() => room.session.roomHasDocument())
  // As a script's `page.loadAsync` loads a page the tab does not show.
  await grace.preparePageNodes(secondPage(grace).id)
  return { relay, documentId, grace }
}

async function joinedTab(
  bytes: Uint8Array,
  shared: Awaited<ReturnType<typeof sharedRoom>>,
  ready: (store: EditorStore) => boolean
) {
  const ada = await openStored(bytes)
  const room = openRoom(shared.relay, ada, { documentId: shared.documentId, name: 'Ada' })
  await until(() => room.session.hasDocument.value && ready(ada))
  return ada
}

/** Lets edits a tab made cross the relay to the other. */
const settle = () =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, 100)
  })

describe('Cloud document rooms, pages a tab has not loaded', () => {
  test('a second tab shows each layer of a page once, before and after it visits it', async () => {
    const bytes = await twoPageFile()
    const shared = await sharedRoom(bytes)
    const ada = await joinedTab(bytes, shared, (store) => sections(store).length > 0)
    expect(sections(ada)).toEqual(['Section A', 'Section B'])

    await ada.preparePageNodes(secondPage(ada).id)
    await settle()
    expect(sections(ada)).toEqual(['Section A', 'Section B'])
    expect(sections(shared.grace)).toEqual(['Section A', 'Section B'])
  })

  test('a layer removed in the room stays removed in a tab reopened from the stored file', async () => {
    const bytes = await twoPageFile()
    const shared = await sharedRoom(bytes)
    const { grace } = shared
    const removed = grace.graph
      .getChildren(secondPage(grace).id)
      .find((node) => node.name === 'Section B')
    grace.graph.deleteNode(expectDefined(removed, 'Section B').id)
    await settle()

    // The stored file still holds the layer: the room has not been saved since.
    const ada = await joinedTab(bytes, shared, (store) => sections(store).length > 0)
    await ada.preparePageNodes(secondPage(ada).id)
    await settle()
    expect(sections(ada)).toEqual(['Section A'])
    expect(sections(grace)).toEqual(['Section A'])
  })

  test('a layer removed in the room while a tab has not visited its page stays removed', async () => {
    const bytes = await twoPageFile()
    const shared = await sharedRoom(bytes)
    const { grace } = shared
    const ada = await joinedTab(bytes, shared, (store) => sections(store).length === 2)
    const removed = grace.graph
      .getChildren(secondPage(grace).id)
      .find((node) => node.name === 'Section B')
    grace.graph.deleteNode(expectDefined(removed, 'Section B').id)
    await until(() => sections(ada).length === 1)

    await ada.preparePageNodes(secondPage(ada).id)
    await settle()
    expect(sections(ada)).toEqual(['Section A'])
    expect(sections(grace)).toEqual(['Section A'])
  })

  test('a tab saves the layers it shows, not the stored file’s copies of them', async () => {
    const bytes = await twoPageFile()
    const shared = await sharedRoom(bytes)
    const { grace } = shared
    const ada = await joinedTab(bytes, shared, (store) => sections(store).length === 2)
    const removed = grace.graph
      .getChildren(secondPage(grace).id)
      .find((node) => node.name === 'Section B')
    grace.graph.deleteNode(expectDefined(removed, 'Section B').id)
    await until(() => sections(ada).length === 1)

    const saved = await parseFigFile(Uint8Array.from(await exportFigFile(ada.graph)).buffer)
    const savedSecond = expectDefined(saved.getPages()[1], 'saved second page')
    expect(layersOf(saved, savedSecond.id)).toEqual(['Section A'])
  })

  test('a page moved in the room keeps its place in a tab opened from the stored file', async () => {
    const bytes = await twoPageFile()
    const shared = await sharedRoom(bytes)
    const { grace } = shared
    grace.graph.insertChildAt(secondPage(grace).id, grace.graph.rootId, 0)
    const order = (store: EditorStore) => store.graph.getPages().map((page) => page.name)
    const moved = order(grace)
    expect(moved[0]).toBe('Second')
    await settle()

    const ada = await joinedTab(bytes, shared, (store) => order(store)[0] === 'Second')
    for (const page of ada.graph.getPages()) await ada.preparePageNodes(page.id)
    await settle()
    expect(order(ada)).toEqual(moved)
    expect(order(grace)).toEqual(moved)
  })
})
