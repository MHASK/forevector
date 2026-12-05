import { describe, expect, test } from 'bun:test'

import { roomBaseHash } from '#collab/overlay/base-exchange'
import type { RoomAccess } from '#collab/room/access'
import { openCollabRoom, type RoomEditor } from '#collab/room/session'

import { SceneGraph } from '@onnich/scene-graph'
import { createMemoryRooms } from '@onnich/test-support/collab/memory-transport'

// A room on protocol 2 carries only edits over the file every peer opened.

const BASE = { hash: 'base-checksum', epoch: 0 }

/**
 * The same stored file, opened by one peer: a page with a frame holding a card, and a second
 * frame. Its layers have their records' IDs, the document's root among them, as a file's do.
 */
function openFile(peer: string) {
  let next = 0
  const graph = new SceneGraph(() => (next < 2 ? `0:${next++}` : `${peer}:${next++}`))
  const page = graph.getPages()[0]
  if (!page) throw new Error('Expected a page')
  graph.applyImportedStateDuring(() => {
    graph.createNodeWithId('1:2', 'FRAME', page.id, { name: 'Frame' })
    graph.createNodeWithId('1:3', 'RECTANGLE', '1:2', { name: 'Card' })
    graph.createNodeWithId('1:4', 'FRAME', page.id, { name: 'Aside' })
  })
  return graph
}

/** An editor of `graph` that edits it, and counts the room's changes it took as no edit. */
function editor(graph: SceneGraph): RoomEditor & { name: string; adopted: number } {
  const own = {
    graph,
    name: 'Poster',
    adopted: 0,
    isReadOnly: () => false,
    onEditorEvent: ((event, handler) =>
      graph.onNodeEvents({
        [event.replace('node:', '')]: handler
      } as never)) as RoomEditor['onEditorEvent'],
    requestRender: () => undefined,
    refreshVariables: () => undefined,
    refreshDocumentSettings: () => undefined,
    adoptChanges: (apply: () => void) => {
      own.adopted++
      apply()
    },
    get currentPageId() {
      return graph.getPages()[0]?.id ?? graph.rootId
    },
    switchPage: async () => undefined,
    get documentName() {
      return own.name
    },
    setDocumentName(name: string) {
      own.name = name
    },
    onDocumentRenamed: () => () => undefined
  }
  return own
}

