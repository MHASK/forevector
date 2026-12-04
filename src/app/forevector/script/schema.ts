/**
 * Forevector: a script layer's record as a file keeps it (`./model.ts`). A frame whose children a
 * Design JSX script builds keeps the script and the values it reads as one plugin-data entry, so
 * it saves with the file, copies with the frame and travels in a room with the layer.
 */
import * as v from 'valibot'

import { DESIGN_JSX_MAX_SOURCE_BYTES } from '@/app/code/sandbox/types'
import { memoryAuthorSchema } from '@/app/forevector/memory/schema'

/** The most values one script reads. */
export const SCRIPT_PARAMS_MAX = 32
/** The longest text value a script reads. */
export const SCRIPT_PARAM_TEXT_MAX = 2_000
/** The longest script a frame keeps, in characters; the sandbox counts its bytes again. */
export const SCRIPT_SOURCE_MAX = DESIGN_JSX_MAX_SOURCE_BYTES

/** A value's name, as the script writes it: `params.count`. */
export const SCRIPT_PARAM_NAME = /^[A-Za-z_$][\w$]{0,63}$/

const paramValueSchema = v.union([
  v.pipe(v.string(), v.maxLength(SCRIPT_PARAM_TEXT_MAX)),
  v.pipe(v.number(), v.finite()),
  v.boolean()
])

/** The values a script reads, by name; at most `SCRIPT_PARAMS_MAX`, each name a JS identifier. */
export const scriptParamsSchema = v.pipe(
  v.record(v.pipe(v.string(), v.regex(SCRIPT_PARAM_NAME)), paramValueSchema),
  v.maxEntries(SCRIPT_PARAMS_MAX)
)

/** A script layer's record, version 1. */
export const scriptLayerSchema = v.object({
  v: v.literal(1),
  language: v.literal('design-jsx'),
  source: v.pipe(v.string(), v.minLength(1), v.maxLength(SCRIPT_SOURCE_MAX)),
  params: scriptParamsSchema,
  /** When the frame's children were last built from it, and by whom. */
  ranAt: v.optional(v.pipe(v.string(), v.isoTimestamp())),
  ranBy: v.optional(memoryAuthorSchema)
})
