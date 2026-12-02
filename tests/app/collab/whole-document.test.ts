import { describe, expect, test } from 'bun:test'

import type * as Y from 'yjs'

import { readPage } from '@open-pencil/collab'
import { exportFigFile, parseFigFile } from '@open-pencil/core/io/formats/fig'
import { initCodec } from '@open-pencil/kiwi/fig/codec'
import { SceneGraph } from '@open-pencil/scene-graph'
import { expectDefined } from '@open-pencil/test-support/assert'
import { createMemoryRooms } from '@open-pencil/test-support/collab/memory-transport'

import { openRoomSession, type RoomSession } from '@/app/collab/session'
import { createEditorStore, type EditorStore } from '@/app/editor/session'

const ROOM = 'cccccccccccccccccccccccccccccccc'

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

/** A stored document as a tab opens it: only the page it shows has loaded. */
async function openStored(bytes: Uint8Array): Promise<EditorStore> {
  const store = createEditorStore(
    await parseFigFile(Uint8Array.from(bytes).buffer, { populate: 'none' })
  )
  const first = expectDefined(store.graph.getPages()[0], 'first page')
  const prepared = await store.preparePage(first.id)
  if (prepared) store.commitPageSwitch(prepared)
  return store
}

const sections = (store: EditorStore) => {
  const second = expectDefined(store.graph.getPages()[1], 'second page')
  return store.graph
    .getChildren(second.id)
    .map((node) => node.name)
    .sort()
}

describe('stored documents in a room', () => {
  test('a room not given its document whole keeps the pages only the stored file has', async () => {
    const rooms = createMemoryRooms()
    const sessions: RoomSession[] = []
    const stores: EditorStore[] = []
    const docs: Y.Doc[] = []
    const open = (store: EditorStore, origin: 'shared' | 'joined') => {
      stores.push(store)
      const session = openRoomSession({
        roomId: ROOM,
        store,
        origin,
        holdsDocument: true,
        joinRoom: rooms.join,
        openSavedCopy: (_roomId, ydoc) => {
          docs.push(ydoc)
          return { whenSynced: Promise.resolve(), destroy: () => undefined }
        }
      })
      sessions.push(session)
      return session
    }
    try {
      const bytes = await twoPageFile()
      const grace = await openStored(bytes)
      open(grace, 'shared').shareDocument()
      await rooms.settle()
      // As a room shared before tabs loaded their whole document holds it: the second page no tab
      // loaded is there without its layers, and nothing says the room has the document whole.
      const room = expectDefined(docs[0], 'room document')
      const second = expectDefined(grace.graph.getPages()[1], 'second page').id
      room.transact(() => {
        room.getMap('meta').delete('wholeDocument')
        const nodes = room.getMap<Y.Map<unknown>>('nodes')
        for (const [id, ynode] of nodes) if (readPage(ynode) === second) nodes.delete(id)
      })
      await rooms.settle()
      expect(sections(grace)).toEqual([])

      const ada = await openStored(bytes)
      open(ada, 'joined')
      await rooms.settle()
      expect(sections(ada)).toEqual(['Section A', 'Section B'])
      // The tab that had them gave them to the room.
      expect(sections(grace)).toEqual(['Section A', 'Section B'])
      expect(room.getMap('meta').get('wholeDocument')).toBe(true)
    } finally {
      for (const session of sessions) session.dispose()
      for (const store of stores) store.preparationController.dispose()
    }
  })
})
