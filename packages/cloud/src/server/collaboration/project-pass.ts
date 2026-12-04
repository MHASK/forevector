import {
  projectRoomPassRoom,
  type DocumentPermission,
  type ProjectRoomPass,
  type ProjectRoomPassRequest
} from '#cloud/contract'
import type { CloudActor } from '#cloud/server/auth'
import type { CloudDatabase } from '#cloud/server/db'
import { contentRoleCan, projectContentRole } from '#cloud/server/teams/access'
import { TeamNotFoundError } from '#cloud/server/teams/errors'
import { requireProject } from '#cloud/server/teams/scope'
import type { Kysely } from 'kysely'

import { roomPassKey, signRoomPass } from './pass'

/*
 * Forevector: passes to the peer-to-peer rooms of a project's files. The files live on members'
 * devices and meet in rooms the project's space names; this server sees none of their edits, so
 * it signs each member a pass of their role over the project's files, which the other members'
 * tabs check their writes against. Passes are short lived and renewed while the room is open, so
 * a role taken away, or a member removed, ends when the pass they last got runs out.
 */

/** How long a project room's pass holds; tabs renew it a minute before it runs out. */
export const PROJECT_ROOM_PASS_LIFETIME_SECONDS = 2 * 60

/** The most a role over a project's files lets someone do in its rooms. */
function permissionOf(role: Parameters<typeof contentRoleCan>[0]): DocumentPermission {
  if (contentRoleCan(role, { document: ['edit'] })) return 'edit'
  if (contentRoleCan(role, { document: ['comment'] })) return 'comment'
  return 'view'
}

/** A pass for `actor` to one of `projectId`'s rooms; a project they do not reach is not found. */
export async function issueProjectRoomPass(
  database: Kysely<CloudDatabase>,
  authSecret: string,
  actor: CloudActor,
  projectId: string,
  request: ProjectRoomPassRequest,
  now = Date.now()
): Promise<ProjectRoomPass> {
  const { access } = await requireProject(database, actor.userId, projectId, 'see')
  const role = projectContentRole(access, projectId)
  if (!role) throw new TeamNotFoundError()
  const permission = permissionOf(role)
  const expiresAt = Math.floor(now / 1000) + PROJECT_ROOM_PASS_LIFETIME_SECONDS
  return {
    pass: await signRoomPass({
      authSecret,
      roomId: projectRoomPassRoom(projectId, request.room),
      role: permission,
      subject: actor.userId,
      name: actor.name,
      peerKey: request.peerKey,
      expiresAt
    }),
    passKey: await roomPassKey(authSecret),
    role: permission,
    expiresAt: new Date(expiresAt * 1000).toISOString()
  }
}
