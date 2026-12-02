import { describe, expect, test } from 'bun:test'

import { noop } from 'es-toolkit'

import type { CollabActionReceiver, CollabRoomTransport } from '@open-pencil/collab'

import { deferredCollabRoom } from '@/app/collab/transport/deferred'

/** A room that records what is sent through it and lets the test play the other peers. */
function fakeRoom() {
  const sent: Array<{ namespace: string; data: number[]; peerId?: string }> = []
  const receivers = new Map<string, CollabActionReceiver>()
  let joinHandler: ((peerId: string) => void) | null = null
  let left = false
  const room: CollabRoomTransport = {
    makeAction: (namespace) => [
      (data, peerId) => sent.push({ namespace, data: [...data], peerId }),
      (handler) => {
        receivers.set(namespace, handler)
      }
    ],
    onPeerJoin: (handler) => {
      joinHandler = handler
    },
    onPeerLeave: noop,
    signalingConnected: () => true,
    discoveryMs: 1,
    media: null,
    leave: async () => {
      left = true
    }
  }
  return {
    room,
    sent,
    deliver: (namespace: string, data: number[], peerId: string) =>
      receivers.get(namespace)?.(new Uint8Array(data), peerId),
    peerJoins: (peerId: string) => joinHandler?.(peerId),
    hasLeft: () => left
  }
}

function deferred() {
  const { promise, resolve } = Promise.withResolvers<CollabRoomTransport | null>()
  return { pending: promise, resolve }
}

/** Lets the room take up a transport that has just arrived. */
async function settle() {
  await new Promise<void>((resolve) => {
    queueMicrotask(resolve)
  })
  await Promise.resolve()
}

describe('a room joined once its servers are known', () => {
  test('passes on actions and handlers given before the transport arrives', async () => {
    const { pending, resolve } = deferred()
    const room = deferredCollabRoom(pending, 12_000)
    const [send, receive] = room.makeAction('sync')
    const received: Array<{ data: number[]; peerId: string }> = []
    receive((data, peerId) => received.push({ data: [...data], peerId }))
    const joined: string[] = []
    room.onPeerJoin((peerId) => joined.push(peerId))

    send(new Uint8Array([1]))
    expect(room.signalingConnected()).toBe(false)

    const fake = fakeRoom()
    resolve(fake.room)
    await settle()

    send(new Uint8Array([2]), 'peer-b')
    fake.deliver('sync', [3], 'peer-b')
    fake.peerJoins('peer-c')

    expect(room.signalingConnected()).toBe(true)
    // Nobody could be in the room before it was joined, so what was sent then went nowhere.
    expect(fake.sent).toEqual([{ namespace: 'sync', data: [2], peerId: 'peer-b' }])
    expect(received).toEqual([{ data: [3], peerId: 'peer-b' }])
    expect(joined).toEqual(['peer-c'])
  })

  test('binds actions made after the transport arrives', async () => {
    const fake = fakeRoom()
    const room = deferredCollabRoom(Promise.resolve(fake.room), 12_000)
    await settle()
    const [send] = room.makeAction('awareness')
    send(new Uint8Array([7]))
    expect(fake.sent).toEqual([{ namespace: 'awareness', data: [7], peerId: undefined }])
  })

  test('leaves the transport that arrives after the room was left', async () => {
    const { pending, resolve } = deferred()
    const room = deferredCollabRoom(pending, 12_000)
    const leaving = room.leave()
    const fake = fakeRoom()
    resolve(fake.room)
    await leaving
    expect(fake.hasLeft()).toBe(true)
    expect(room.signalingConnected()).toBe(false)
  })

  test('never reaches signaling when there is nowhere to meet', async () => {
    const room = deferredCollabRoom(Promise.resolve(null), 12_000)
    await settle()
    expect(room.signalingConnected()).toBe(false)
    await room.leave()
  })

  test('refuses the same action twice, as every transport does', () => {
    const room = deferredCollabRoom(Promise.resolve(null), 12_000)
    room.makeAction('sync')
    expect(() => room.makeAction('sync')).toThrow()
  })
})
