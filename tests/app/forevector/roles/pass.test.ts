import { afterEach, describe, expect, test } from 'bun:test'

import type { RoomKey } from '@open-pencil/cloud/contract'
import { roomPassKey, signRoomPass } from '@open-pencil/cloud/server'
import type { PeerRole } from '@open-pencil/collab'

import { createRoomAccess, ticketPassSource } from '@/app/forevector/roles/access'
import {
  createPeerKey,
  signPassProof,
  verifyPassProof,
  type PeerKey
} from '@/app/forevector/roles/pass'

const SECRET = 'a-test-auth-secret-of-enough-length-0123456789'
const afterTest: (() => void)[] = []
afterEach(() => {
  for (const stop of afterTest.splice(0)) stop()
})
const ROOM = 'cloud:doc-1:0'
const inMinutes = (minutes: number) => Math.floor(Date.now() / 1000) + minutes * 60

async function passFor(
  key: PeerKey,
  role: PeerRole,
  options: { room?: string; exp?: number } = {}
) {
  return signRoomPass({
    authSecret: SECRET,
    roomId: options.room ?? ROOM,
    role,
    subject: `user-${role}`,
    name: role,
    peerKey: key.publicKey,
    expiresAt: options.exp ?? inMinutes(5)
  })
}

async function check(proof: Uint8Array, from = 'alice', to = 'bob', issuerKey?: RoomKey) {
  return verifyPassProof(proof, {
    issuerKey: issuerKey ?? (await roomPassKey(SECRET)),
    room: ROOM,
    from,
    to
  })
}

describe('room pass proofs', () => {
  test('hold from the peer they name to the peer they are for, with the role signed in', async () => {
    const key = await createPeerKey()
    const proof = await signPassProof(key, {
      pass: await passFor(key, 'comment'),
      room: ROOM,
      from: 'alice',
      to: 'bob'
    })
    expect((await check(proof))?.role).toBe('comment')
  })

  test('shown to anyone else, or by anyone else, they do not hold', async () => {
    const key = await createPeerKey()
    const proof = await signPassProof(key, {
      pass: await passFor(key, 'edit'),
      room: ROOM,
      from: 'alice',
      to: 'bob'
    })
    // Bob passes Alice's proof on to Carol, or shows it as his own.
    expect(await check(proof, 'alice', 'carol')).toBeNull()
    expect(await check(proof, 'bob', 'carol')).toBeNull()
  })

  test('a pass signed for another key, another room, past its time, or by another server fails', async () => {
    const alice = await createPeerKey()
    const mallory = await createPeerKey()
    const stolen = await passFor(alice, 'edit')
    const proof = (pass: string, room = ROOM) =>
      signPassProof(mallory, { pass, room, from: 'alice', to: 'bob' })
    // Mallory saw Alice's pass but holds only her own key.
    expect(await check(await proof(stolen))).toBeNull()
    expect(
      await check(await proof(await passFor(mallory, 'edit', { room: 'cloud:doc-2:0' })))
    ).toBeNull()
    expect(
      await check(await proof(await passFor(mallory, 'edit', { exp: inMinutes(-5) })))
    ).toBeNull()
    const other = await roomPassKey('another-servers-secret-of-enough-length-987654')
    expect(
      await check(await proof(await passFor(mallory, 'edit')), 'alice', 'bob', other)
    ).toBeNull()
  })

  test('a proof may show its pass for less than it allows, never for more', async () => {
    const key = await createPeerKey()
    const proof = (pass: string, role: PeerRole) =>
      signPassProof(key, { pass, room: ROOM, from: 'alice', to: 'bob', role })
    expect((await check(await proof(await passFor(key, 'edit'), 'view')))?.role).toBe('view')
    expect((await check(await proof(await passFor(key, 'comment'), 'edit')))?.role).toBe('comment')
  })

  test('a proof whose bytes were changed does not hold', async () => {
    const key = await createPeerKey()
    const proof = await signPassProof(key, {
      pass: await passFor(key, 'view'),
      room: ROOM,
      from: 'alice',
      to: 'bob'
    })
    const changed = proof.slice()
    changed[changed.length - 2] = changed.at(-2) === 65 ? 66 : 65
    expect(await check(changed)).toBeNull()
    expect(await check(new TextEncoder().encode('not a proof'))).toBeNull()
  })
})

