import { afterEach, beforeEach, describe, expect, spyOn, test } from 'bun:test'

import {
  roleAdmitsUpdate,
  updateRoots,
  type PeerGrant,
  type PeerRole,
  type RoomAccess
} from '#collab/room/access'
import { connectCollabRoom } from '#collab/room/connection'
import { Awareness } from 'y-protocols/awareness'
import * as Y from 'yjs'

import { createMemoryRooms } from '@onnich/test-support/collab/memory-transport'

const ROOM = 'eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee'

/** A plain pass's holder: its role, when its pass runs out unless renewed, and whose it is. */
type PlainPass = { role: PeerRole | null; expiresAt?: number; subject?: string }

/**
 * Passes as plain text, `role:from:to:expiresAt`, which a peer takes only when it names the peer
 * that sent it and the peer it reached: the room's checks, without the signatures the app adds.
 * `renew` gives the holder a new end and shows it again, as the app's renewal does.
 */
function plainAccess(pass: PlainPass): RoomAccess & { renew(expiresAt: number): void } {
  const renewals = new Set<() => void>()
  return {
    present: (peerId, self) =>
      Promise.resolve(
        pass.role
          ? new TextEncoder().encode(
              `${pass.role}:${self}:${peerId}:${pass.expiresAt ?? ''}:${pass.subject ?? ''}`
            )
          : null
      ),
    verify(proof, peerId, self) {
      const [shown, from, to, end, subject] = new TextDecoder().decode(proof).split(':')
      if (from !== peerId || to !== self) return Promise.resolve(null)
      const role = shown === 'edit' || shown === 'comment' ? shown : 'view'
      const grant: PeerGrant = end ? { role, expiresAt: Number(end) } : { role }
      return Promise.resolve(subject ? { ...grant, subject } : grant)
    },
    onRenew(handler) {
      renewals.add(handler)
      return () => renewals.delete(handler)
    },
    renew(expiresAt) {
      pass.expiresAt = expiresAt
      for (const handler of renewals) handler()
    }
  }
}

function connect(
  rooms: ReturnType<typeof createMemoryRooms>,
  role: PeerRole | null,
  expiresAt?: number,
  subject?: string
) {
  const ydoc = new Y.Doc()
  const awareness = new Awareness(ydoc)
  const access = plainAccess({ role, expiresAt, subject })
  const connection = connectCollabRoom({
    roomId: ROOM,
    ydoc,
    awareness,
    updatePeersList: () => undefined,
    joinRoom: rooms.join,
    access
  })
  return { ydoc, awareness, connection, access }
}

const wait = (ms: number) =>
  new Promise((resolve) => {
    setTimeout(resolve, ms)
  })

const nodes = (doc: Y.Doc) => doc.getMap<Y.Map<unknown>>('nodes')
const threads = (doc: Y.Doc) => doc.getMap<Y.Map<unknown>>('commentThreads')

function addLayer(doc: Y.Doc, id: string, name: string) {
  const node = new Y.Map<unknown>()
  node.set('name', name)
  nodes(doc).set(id, node)
}

function addThread(doc: Y.Doc, id: string, body: string) {
  const thread = new Y.Map<unknown>()
  thread.set('body', body)
  threads(doc).set(id, thread)
}

/** The update that `change` makes to `doc`. */
function updateOf(doc: Y.Doc, change: () => void): Uint8Array {
  let update: Uint8Array = new Uint8Array()
  const take = (next: Uint8Array) => {
    update = next
  }
  doc.on('updateV2', take)
  change()
  doc.off('updateV2', take)
  return update
}

let warn: ReturnType<typeof spyOn>
beforeEach(() => {
  warn = spyOn(console, 'warn').mockImplementation(() => undefined)
})
afterEach(() => {
  warn.mockRestore()
})