describe('openCollabRoom on protocol 2', () => {
  test('peers over one base share edits, and the room holds only the edits', async () => {
    const rooms = createMemoryRooms()
    const a = editor(openFile('5'))
    const b = editor(openFile('6'))
    b.name = 'Untitled'
    const first = openCollabRoom({
      roomId: 'room',
      editor: a,
      joinRoom: rooms.join,
      holdsDocument: true,
      overlay: { base: BASE }
    })
    const second = openCollabRoom({
      roomId: 'room',
      editor: b,
      joinRoom: rooms.join,
      holdsDocument: true,
      overlay: { base: BASE }
    })
    expect(first.hasDocument()).toBe(false)
    expect(first.roomHasDocument()).toBe(false)
    expect(first.overlay?.enter()).toEqual({ kind: 'claimed' })
    await rooms.settle()
    expect(second.roomHasDocument()).toBe(true)
    expect(second.overlay?.enter()).toEqual({ kind: 'joined' })
    expect(first.hasDocument()).toBe(true)
    expect(second.hasDocument()).toBe(true)
    // The claimer's name is the room's.
    expect(b.name).toBe('Poster')

    a.graph.updateNode('1:3', { name: 'Hero card' })
    await rooms.settle()
    expect(b.graph.getNode('1:3')?.name).toBe('Hero card')
    expect(b.adopted).toBeGreaterThan(0)
    // The room never held the file's layers: only the one edit.
    expect(first.ydoc.getMap('nodes').size).toBe(0)
    expect([...(first.overlay?.sync.touchedLayerIds() ?? [])]).toEqual(['1:3'])

    // A move, and a layer one peer made, reach the other where they were put.
    b.graph.reparentNode('1:3', '1:4')
    const made = b.graph.createNode('ELLIPSE', '1:2', { name: 'Dot' })
    await rooms.settle()
    expect(a.graph.getNode('1:3')?.parentId).toBe('1:4')
    expect(a.graph.getNode(made.id)?.parentId).toBe('1:2')
    expect(first.ydoc.getMap('nodes').size).toBe(0)

    second.dispose()
    first.dispose()
  })

  test('a room over another file says which, and the peer joins nothing', async () => {
    const rooms = createMemoryRooms()
    const first = openCollabRoom({
      roomId: 'room',
      editor: editor(openFile('x')),
      joinRoom: rooms.join,
      overlay: { base: BASE }
    })
    first.overlay?.enter()
    await rooms.settle()
    const late = openCollabRoom({
      roomId: 'room',
      editor: editor(openFile('x')),
      joinRoom: rooms.join,
      overlay: { base: { hash: 'older-checksum', epoch: 0 } }
    })
    await rooms.settle()
    expect(late.overlay?.enter()).toEqual({ kind: 'other-base', base: BASE })
    expect(late.hasDocument()).toBe(false)
    late.dispose()
    first.dispose()
  })

  test('a peer with no server gets the room’s file from a peer, checked against its hash', async () => {
    const rooms = createMemoryRooms()
    const file = new Uint8Array(200_000).map((_, index) => index % 251)
    const base = { hash: await roomBaseHash(file), epoch: 0 }
    const sharer = openCollabRoom({
      roomId: 'room',
      editor: editor(openFile('5')),
      joinRoom: rooms.join,
      overlay: { base }
    })
    sharer.overlay?.enter()
    sharer.overlay?.serveBase(base.hash, file)
    const joiner = openCollabRoom({
      roomId: 'room',
      editor: editor(openFile('6')),
      joinRoom: rooms.join,
      overlay: {}
    })
    await rooms.settle()
    expect(joiner.overlay?.base()).toEqual(base)
    const fetched = joiner.overlay?.fetchBase(base.hash)
    await rooms.settle()
    expect(await fetched).toEqual(file)
    expect(joiner.overlay?.enter(base)).toEqual({ kind: 'joined' })
    joiner.dispose()
    sharer.dispose()
  })

  test('a file whose hash is not the one the room names is not taken', async () => {
    const rooms = createMemoryRooms()
    const file = new Uint8Array(1_000).fill(7)
    const named = await roomBaseHash(new Uint8Array(1_000).fill(8))
    const liar = openCollabRoom({
      roomId: 'room',
      editor: editor(openFile('5')),
      joinRoom: rooms.join,
      overlay: { base: { hash: named, epoch: 0 } }
    })
    liar.overlay?.serveBase(named, file)
    const joiner = openCollabRoom({
      roomId: 'room',
      editor: editor(openFile('6')),
      joinRoom: rooms.join,
      overlay: {}
    })
    await rooms.settle()
    const refused = expect(joiner.overlay?.fetchBase(named)).rejects.toThrow()
    await rooms.settle()
    await refused
    joiner.dispose()
    liar.dispose()
  })

  test('a peer on room protocol 1 is refused, and its document stays out', async () => {
    const rooms = createMemoryRooms()
    const two = openCollabRoom({
      roomId: 'room',
      editor: editor(openFile('5')),
      joinRoom: rooms.join,
      overlay: { base: BASE }
    })
    two.overlay?.enter()
    const one = openCollabRoom({
      roomId: 'room',
      editor: editor(openFile('6')),
      joinRoom: rooms.join
    })
    one.shareDocument()
    await rooms.settle()
    expect(two.ydoc.getMap('nodes').size).toBe(0)
    expect(one.ydoc.getMap('meta2').size).toBe(0)
    one.dispose()
    two.dispose()
  })

  test('a peer whose pass has not checked out is sent no file', async () => {
    const rooms = createMemoryRooms()
    const file = new Uint8Array(1_000).fill(3)
    const base = { hash: await roomBaseHash(file), epoch: 0 }
    const access: RoomAccess = {
      present: () => Promise.resolve(null),
      verify: () => Promise.resolve(null)
    }
    const sharer = openCollabRoom({
      roomId: 'room',
      editor: editor(openFile('5')),
      joinRoom: rooms.join,
      access,
      overlay: { base }
    })
    sharer.overlay?.serveBase(base.hash, file)
    const stranger = openCollabRoom({
      roomId: 'room',
      editor: editor(openFile('6')),
      joinRoom: rooms.join,
      overlay: {}
    })
    await rooms.settle()
    const refused = expect(stranger.overlay?.fetchBase(base.hash)).rejects.toThrow()
    await rooms.settle()
    await refused
    stranger.dispose()
    sharer.dispose()
  })
})
