import { projectRoomPassRoom } from '@open-pencil/cloud/contract'
import type { PeerRole } from '@open-pencil/collab'

import { branchesOf } from '@/app/forevector/versions/model'
import type { WorkSnapshot } from '@/app/forevector/work/types'
import { useWorkStore } from '@/app/forevector/work/use'

import { createRoomAccess, type RoomPassSource, type RoomRoleAccess } from './access'

/*
 * Forevector: the rooms of a project's files. A file of a project on a team server meets in a
 * peer-to-peer room its project's space names, for a branch or for main; with the server only
 * coordinating, nobody but the members' devices holds the file. Each member's tab asks the server
 * for a pass of their role over the project's files, and the members hold each other to it, so a
 * viewer of the project cannot edit its files from a changed client, and someone the project no
 * longer has stops getting a pass, and with it the file.
 */

/** The project whose space names a room, and the team server it is on. */
export type TeamRoom = { serverId: string; projectId: string }

/** Rooms this device opened with a project's passes, which its spaces may not name yet. */
const openedTeamRooms = new Map<string, TeamRoom>()

/** Whether a room is a project file's, as its spaces name it or as this device opened it. */
export function isTeamRoom(roomId: string): boolean {
  return openedTeamRooms.has(roomId) || teamRoomOf(roomId) !== null
}

/** The project a room belongs to, as the spaces on this device name it; null for any other room. */
export function teamRoomOf(roomId: string, snapshot: WorkSnapshot = useWorkStore().snapshot.value) {
  for (const branch of branchesOf(snapshot).values()) {
    if (branch.room !== roomId && branch.mainRoom !== roomId) continue
    const space = snapshot.spaces.get(branch.space)
    if (space?.kind === 'project' && space.serverId && space.projectId) {
      return { serverId: space.serverId, projectId: space.projectId } satisfies TeamRoom
    }
  }
  return null
}

/** Passes from the project's team server; Cloud loads only once a pass is asked for. */
function teamPassSource(team: TeamRoom, roomId: string): RoomPassSource {
  return async (peerKey) => {
    const { projectRoomPassSource } = await import('@/app/cloud/integration')
    return projectRoomPassSource(team.serverId, team.projectId, roomId)(peerKey)
  }
}

/**
 * The access of a project file's room, shown for no more than `limit`; none for any other room.
 * Passes come from the project's team server as the app is signed in there, or from `source`.
 */
export function teamRoomAccess(
  roomId: string,
  limit?: PeerRole,
  team: TeamRoom | null = teamRoomOf(roomId),
  source?: RoomPassSource
): RoomRoleAccess | undefined {
  if (!team) return undefined
  openedTeamRooms.set(roomId, team)
  return createRoomAccess({
    room: projectRoomPassRoom(team.projectId, roomId),
    source: source ?? teamPassSource(team, roomId),
    limit
  })
}
