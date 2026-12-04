/**
 * Forevector: what peers send each other about a shared agent session, over the room's agent
 * preview channel (`src/app/collab/agent-preview.ts`), which hands these on rather than reading
 * them as previews. The host announces its shared agent (`offer`), anyone sends it a prompt
 * (`prompt`), the host sends every transcript entry as it changes (`entry`) and the transcript so
 * far to someone who just came (`history`, after their `hello`). Messages from a broken or
 * hostile peer are bounded and checked; the host alone decides what a prompt may do.
 */
import * as v from 'valibot'

/** Marks a message as a shared-session one; it comes first in the JSON. */
const MARK = 'fv-room-agent'
export const MAX_PROMPT_LENGTH = 4_000
export const MAX_TRANSCRIPT = 200
const MAX_NAME = 120
const MAX_ID = 64

export const APPROVAL_MODES = ['first', 'every', 'none'] as const
/** Whose prompts the host approves: each person's first, every one, or none. */
export type ApprovalMode = (typeof APPROVAL_MODES)[number]

export const ENTRY_STATUSES = ['approval', 'queued', 'running', 'done', 'declined'] as const
export type EntryStatus = (typeof ENTRY_STATUSES)[number]

const idSchema = v.pipe(v.string(), v.minLength(1), v.maxLength(MAX_ID))
const nameSchema = v.pipe(v.string(), v.maxLength(MAX_NAME))
const textSchema = v.pipe(v.string(), v.minLength(1), v.maxLength(MAX_PROMPT_LENGTH))
const roleSchema = v.picklist(['view', 'comment', 'edit'])

const entrySchema = v.object({
  id: idSchema,
  /** A person's prompt to the agent, or the agent's reply to one. */
  kind: v.picklist(['prompt', 'reply']),
  /** "Nblessing", or the agent's name in the room, "Claude Code · Mo". */
  author: nameSchema,
  /** The agent a prompt is for, or the person a reply answers. */
  to: nameSchema,
  text: textSchema,
  at: v.pipe(v.number(), v.finite()),
  /** A prompt's state; a reply's is always done. */
  status: v.picklist(ENTRY_STATUSES),
  /** The role a prompt runs with: its author's in the room. */
  role: v.optional(roleSchema),
  /** The prompt a reply answers. */
  replyTo: v.optional(idSchema)
})
export type TranscriptEntry = v.InferOutput<typeof entrySchema>

const offerSchema = v.object({
  type: v.literal('offer'),
  /** The shared agent's name in the room, or null once the host stops sharing it. */
  agent: v.nullable(nameSchema),
  host: nameSchema,
  paused: v.boolean(),
  approval: v.picklist(APPROVAL_MODES)
})
export type RoomAgentOffer = Omit<v.InferOutput<typeof offerSchema>, 'type'>

const messageSchema = v.variant('type', [
  offerSchema,
  v.object({ type: v.literal('prompt'), id: idSchema, text: textSchema }),
  v.object({ type: v.literal('entry'), entry: entrySchema }),
  v.object({
    type: v.literal('history'),
    entries: v.pipe(v.array(entrySchema), v.maxLength(MAX_TRANSCRIPT))
  }),
  v.object({ type: v.literal('hello') })
])
export type RoomAgentMessage = v.InferOutput<typeof messageSchema>

const encoder = new TextEncoder()
const decoder = new TextDecoder()
const PREFIX = `{"${MARK}":1,`

export function encodeRoomAgent(message: RoomAgentMessage): Uint8Array {
  return encoder.encode(`${PREFIX}${JSON.stringify(message).slice(1)}`)
}

/** Whether `data` is a shared-session message, which previews pass by. */
export function isRoomAgentData(data: Uint8Array): boolean {
  const head = decoder.decode(data.subarray(0, PREFIX.length))
  return head === PREFIX
}

/** The message a peer sent, or null when it is malformed or out of bounds. */
export function decodeRoomAgent(data: Uint8Array): RoomAgentMessage | null {
  try {
    const parsed: unknown = JSON.parse(decoder.decode(data))
    const result = v.safeParse(messageSchema, parsed)
    return result.success ? result.output : null
  } catch {
    return null
  }
}
