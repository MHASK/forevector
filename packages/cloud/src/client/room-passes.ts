import type { ProjectRoomPass, ProjectRoomPassRequest } from '#cloud/contract'

import type { CloudContractClient } from './contract'

/**
 * Forevector: passes to the peer-to-peer rooms of a project's files, which the person's tab shows
 * the other members there, signed with their role over the project's files.
 */
export function createRoomPassRequests(contract: CloudContractClient['roomPasses']) {
  return {
    getProjectRoomPass(projectId: string, input: ProjectRoomPassRequest): Promise<ProjectRoomPass> {
      return contract.projectRoomPass({ params: { projectId }, body: input })
    }
  }
}
