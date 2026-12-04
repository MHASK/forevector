import { oc, type ErrorMap } from '@orpc/contract'
import * as v from 'valibot'

import {
  claimWorkTaskSchema,
  pushedWorkSpaceSchema,
  pushWorkSpaceSchema,
  workSpaceQuerySchema,
  workSpaceSchema,
  workTaskClaimSchema
} from '../work'
import { uuidParamSchema } from './params'
import { at } from './route'

/** Forevector: what a project space route may answer besides its result. */
export const WORK_ERRORS = {
  not_found: {},
  forbidden: {},
  invalid_request: {},
  revision_conflict: {},
  space_too_large: {},
  space_previews_refused: {}
} satisfies ErrorMap

const route = oc.errors(WORK_ERRORS)

const projectParamsSchema = v.object({ projectId: uuidParamSchema })
const taskParamsSchema = v.object({
  projectId: uuidParamSchema,
  taskId: v.pipe(v.string(), v.minLength(1), v.maxLength(100))
})

/**
 * Forevector: the server's text copy of a project's work space (`../work.ts`): members pull what
 * their copy lacks, editors push what the server lacks, and taking a run its runner left is decided
 * here when the server can be reached. Every route takes a signed-in session alone.
 */
export const workContract = {
  space: route
    .meta(at('GET', '/projects/{projectId}/space'))
    .input(v.object({ params: projectParamsSchema, query: workSpaceQuerySchema }))
    .output(workSpaceSchema),
  pushSpace: route
    .meta(at('POST', '/projects/{projectId}/space'))
    .input(v.object({ params: projectParamsSchema, body: pushWorkSpaceSchema }))
    .output(pushedWorkSpaceSchema),
  claimTask: route
    .meta(at('POST', '/projects/{projectId}/tasks/{taskId}/claim'))
    .input(v.object({ params: taskParamsSchema, body: claimWorkTaskSchema }))
    .output(workTaskClaimSchema)
}
