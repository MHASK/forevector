import { describe, expect, test } from 'bun:test'

import { base64url } from 'jose'

import { createRoomAccess } from '@/app/forevector/roles/access'
import {
  capabilityInLink,
  capabilityPassSource,
  carriesMore,
  createRoomKey,
  linkCapabilityText,
  parseRoomCapability,
  roomIdOfKey,
  withCapability,
  type RoomCapability
} from '@/app/forevector/roles/links'
import { teamRoomOf } from '@/app/forevector/roles/team'
import type { Branch } from '@/app/forevector/versions/types'
import type { Space, WorkSnapshot } from '@/app/forevector/work/types'

/** The access a tab has through `capability`, as a room a link opened gives it. */
function accessOf(capability: RoomCapability) {
  return createRoomAccess({ room: capability.roomId, source: capabilityPassSource(capability) })
}

/** A link's text with its pass's claims changed and its signature kept. */
function withClaims(text: string, change: (claims: Record<string, unknown>) => void): string {
  const [tag, header, payload, signature, d] = text.split('.')
  const claims = JSON.parse(new TextDecoder().decode(base64url.decode(payload ?? '')))
  change(claims)
  const changed = base64url.encode(new TextEncoder().encode(JSON.stringify(claims)))
  return [tag, header, changed, signature, d].join('.')
}

describe('link capabilities', () => {
  test('a room key names its room, and an edit link carries the key', async () => {
    const room = await createRoomKey()
    expect(room.roomId).toMatch(/^[a-z0-9]{32}$/u)
    expect(await roomIdOfKey(room.roomKey)).toBe(room.roomId)
    const parsed = await parseRoomCapability(room.roomId, room.text)
    expect(parsed).toMatchObject({ kind: 'key', role: 'edit', roomKey: room.roomKey })
    // The key of one room opens no other.
    const other = await createRoomKey()
    expect(await parseRoomCapability(other.roomId, room.text)).toBeNull()
  })

  test('comment and view links carry passes of their role that hold only for their room', async () => {
    const room = await createRoomKey()
    for (const role of ['comment', 'view'] as const) {
      const text = await linkCapabilityText(room, role)
      expect(text?.startsWith(role === 'comment' ? 'c.' : 'v.')).toBe(true)
      const parsed = await parseRoomCapability(room.roomId, text ?? '')
      expect(parsed).toMatchObject({ kind: 'pass', role, roomKey: room.roomKey })
      expect(await parseRoomCapability((await createRoomKey()).roomId, text ?? '')).toBeNull()
    }
    // A link of a lesser role gives no other link.
    const view = await parseRoomCapability(
      room.roomId,
      (await linkCapabilityText(room, 'view')) ?? ''
    )
    expect(view && (await linkCapabilityText(view, 'edit'))).toBeNull()
    expect(view && (await linkCapabilityText(view, 'view'))).toBe(view?.text ?? 'none')
  })

  test('a view link edited to give more gives nothing', async () => {
    const room = await createRoomKey()
    const view = (await linkCapabilityText(room, 'view')) ?? ''
    const [, header, payload, signature, d] = view.split('.')
    // Its role changed inside the pass: the room key never signed that.
    const promoted = withClaims(view, (claims) => {
      claims.role = 'edit'
    })
    expect(await parseRoomCapability(room.roomId, promoted)).toBeNull()
    // Called a comment link, or an edit link with the view key as the room's.
    expect(
      await parseRoomCapability(room.roomId, `c.${header}.${payload}.${signature}.${d}`)
    ).toBeNull()
    const holder = JSON.parse(new TextDecoder().decode(base64url.decode(payload ?? ''))).cnf.jwk
    expect(await parseRoomCapability(room.roomId, `e.${holder.x}.${holder.y}.${d}`)).toBeNull()
    // Made longer-lived by hand, or with another key's private half.
    const extended = withClaims(view, (claims) => {
      claims.exp = Number(claims.exp) + 365 * 24 * 3600
    })
    expect(await parseRoomCapability(room.roomId, extended)).toBeNull()
    const stranger = (await linkCapabilityText(room, 'view'))?.split('.')[4]
    expect(
      await parseRoomCapability(room.roomId, `v.${header}.${payload}.${signature}.${stranger}`)
    ).toBeNull()
  })

  test('a link that ran out opens nothing', async () => {
    const room = await createRoomKey()
    const view = await linkCapabilityText(room, 'view', { lifetimeMs: 1000 })
    expect(await parseRoomCapability(room.roomId, view ?? '')).not.toBeNull()
    expect(await parseRoomCapability(room.roomId, view ?? '', Date.now() + 120_000)).toBeNull()
  })

  test("the key's holder and a view link's holder check each other, each as their role", async () => {
    const room = await createRoomKey()
    const viewLink = await parseRoomCapability(
      room.roomId,
      (await linkCapabilityText(room, 'view')) ?? ''
    )
    if (!viewLink) throw new Error('The view link did not parse')
    const owner = accessOf(room)
    const viewer = accessOf(viewLink)
    const fromViewer = await viewer.present('owner', 'viewer')
    expect(await owner.verify(fromViewer ?? new Uint8Array(), 'viewer', 'owner')).toMatchObject({
      role: 'view'
    })
    const fromOwner = await owner.present('viewer', 'owner')
    expect(await viewer.verify(fromOwner ?? new Uint8Array(), 'owner', 'viewer')).toMatchObject({
      role: 'edit'
    })
    // A proof the viewer was shown is no use to it with anyone else.
    expect(await owner.verify(fromOwner ?? new Uint8Array(), 'viewer', 'owner')).toBeNull()
    expect([owner.role.value, viewer.role.value]).toEqual(['edit', 'view'])
    owner.dispose()
    viewer.dispose()
  })

  test('a link carries its capability in the fragment, and the room key outranks a pass', () => {
    const url = withCapability('https://app.example/rooms/abc', 'v.a.b.c.d')
    expect(url).toBe('https://app.example/rooms/abc#pass=v.a.b.c.d')
    expect(capabilityInLink(url)).toBe('v.a.b.c.d')
    expect(capabilityInLink('https://app.example/rooms/abc')).toBeNull()
    expect(carriesMore('e.x.y.d', 'v.a.b.c.d')).toBe(true)
    expect(carriesMore('v.a.b.c.d', 'c.a.b.c.d')).toBe(false)
  })
})

