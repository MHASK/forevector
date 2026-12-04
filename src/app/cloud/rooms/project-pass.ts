import type { CloudAPIClient } from '@open-pencil/cloud/client'

import type { RoomPassSource } from '@/app/forevector/roles/access'

import { findCloudServer } from '../servers/store'
import { cloudAPIClient, cloudConnection } from '../sessions/connection'

/*
 * Forevector: passes to one of a project's peer-to-peer rooms, from the project's team server,
 * signed with the person's role over the project's files as the server knows it now. A server out
 * of reach, or one that no longer lets the person into the project, gives none.
 */

/** Passes through `client`, the project's server as this person is signed in there. */
export function projectRoomPassFrom(
  client: () => Pick<CloudAPIClient, 'getProjectRoomPass'>,
  projectId: string,
  roomId: string
): RoomPassSource {
  return async (peerKey) => {
    const issued = await client().getProjectRoomPass(projectId, { room: roomId, peerKey })
    return {
      pass: issued.pass,
      passKey: issued.passKey,
      role: issued.role,
      expiresAt: Date.parse(issued.expiresAt)
    }
  }
}

/** Passes from the team server `serverId`, as the app is signed in there. */
export function projectRoomPassSource(
  serverId: string,
  projectId: string,
  roomId: string
): RoomPassSource {
  return projectRoomPassFrom(
    () => {
      const server = findCloudServer(serverId)
      const { discovery } = cloudConnection(serverId)
      if (!server || !discovery) throw new Error('The team server is out of reach')
      return cloudAPIClient(server, discovery)
    },
    projectId,
    roomId
  )
}