describe('room access', () => {
  test('names the root types an update writes to, deletions included', () => {
    const doc = new Y.Doc()
    const peer = new Y.Doc()
    /** What `change` on the peer writes, judged against `doc` before it has it. */
    const roots = (change: () => void) => {
      const update = updateOf(peer, change)
      const found = updateRoots(doc, update)
      Y.applyUpdateV2(doc, update)
      return found
    }
    expect(roots(() => addLayer(peer, '0:1', 'Frame'))).toEqual(new Set(['nodes']))
    expect(roots(() => addThread(peer, 't1', 'Hi'))).toEqual(new Set(['commentThreads']))
    // A property set inside a layer names the layer's root through its parent.
    expect(roots(() => nodes(peer).get('0:1')?.set('name', 'Renamed'))).toEqual(new Set(['nodes']))
    expect(roots(() => nodes(peer).delete('0:1'))).toEqual(new Set(['nodes']))
    // Deleting again what is already deleted writes nothing.
    expect(updateRoots(doc, Y.encodeStateAsUpdateV2(peer, Y.encodeStateVector(doc)))).toEqual(
      new Set()
    )
  })

  test("a commenter's update passes only when it changes comments alone", () => {
    const doc = new Y.Doc()
    const peer = new Y.Doc()
    addLayer(doc, '0:1', 'Frame')
    Y.applyUpdateV2(peer, Y.encodeStateAsUpdateV2(doc))

    const comment = updateOf(peer, () => addThread(peer, 't1', 'Looks good'))
    const rename = updateOf(peer, () => nodes(peer).get('0:1')?.set('name', 'Hijacked'))
    const remove = updateOf(peer, () => nodes(peer).delete('0:1'))
    expect(roleAdmitsUpdate('comment', doc, comment)).toBe(true)
    expect(roleAdmitsUpdate('comment', doc, rename)).toBe(false)
    expect(roleAdmitsUpdate('comment', doc, remove)).toBe(false)
    expect(roleAdmitsUpdate('view', doc, comment)).toBe(false)
    expect(roleAdmitsUpdate('edit', doc, rename)).toBe(true)
    // Garbage cannot be judged, so it never passes as a comment.
    expect(roleAdmitsUpdate('comment', doc, new Uint8Array([1, 2, 3]))).toBe(false)
  })

  test("takes a commenter's comments and drops its edits, however its client sends them", async () => {
    const rooms = createMemoryRooms()
    const editor = connect(rooms, 'edit')
    addLayer(editor.ydoc, '0:1', 'Frame')
    const commenter = connect(rooms, 'comment')
    await rooms.settle()
    expect(nodes(commenter.ydoc).get('0:1')?.get('name')).toBe('Frame')

    addThread(commenter.ydoc, 't1', 'Make it bigger')
    await rooms.settle()
    expect(threads(editor.ydoc).get('t1')?.get('body')).toBe('Make it bigger')

    // A changed client writes the layers anyway: the editor never takes it.
    nodes(commenter.ydoc).get('0:1')?.set('name', 'Hijacked')
    addLayer(commenter.ydoc, '0:2', 'Injected')
    nodes(commenter.ydoc).delete('0:1')
    await rooms.settle()
    expect(nodes(editor.ydoc).get('0:1')?.get('name')).toBe('Frame')
    expect(nodes(editor.ydoc).has('0:2')).toBe(false)

    // The editor's own edits still reach the commenter.
    nodes(editor.ydoc).get('0:1')?.set('name', 'Frame 2')
    await rooms.settle()
    expect(nodes(commenter.ydoc).has('0:1')).toBe(false)
    expect(warn).toHaveBeenCalled()
  })

  test('knows whose pass a peer showed while it stays, and nobody’s for a pass that names none', async () => {
    const rooms = createMemoryRooms()
    const editor = connect(rooms, 'edit')
    const member = connect(rooms, 'edit', undefined, 'user-ben')
    await rooms.settle()
    expect(editor.connection.subjectOf('peer-2')).toBe('user-ben')
    expect(member.connection.subjectOf('peer-1')).toBeUndefined()
    await member.connection.room.leave()
    await rooms.settle()
    expect(editor.connection.subjectOf('peer-2')).toBeUndefined()
  })

  test('drops every document write from a viewer, comments included', async () => {
    const rooms = createMemoryRooms()
    const editor = connect(rooms, 'edit')
    addLayer(editor.ydoc, '0:1', 'Frame')
    const viewer = connect(rooms, 'view')
    await rooms.settle()
    expect(nodes(viewer.ydoc).get('0:1')?.get('name')).toBe('Frame')

    addThread(viewer.ydoc, 't1', 'Sneaky')
    nodes(viewer.ydoc).get('0:1')?.set('name', 'Hijacked')
    await rooms.settle()
    expect(threads(editor.ydoc).has('t1')).toBe(false)
    expect(nodes(editor.ydoc).get('0:1')?.get('name')).toBe('Frame')
    expect(editor.connection.roleOf('peer-2')).toBe('view')
  })

  test('gives a peer without a pass nothing, takes nothing from it, and nothing from a pass made for someone else', async () => {
    const rooms = createMemoryRooms()
    const editor = connect(rooms, 'edit')
    addLayer(editor.ydoc, '0:1', 'Frame')
    editor.awareness.setLocalStateField('user', { name: 'Ada' })
    const stranger = connect(rooms, null)
    stranger.awareness.setLocalStateField('user', { name: 'Mallory' })
    await rooms.settle()
    addLayer(stranger.ydoc, '0:9', 'Stranger')
    await rooms.settle()
    expect(nodes(editor.ydoc).has('0:9')).toBe(false)
    expect(editor.connection.roleOf('peer-2')).toBeUndefined()
    // Neither the document nor anyone's presence reaches it, and its presence shows nowhere.
    expect(nodes(stranger.ydoc).has('0:1')).toBe(false)
    expect(stranger.awareness.getStates().size).toBe(1)
    expect(editor.awareness.getStates().size).toBe(1)
    nodes(editor.ydoc).get('0:1')?.set('name', 'Later')
    await rooms.settle()
    expect(nodes(stranger.ydoc).has('0:1')).toBe(false)

    // A pass replayed from another peer names that peer, not the one sending it.
    const [sendPass] = rooms.join(ROOM).makeAction('room-pass')
    await rooms.settle()
    sendPass(new TextEncoder().encode('edit:peer-2:peer-1:'), 'peer-1')
    await rooms.settle()
    expect(editor.connection.roleOf('peer-3')).toBeUndefined()
  })

  test('drops a peer once its pass runs out, and takes it back with a renewed one', async () => {
    const rooms = createMemoryRooms()
    const editor = connect(rooms, 'edit')
    addLayer(editor.ydoc, '0:1', 'Frame')
    const member = connect(rooms, 'edit', Date.now() + 150)
    member.awareness.setLocalStateField('user', { name: 'Ben' })
    await rooms.settle()
    expect(editor.connection.roleOf('peer-2')).toBe('edit')
    expect(editor.awareness.getStates().size).toBe(2)

    await wait(200)
    expect(editor.connection.roleOf('peer-2')).toBeUndefined()
    // Its writes are dropped, its presence is gone, and the document's changes stop reaching it.
    addLayer(member.ydoc, '0:2', 'After it ran out')
    nodes(editor.ydoc).get('0:1')?.set('name', 'Unseen')
    await rooms.settle()
    expect(nodes(editor.ydoc).has('0:2')).toBe(false)
    expect(nodes(member.ydoc).get('0:1')?.get('name')).toBe('Frame')
    expect(editor.awareness.getStates().size).toBe(1)

    // A renewed pass brings it back with all it missed, and what it wrote meanwhile.
    member.access.renew(Date.now() + 60_000)
    await rooms.settle()
    expect(editor.connection.roleOf('peer-2')).toBe('edit')
    expect(nodes(member.ydoc).get('0:1')?.get('name')).toBe('Unseen')
    expect(nodes(editor.ydoc).get('0:2')?.get('name')).toBe('After it ran out')
    editor.connection.close()
    member.connection.close()
  })

  test('a pass renewed before it runs out keeps the peer in without a gap', async () => {
    const rooms = createMemoryRooms()
    const editor = connect(rooms, 'edit')
    const member = connect(rooms, 'edit', Date.now() + 150)
    await rooms.settle()
    member.access.renew(Date.now() + 60_000)
    await wait(200)
    expect(editor.connection.roleOf('peer-2')).toBe('edit')
    addLayer(member.ydoc, '0:3', 'Still in')
    await rooms.settle()
    expect(nodes(editor.ydoc).get('0:3')?.get('name')).toBe('Still in')
    editor.connection.close()
  })

  test('asks a peer for its state again once its pass checks out, so nothing it held is lost', async () => {
    const rooms = createMemoryRooms()
    const first = connect(rooms, 'edit')
    addLayer(first.ydoc, '0:1', 'Frame')
    addThread(first.ydoc, 't1', 'Before anyone came')
    const second = connect(rooms, 'edit')
    await rooms.settle()
    expect(nodes(second.ydoc).get('0:1')?.get('name')).toBe('Frame')
    expect(threads(second.ydoc).get('t1')?.get('body')).toBe('Before anyone came')
    expect(first.connection.roleOf('peer-2')).toBe('edit')
  })

  test("a commenter's reply waits for an editor's, then brings the comments it held", async () => {
    const rooms = createMemoryRooms()
    const editor = connect(rooms, 'edit')
    addLayer(editor.ydoc, '0:1', 'Frame')
    const commenter = connect(rooms, 'comment')
    await rooms.settle()
    addThread(commenter.ydoc, 't1', 'Held by the commenter')
    await rooms.settle()

    // A newcomer meets both; the commenter's reply holds layers it lacks until the editor's lands.
    const newcomer = connect(rooms, 'edit')
    await rooms.settle()
    expect(nodes(newcomer.ydoc).get('0:1')?.get('name')).toBe('Frame')
    expect(threads(newcomer.ydoc).get('t1')?.get('body')).toBe('Held by the commenter')
  })
})
