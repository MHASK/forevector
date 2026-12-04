/**
 * Forevector: the design memory's records as a file keeps them (`./model.ts`): the frames pinned
 * as the team's look, the rules people wrote, and the rules agents suggested for a person to take
 * or leave. Each record is one plugin-data entry on the document node, so it saves with the file
 * and travels in a room entry by entry: two people writing different rules at once both keep
 * theirs.
 */
import * as v from 'valibot'

/** The longest rule, suggestion or note a record keeps; longer text is cut by the writers. */
export const MEMORY_TEXT_MAX = 500
const NAME_MAX = 120
const ID_MAX = 64

const textSchema = v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(MEMORY_TEXT_MAX))
const idSchema = v.pipe(v.string(), v.minLength(1), v.maxLength(ID_MAX))
const timeSchema = v.pipe(v.string(), v.isoTimestamp())

/** Who wrote a record: a person by the name they go by in the file, or an agent by its name. */
export const memoryAuthorSchema = v.object({
  name: v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(NAME_MAX)),
  kind: v.picklist(['person', 'agent'])
})

/** Where an accepted rule came from: the suggestion it was, and who suggested it when. */
const ruleOriginSchema = v.object({
  suggestedBy: memoryAuthorSchema,
  suggestedAt: timeSchema
})

/** A short written rule every agent follows, such as "Buttons are 32px tall". */
export const memoryRuleSchema = v.object({
  id: idSchema,
  text: textSchema,
  addedBy: memoryAuthorSchema,
  addedAt: timeSchema,
  editedBy: v.optional(memoryAuthorSchema),
  editedAt: v.optional(timeSchema),
  origin: v.optional(ruleOriginSchema)
})

/** A frame pinned as a style reference: "this is our look". */
export const memoryReferenceSchema = v.object({
  id: idSchema,
  nodeId: idSchema,
  pageId: idSchema,
  /** The frame's name when it was pinned, shown when the frame is gone. */
  name: v.pipe(v.string(), v.maxLength(NAME_MAX)),
  note: v.optional(textSchema),
  addedBy: memoryAuthorSchema,
  addedAt: timeSchema
})

/** What a suggestion came out of: an agent's run, or a review of its work. */
export const MEMORY_SUGGESTION_SOURCES = ['agent', 'review'] as const

/** A rule an agent proposed; it becomes a rule only when a person accepts it. */
export const memorySuggestionSchema = v.object({
  id: idSchema,
  text: textSchema,
  reason: v.optional(textSchema),
  source: v.picklist(MEMORY_SUGGESTION_SOURCES),
  suggestedBy: memoryAuthorSchema,
  suggestedAt: timeSchema,
  state: v.picklist(['open', 'accepted', 'dismissed']),
  decidedBy: v.optional(memoryAuthorSchema),
  decidedAt: v.optional(timeSchema)
})
