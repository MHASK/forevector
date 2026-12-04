import { oc, type ErrorMap } from '@orpc/contract'
import * as v from 'valibot'

import { projectRoomPassRequestSchema, projectRoomPassSchema } from '../collaboration'
import { uuidParamSchema } from './params'
import { at } from './route'

/** Forevector: what a room pass route may answer besides its result. */
export const ROOM_PASS_ERRORS = {
  not_found: {},
  invalid_request: {}
} satisfies ErrorMap

const route = oc.errors(ROOM_PASS_ERRORS)

/**
 * Forevector: passes to the peer-to-peer rooms of a project's files, which the members' tabs show
 * each other there (`../collaboration.ts`). The server signs each one with the person's role over
 * the project's files as it is now, so taking a role away ends the passes it gave as they run
 * out. A signed-in session alone reaches it.
 */
export const roomPassesContract = {
  projectRoomPass: route
    .meta(at('POST', '/projects/{projectId}/room-pass'))
    .input(
      v.object({
        params: v.object({ projectId: uuidParamSchema }),
        body: projectRoomPassRequestSchema
      })
    )
    .output(projectRoomPassSchema)
}
