import type {
  ClaimWorkTaskInput,
  PushedWorkSpace,
  PushWorkSpaceInput,
  WorkSpace,
  WorkTaskClaim
} from '#cloud/contract'

import type { CloudContractClient } from './contract'

/**
 * Forevector: the server's copy of a project's work space: pulling what a device's copy lacks,
 * pushing what the server lacks, and claiming a run its runner left. Updates and state vectors
 * travel as Base64.
 */
export function createWorkRequests(contract: CloudContractClient['work']) {
  return {
    pullWorkSpace(projectId: string, stateVector?: string): Promise<WorkSpace> {
      return contract.space({ params: { projectId }, query: stateVector ? { stateVector } : {} })
    },
    pushWorkSpace(projectId: string, input: PushWorkSpaceInput): Promise<PushedWorkSpace> {
      return contract.pushSpace({ params: { projectId }, body: input })
    },
    claimWorkTask(
      projectId: string,
      taskId: string,
      input: ClaimWorkTaskInput
    ): Promise<WorkTaskClaim> {
      return contract.claimTask({ params: { projectId, taskId }, body: input })
    }
  }
}
