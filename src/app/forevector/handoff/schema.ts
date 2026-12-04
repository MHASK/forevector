/**
 * Forevector: what a layer marked Ready for dev keeps in the document (`record.ts`), and the copy
 * of its layers the approval keeps for Review changes.
 */
import * as v from 'valibot'

import type { NodeType } from '@open-pencil/scene-graph'

import type { EncodedValue } from '@/app/forevector/versions/engine/types'

/** Who approved a layer: the name everyone saw, and the account, when there was one. */
export const handoffApproverSchema = v.object({
  name: v.pipe(v.string(), v.maxLength(200)),
  user: v.nullable(v.pipe(v.string(), v.maxLength(200)))
})

/** One approval of a frame or section, stored on that layer and shared with the room. */
export const handoffRecordSchema = v.object({
  /** The state approved, Ready for dev. */
  state: v.pipe(v.string(), v.nonEmpty()),
  by: handoffApproverSchema,
  /** When, in milliseconds since 1970. */
  at: v.pipe(v.number(), v.finite()),
  /** The layer's content when approved (`handoffKey`), so a later edit shows. */
  key: v.string(),
  /** The approved layers, deflated JSON in Base64 (`frameCopy`); absent when they were too large. */
  copy: v.optional(v.string())
})

const encodedValueSchema: v.GenericSchema<EncodedValue> = v.lazy(() =>
  v.union([
    v.null(),
    v.boolean(),
    v.number(),
    v.string(),
    v.array(encodedValueSchema),
    v.record(v.string(), encodedValueSchema)
  ])
)

/** One approved layer as the copy keeps it: its place in the tree and its own fields. */
export const handoffCopyNodeSchema = v.object({
  id: v.string(),
  /** Written from a live layer's own type, so any name that is one reads back. */
  type: v.custom<NodeType>((value) => typeof value === 'string' && /^[A-Z_]+$/.test(value)),
  parentId: v.nullable(v.string()),
  childIds: v.array(v.string()),
  fields: v.record(v.string(), encodedValueSchema)
})

export const handoffCopySchema = v.array(handoffCopyNodeSchema)