describe('room access', () => {
  test('two tabs learn their own roles and check each other through passes', async () => {
    const issuerKey = await roomPassKey(SECRET)
    const tab = (role: PeerRole) =>
      createRoomAccess({
        room: ROOM,
        source: async (peerKey) => ({
          pass: await signRoomPass({
            authSecret: SECRET,
            roomId: ROOM,
            role,
            subject: role,
            name: role,
            peerKey,
            expiresAt: inMinutes(5)
          }),
          passKey: issuerKey,
          role,
          expiresAt: Date.now() + 5 * 60_000
        })
      })
    const editor = tab('edit')
    const commenter = tab('comment')
    afterTest.push(() => {
      editor.dispose()
      commenter.dispose()
    })
    const proof = await commenter.present('editor-peer', 'commenter-peer')
    expect(proof).not.toBeNull()
    expect(
      (await editor.verify(proof ?? new Uint8Array(), 'commenter-peer', 'editor-peer'))?.role
    ).toBe('comment')
    expect(await editor.verify(proof ?? new Uint8Array(), 'commenter-peer', 'someone')).toBeNull()
    expect([editor.role.value, commenter.role.value]).toEqual(['edit', 'comment'])
    // Without knowing who it is on the transport, a tab shows and accepts nothing.
    expect(await commenter.present('editor-peer', undefined)).toBeNull()
  })

  test('a tab held to viewing views, and its peers hold it to that, whatever its pass allows', async () => {
    const issuerKey = await roomPassKey(SECRET)
    const source = async (peerKey: RoomKey) => ({
      pass: await signRoomPass({
        authSecret: SECRET,
        roomId: ROOM,
        role: 'edit',
        subject: 'eve',
        name: 'Eve',
        peerKey,
        expiresAt: inMinutes(5)
      }),
      passKey: issuerKey,
      role: 'edit' as const,
      expiresAt: Date.now() + 5 * 60_000
    })
    const viewer = createRoomAccess({ room: ROOM, source, limit: 'view' })
    const editor = createRoomAccess({ room: ROOM, source })
    const proof = await viewer.present('editor-peer', 'viewer-peer')
    expect(
      await editor.verify(proof ?? new Uint8Array(), 'viewer-peer', 'editor-peer')
    ).toMatchObject({ role: 'view' })
    expect(viewer.role.value).toBe('view')
    viewer.dispose()
    editor.dispose()
  })

  test('says when the pass behind a proof runs out, renews its own before then, and shows it again', async () => {
    const issuerKey = await roomPassKey(SECRET)
    let refuse = false
    let asked = 0
    const access = createRoomAccess({
      room: ROOM,
      source: async (peerKey) => {
        asked++
        if (refuse) throw new Error('No longer in the project')
        const expiresAt = Date.now() + 400
        return {
          pass: await signRoomPass({
            authSecret: SECRET,
            roomId: ROOM,
            role: 'edit',
            subject: 'ben',
            name: 'Ben',
            peerKey,
            expiresAt: Math.ceil(expiresAt / 1000)
          }),
          passKey: issuerKey,
          role: 'edit',
          expiresAt
        }
      }
    })
    const renewed: number[] = []
    access.onRenew(() => renewed.push(Date.now()))
    const proof = await access.present('peer-b', 'peer-a')
    const grant = await access.verify(proof ?? new Uint8Array(), 'peer-a', 'peer-b')
    expect(grant?.role).toBe('edit')
    expect(grant?.expiresAt).toBeGreaterThan(Date.now())
    // Halfway through a pass this short, the tab asks again and shows the new one.
    await Bun.sleep(300)
    expect(asked).toBe(2)
    expect(renewed).toHaveLength(1)
    // Once the server refuses, the last pass runs out and the tab stands as a viewer.
    refuse = true
    await Bun.sleep(700)
    expect(access.role.value).toBe('view')
    expect(await access.present('peer-b', 'peer-a')).toBeNull()
    access.dispose()
  })

  test("a team server's ticket gives the pass, the server's key, and the ticket's permission", async () => {
    const issuerKey = await roomPassKey(SECRET)
    const source = ticketPassSource(async (request) => ({
      token: 't',
      documentId: 'doc-1',
      roomId: ROOM,
      principal: { kind: 'user', userId: 'u', name: 'U', email: 'u@example.com' },
      permission: 'comment',
      roomEpoch: 0,
      serverEnforcedWrites: false,
      roomKey: 'k',
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
      relayHeartbeat: false,
      pass: request.peerKey ? 'the-pass' : undefined,
      passKey: issuerKey
    }))
    const key = await createPeerKey()
    expect(await source(key.publicKey)).toMatchObject({
      pass: 'the-pass',
      passKey: issuerKey,
      role: 'comment'
    })
  })
})
