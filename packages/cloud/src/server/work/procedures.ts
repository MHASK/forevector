import { workContract, type CloudAPIErrorCode } from '#cloud/contract'
import { TeamForbiddenError, TeamNotFoundError } from '#cloud/server/teams/errors'
import type { SignedInProcedureContext } from '#cloud/server/tokens'
import { ORPCError } from '@orpc/client'
import { implement } from '@orpc/server'

import { WorkSpaceRefusedError } from './errors'
import type { WorkService } from './service'

const REFUSALS: Record<WorkSpaceRefusedError['reason'], CloudAPIErrorCode> = {
  previews: 'space_previews_refused',
  'too-large': 'space_too_large',
  invalid: 'invalid_request',
  epoch: 'revision_conflict'
}

/** The code a work space error answers with, or null for any other error. */
function workErrorCode(error: unknown): CloudAPIErrorCode | null {
  if (error instanceof TeamNotFoundError) return 'not_found'
  if (error instanceof TeamForbiddenError) return 'forbidden'
  if (error instanceof WorkSpaceRefusedError) return REFUSALS[error.reason]
  return null
}

async function workErrors<T>(options: { next: () => Promise<T> }): Promise<T> {
  try {
    return await options.next()
  } catch (error) {
    const code = workErrorCode(error)
    if (code) throw new ORPCError(code, { cause: error })
    throw error
  }
}

/**
 * Forevector: the server's copy of each project's work space, for the signed-in person. No access
 * token reaches it: it is not among the routes `#cloud/server/api/tokens` lets one through.
 */
export function createWorkProcedures(work: WorkService) {
  const routes = implement(workContract).$context<SignedInProcedureContext>().use(workErrors)
  return routes.router({
    space: routes.space.handler(({ context, input }) =>
      work.space(context.actor.userId, input.params.projectId, input.query.stateVector)
    ),
    pushSpace: routes.pushSpace.handler(({ context, input }) =>
      work.push(context.actor.userId, input.params.projectId, input.body)
    ),
    claimTask: routes.claimTask.handler(({ context, input }) =>
      work.claim(context.actor.userId, input.params.projectId, input.params.taskId, input.body)
    )
  })
}
