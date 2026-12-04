import { roomPassesContract } from '#cloud/contract'
import { TeamNotFoundError } from '#cloud/server/teams/errors'
import type { SignedInProcedureContext } from '#cloud/server/tokens'
import { ORPCError } from '@orpc/client'
import { implement } from '@orpc/server'

import type { CollaborationTicketService } from './service'

async function roomPassErrors<T>(options: { next: () => Promise<T> }): Promise<T> {
  try {
    return await options.next()
  } catch (error) {
    if (error instanceof TeamNotFoundError) throw new ORPCError('not_found', { cause: error })
    throw error
  }
}

/**
 * Forevector: passes to the peer-to-peer rooms of a project's files, for the signed-in person. No
 * access token reaches it: it is not among the routes `#cloud/server/api/tokens` lets one through.
 */
export function createRoomPassProcedures(collaboration: CollaborationTicketService) {
  const routes = implement(roomPassesContract)
    .$context<SignedInProcedureContext>()
    .use(roomPassErrors)
  return routes.router({
    projectRoomPass: routes.projectRoomPass.handler(({ context, input }) =>
      collaboration.issueProjectRoomPass(context.actor, input.params.projectId, input.body)
    )
  })
}
