import { describe, expect, test } from 'bun:test'

import { connectCollabRoom } from '#collab/room/connection'
import type { RemoteApplyPace } from '#collab/room/pace'
import { Awareness } from 'y-protocols/awareness'
import * as Y from 'yjs'

import { createMemoryRooms } from '@onnich/test-support/collab/memory-transport'

const ROOM = 'eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee'

/** A pace whose frames run when the test says, each taking one peer's updates and yielding. */
function manualFrames(): RemoteApplyPace & { frame: () => void; waiting: () => number } {
  const drains: Array<() => void> = []
  return {
    schedule: (drain) => drains.push(drain),
    shouldYield: () => true,
    frame: () => drains.shift()?.(),
    waiting: () => drains.length
  }
}

function connect(rooms: ReturnType<typeof createMemoryRooms>, pace?: RemoteApplyPace) {
  const ydoc = new Y.Doc()
  const connection = connectCollabRoom({
    roomId: ROOM,
    ydoc,
    awareness: new Awareness(ydoc),
    updatePeersList: () => undefined,
    joinRoom: rooms.join,
    pace
  })
  return { ydoc, connection }
}

describe("peers' live updates, paced", () => {
  test('wait for a frame, and a burst from one peer applies there as one change', async () => {
    const rooms = createMemoryRooms()
    const frames = manualFrames()
    const local = connect(rooms, frames)
    const peer = connect(rooms)
    await rooms.settle()
    const transactions: number[] = []
    local.ydoc.getMap('nodes').observe(() => transactions.push(1))
    const nodes = peer.ydoc.getMap<number>('nodes')
    for (let x = 0; x < 30; x++) nodes.set('frame', x)
    await rooms.settle()
    expect(local.ydoc.getMap('nodes').get('frame')).toBeUndefined()
    expect(frames.waiting()).toBe(1)
    frames.frame()
    expect(local.ydoc.getMap('nodes').get('frame')).toBe(29)
    expect(transactions).toHaveLength(1)
    expect(frames.waiting()).toBe(0)
  })

  test("past a frame's share, the next peer's updates wait for the next frame", async () => {
    const rooms = createMemoryRooms()
    const frames = manualFrames()
    const local = connect(rooms, frames)
    const first = connect(rooms)
    const second = connect(rooms)
    await rooms.settle()
    first.ydoc.getMap('nodes').set('a', 1)
    second.ydoc.getMap('nodes').set('b', 2)
    await rooms.settle()
    frames.frame()
    expect([...local.ydoc.getMap('nodes').keys()]).toEqual(['a'])
    frames.frame()
    expect([...local.ydoc.getMap('nodes').keys()].sort()).toEqual(['a', 'b'])
  })

  test('still waiting when the room is left, they are dropped', async () => {
    const rooms = createMemoryRooms()
    const frames = manualFrames()
    const local = connect(rooms, frames)
    const peer = connect(rooms)
    await rooms.settle()
    peer.ydoc.getMap('nodes').set('a', 1)
    await rooms.settle()
    local.connection.close()
    frames.frame()
    expect(local.ydoc.getMap('nodes').size).toBe(0)
  })

  test("a joining peer's copy of the room arrives at once, unpaced", async () => {
    const rooms = createMemoryRooms()
    const host = connect(rooms)
    host.ydoc.getMap('nodes').set('a', 1)
    const frames = manualFrames()
    const joiner = connect(rooms, frames)
    await rooms.settle()
    expect(joiner.ydoc.getMap('nodes').get('a')).toBe(1)
  })
})