describe('project rooms', () => {
  test("a room a project's space names is that project's, and no other room is", () => {
    const space = (id: string, projectId: string | null): Space => ({
      id: id as Space['id'],
      kind: projectId ? 'project' : 'device',
      serverId: projectId ? 'server-1' : null,
      projectId,
      key: 'TOM'
    })
    const branch = (room: string, mainRoom: string | null, spaceId: string): Branch => ({
      id: `b-${room}`,
      space: spaceId,
      taskId: `t-${room}`,
      fileKey: `f-${room}`,
      docKey: null,
      docPlace: null,
      room,
      mainRoom,
      name: room,
      createdBy: 'me',
      createdAt: 0,
      updatedAt: 0,
      author: { kind: 'person' },
      base: null,
      state: 'open',
      edited: null,
      churn: null,
      rounds: [],
      reviews: [],
      threads: [],
      merged: null,
      closed: null
    })
    const snapshot: WorkSnapshot = {
      spaces: new Map([
        ['s1', space('s1', 'project-1')],
        ['s2', space('s2', null)]
      ]),
      files: new Map(),
      tasks: new Map(),
      branches: new Map([
        ['b1', branch('r'.repeat(32), 'm'.repeat(32), 's1')],
        ['b2', branch('d'.repeat(32), null, 's2')]
      ])
    }
    const project = { serverId: 'server-1', projectId: 'project-1' }
    expect(teamRoomOf('r'.repeat(32), snapshot)).toEqual(project)
    expect(teamRoomOf('m'.repeat(32), snapshot)).toEqual(project)
    expect(teamRoomOf('d'.repeat(32), snapshot)).toBeNull()
    expect(teamRoomOf('x'.repeat(32), snapshot)).toBeNull()
  })
})
