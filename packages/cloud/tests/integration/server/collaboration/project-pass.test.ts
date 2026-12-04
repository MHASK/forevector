import { describe, expect, test } from 'bun:test'

import { outcome } from '#cloud-tests/helpers/contract'
import { NOT_FOUND, within } from '#cloud-tests/helpers/teams'
import { projectRoomPassRoom, roomPassClaimsSchema, type RoomKey } from '#cloud/contract'
import { importJWK, jwtVerify } from 'jose'
import * as v from 'valibot'

const ROOM = 'p'.repeat(32)

async function peerKey(): Promise<RoomKey> {
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, [
    'sign',
    'verify'
  ])
  const jwk = await crypto.subtle.exportKey('jwk', pair.publicKey)
  return { kty: 'EC', crv: 'P-256', x: jwk.x ?? '', y: jwk.y ?? '' }
}

async function claimsOf(pass: string, passKey: RoomKey) {
  const { payload } = await jwtVerify(pass, await importJWK({ ...passKey, alg: 'ES256' }), {
    typ: 'room-pass+jwt'
  })
  return v.parse(roomPassClaimsSchema, payload)
}

describe('project room passes', () => {
  test("sign the person's role over the project's files, for that project's room and key", () =>
    within(async ({ workspaceId, alice, bob, outsider, as }) => {
      const { team } = await as(alice).teams.createTeam({
        params: { workspaceId },
        body: { name: 'Brand', visibility: 'open' }
      })
      const { project } = await as(alice).teams.createProject({
        params: { teamId: team.id },
        body: { name: 'Logos' }
      })
      const key = await peerKey()
      const ask = (who: typeof alice) =>
        as(who).roomPasses.projectRoomPass({
          params: { projectId: project.id },
          body: { room: ROOM, peerKey: key }
        })

      const admin = await ask(alice)
      expect(admin.role).toBe('edit')
      const claims = await claimsOf(admin.pass, admin.passKey)
      expect(claims).toMatchObject({
        room: projectRoomPassRoom(project.id, ROOM),
        role: 'edit',
        sub: alice.userId,
        name: alice.name,
        cnf: { jwk: key }
      })
      // Short lived: renewed while the room is open, so a role taken away ends with it.
      const lifetime = claims.exp - Date.now() / 1000
      expect(lifetime).toBeGreaterThan(100)
      expect(lifetime).toBeLessThanOrEqual(120)
      expect(Date.parse(admin.expiresAt)).toBe(claims.exp * 1000)

      // A workspace member of an open team views its files, which includes commenting on them.
      expect((await ask(bob)).role).toBe('comment')
      await as(alice).teams.putTeamMember({
        params: { teamId: team.id, userId: bob.userId },
        body: { role: 'editor' }
      })
      expect((await ask(bob)).role).toBe('edit')

      // Taking the role away refuses the next pass, so the last one runs out.
      await as(alice).teams.removeTeamMember({ params: { teamId: team.id, userId: bob.userId } })
      await as(alice).teams.updateTeam({
        params: { teamId: team.id },
        body: { visibility: 'closed' }
      })
      expect(await outcome(ask(bob))).toEqual(NOT_FOUND)
      expect(await outcome(ask(outsider))).toEqual(NOT_FOUND)
    }))

  test('refuse a room that is no room ID and a project nobody reaches', () =>
    within(async ({ alice, as }) => {
      const key = await peerKey()
      expect(
        await outcome(
          as(alice).roomPasses.projectRoomPass({
            params: { projectId: crypto.randomUUID() },
            body: { room: ROOM, peerKey: key }
          })
        )
      ).toEqual(NOT_FOUND)
      expect(
        await outcome(
          as(alice).roomPasses.projectRoomPass({
            params: { projectId: crypto.randomUUID() },
            body: { room: 'not a room', peerKey: key }
          })
        )
      ).toMatchObject({ status: 400 })
    }))
})
