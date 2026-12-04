import * as v from 'valibot'

import { accessRoleSchema } from '@open-pencil/cloud/contract'

/** Forevector: a project the person belongs to, as the work store's link remembers it. */
export const workProjectSchema = v.object({
  projectId: v.string(),
  workspaceId: v.string(),
  name: v.string(),
  role: accessRoleSchema
})

/** The last session's projects, as kept in this browser profile. */
export const storedWorkSessionSchema = v.pipe(
  v.string(),
  v.parseJson(),
  v.nullable(
    v.object({ serverId: v.string(), userId: v.string(), projects: v.array(workProjectSchema) })
  )
)
