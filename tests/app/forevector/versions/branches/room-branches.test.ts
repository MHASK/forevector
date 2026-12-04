import { describe, expect, test } from 'bun:test'

import * as Y from 'yjs'

import {
  listRoomBranch,
  markBranchRoom,
  roomBranchSelf,
  roomBranchesIn,
  roomRecordOf,
  type RoomBranch
} from '@/app/forevector/versions/app/room-branches'
import type { Branch } from '@/app/forevector/versions/types'

import { fresh } from './harness'
import { task, work } from './seed'

const RECORD: RoomBranch = {
  id: 'b1',
  name: 'darker-hero',
  room: 'branchroom',
  mainRoom: 'mainroom',
  task: { handle: 'ME-1', title: 'Darker hero' },
  stage: 'in-progress',
  state: 'open',
  by: 'ana',
  byName: 'Ana',
  at: 1
}

/** Two members of a room, each with its copy of the room's document, kept in step. */
function twoPeers() {
  const ana = new Y.Doc()
  const ben = new Y.Doc()
  ana.on('update', (update: Uint8Array) => Y.applyUpdate(ben, update))
  ben.on('update', (update: Uint8Array) => Y.applyUpdate(ana, update))
  return { ana, ben }
}

describe('branches a room lists', () => {
  test('reach every member, newest first, and follow updates', () => {
    const { ana, ben } = twoPeers()
    const seen = roomBranchesIn(ben)
    listRoomBranch(ana, RECORD)
    listRoomBranch(ana, { ...RECORD, id: 'b2', name: 'footer', at: 2 })
    expect(seen.value.map((branch) => branch.name)).toEqual(['footer', 'darker-hero'])
    listRoomBranch(ana, { ...RECORD, state: 'merged' })
    expect(seen.value.find((branch) => branch.id === 'b1')?.state).toBe('merged')
  })

  test('skip a record that is not one', () => {
    const { ana, ben } = twoPeers()
    ana.getMap('fv:branches').set('junk', { name: 1 })
    expect(roomBranchesIn(ben).value).toEqual([])
  })

  test('a branch’s room says which branch it is', () => {
    const { ana, ben } = twoPeers()
    const self = roomBranchSelf(ben)
    expect(self.value).toBeNull()
    markBranchRoom(ana, RECORD)
    expect(self.value).toEqual(RECORD)
  })
})

describe('a branch as its main room lists it', () => {
  test('carries its rooms, task and stage; none for a main outside a room', async () => {
    const w = work()
    const made = await task(w, 'Darker hero')
    const branch = await w.store.createBranch({
      taskId: made.id,
      fileKey: 'recovery:tab',
      name: 'darker-hero'
    })
    await w.store.updateBranch(branch.id, { room: 'branchroom', mainRoom: 'mainroom' })
    const kept: Branch = fresh(w, branch.id)
    const owner = w.store.snapshot.value.tasks.get(made.id) ?? null
    expect(roomRecordOf(kept, owner, 'Ana')).toMatchObject({
      id: branch.id,
      room: 'branchroom',
      mainRoom: 'mainroom',
      task: { handle: made.handle, title: 'Darker hero' },
      state: 'open',
      byName: 'Ana'
    })
    expect(roomRecordOf({ ...kept, mainRoom: null }, owner, 'Ana')).toBeNull()
  })
})
