import 'fake-indexeddb/auto'
import { afterEach, describe, expect, test } from 'bun:test'

import { SceneGraph } from '@open-pencil/scene-graph'
import { readComments, writeComments } from '@open-pencil/scene-graph/comments'
import { computeImageHash } from '@open-pencil/scene-graph/images'
import { createMemoryRooms } from '@open-pencil/test-support/collab/memory-transport'

import { executeWithDocumentUndo } from '@/app/automation/execution/editor'
import { openRoomSession, type RoomSession } from '@/app/collab/session'
import { useComments } from '@/app/comments/use'
import { setActiveEditorStore } from '@/app/editor/active-store'
import { createEditorStore, type EditorStore } from '@/app/editor/session'
import {
  commentImageAttempts,
  commentImageFile,
  commentImageRoom,
  keepCommentImages,
  type CommentImageDraft
} from '@/app/forevector/comments/images'

const ROOM = 'eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee'
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 7, 1, 2])
const OTHER = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 9, 3, 4])

function draft(data: Uint8Array, name = 'shot.png'): CommentImageDraft {
  return { id: name, data, width: 40, height: 30, name, previewURL: '' }
}

/** Comments as the canvas leaves one: a draft at a point, then its text and pictures. */
function commentWith(store: EditorStore, text: string, images: CommentImageDraft[]) {
  setActiveEditorStore(store)
  const comments = useComments()
  comments.startDraft({ pageId: store.state.currentPageId, x: 5, y: 5 })
  comments.addThread(text, images)
  const added = readComments(store.graph).at(-1)
  if (!added) throw new Error('No comment added')
  return added
}

const stores: EditorStore[] = []
afterEach(() => {
  for (const store of stores.splice(0)) store.dispose()
})

function openDocument() {
  const store = createEditorStore(new SceneGraph())
  stores.push(store)
  return store
}

const noSavedCopy = () => ({ whenSynced: Promise.resolve(), destroy: () => undefined })

/** A host shares its document and a guest joins; `run` sees both once they settle. */
async function withRoom(
  host: EditorStore,
  run: (guest: EditorStore, settle: () => Promise<void>) => Promise<void>
) {
  const rooms = createMemoryRooms()
  const guest = openDocument()
  const sessions: RoomSession[] = []
  const open = (store: EditorStore, origin: 'shared' | 'joined') => {
    const session = openRoomSession({
      roomId: ROOM,
      store,
      origin,
      joinRoom: rooms.join,
      openSavedCopy: noSavedCopy
    })
    sessions.push(session)
    return session
  }
  try {
    open(host, 'shared').shareDocument()
    open(guest, 'joined')
    await rooms.settle()
    await run(guest, rooms.settle)
  } finally {
    for (const session of sessions) session.dispose()
  }
}

describe('pictures in comments', () => {
  test('a comment keeps its pictures as references, their bytes among the images', () => {
    const store = openDocument()
    const added = commentWith(store, 'Like this', [draft(PNG), draft(PNG, 'again.png')])
    const hash = computeImageHash(PNG)
    expect(added.images).toEqual([
      { hash, width: 40, height: 30, name: 'shot.png' },
      { hash, width: 40, height: 30, name: 'again.png' }
    ])
    expect(store.graph.images.get(hash)).toEqual(PNG)
  })

  test('a reply of pictures alone is sent; one of nothing is not', () => {
    const store = openDocument()
    const added = commentWith(store, 'Like this', [])
    useComments().reply(added.id, '  ', [draft(OTHER)])
    useComments().reply(added.id, '  ', [])
    const [thread] = readComments(store.graph)
    expect(thread?.replies).toHaveLength(1)
    expect(thread?.replies[0]?.images?.[0]?.hash).toBe(computeImageHash(OTHER))
  })

  test('undoing an edit leaves comments and their pictures as they are', async () => {
    const store = openDocument()
    const page = store.state.currentPageId
    await executeWithDocumentUndo(store, page, 'Add card', () =>
      Promise.resolve(store.graph.createNode('RECTANGLE', page, { width: 10, height: 10 }))
    )
    commentWith(store, 'Like this', [draft(PNG)])
    store.undoAction()
    await Promise.resolve()
    expect(store.graph.getPages()[0]?.childIds).toHaveLength(0)
    expect(readComments(store.graph)[0]?.images?.[0]?.hash).toBe(computeImageHash(PNG))
    expect(store.graph.images.get(computeImageHash(PNG))).toEqual(PNG)
  })

  test('a peer who joins gets the pictures of the comments already there', async () => {
    const host = openDocument()
    commentWith(host, 'Like this', [draft(PNG)])
    await withRoom(host, async (guest) => {
      expect(readComments(guest.graph)[0]?.images?.[0]?.hash).toBe(computeImageHash(PNG))
      expect(guest.graph.images.get(computeImageHash(PNG))).toEqual(PNG)
    })
  })

  test('a picture left while in a room reaches the other peer', async () => {
    const host = openDocument()
    await withRoom(host, async (guest, settle) => {
      const hash = computeImageHash(OTHER)
      const images = keepCommentImages(host.graph, [draft(OTHER)])
      writeComments(host.graph, [
        {
          id: 'pictured',
          pageId: host.state.currentPageId,
          x: 0,
          y: 0,
          author: 'Ann',
          text: '',
          images,
          createdAt: '2026-12-04T10:00:00.000Z',
          updatedAt: '2026-12-04T10:00:00.000Z',
          resolved: false,
          replies: []
        }
      ])
      await settle()
      expect(readComments(guest.graph).map((entry) => entry.id)).toEqual(['pictured'])
      expect(guest.graph.images.get(hash)).toEqual(OTHER)
    })
  })

  test('a picture is shrunk in its own type first, then as a JPEG', () => {
    expect(commentImageAttempts('image/png').map(({ edge, type }) => `${type}@${edge}`)).toEqual([
      'image/png@1600',
      'image/png@1200',
      'image/png@900',
      'image/jpeg@1200',
      'image/jpeg@800'
    ])
    expect(commentImageAttempts('image/jpeg').at(-1)).toEqual({ edge: 640, type: 'image/jpeg' })
    expect(commentImageRoom(1)).toBe(3)
    expect(commentImageRoom(9)).toBe(0)
  })

  test('the chat attaches a picture as a file named for the agent', () => {
    const graph = new SceneGraph()
    const [kept] = keepCommentImages(graph, [draft(PNG, 'mock')])
    if (!kept) throw new Error('Nothing kept')
    expect(commentImageFile(graph, kept)?.name).toBe('mock.png')
    expect(commentImageFile(graph, { ...kept, name: undefined })?.name).toMatch(
      /^comment-image-[0-9a-f]{8}\.png$/
    )
    expect(commentImageFile(graph, { ...kept, hash: 'missing' })).toBeNull()
  })
})
