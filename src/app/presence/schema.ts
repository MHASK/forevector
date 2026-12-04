import * as v from 'valibot'

import { MAX_PRESENCE_NAME_LENGTH } from '@open-pencil/cloud/contract'
import { ZOOM_MAX, ZOOM_MIN } from '@open-pencil/core/constants'

import type { RemotePeer } from '@/app/collab/types'
import { clampChatText } from '@/app/forevector/presence/chat/state'
import { PEER_COLORS } from '@/constants'

import { AGENT_KINDS, AGENT_STATUSES } from './types'

/** Bounds on what a peer can publish, so a broken or hostile peer cannot flood rendering. */
export const MAX_AGENTS_PER_PEER = 16
const MAX_SELECTION = 256
/** Outlines an agent draws around JSX it is still streaming. */
export const MAX_OUTLINE = 32
export const MAX_NAME_LENGTH = MAX_PRESENCE_NAME_LENGTH
const MAX_ID = 64
/** Forevector: the longest text a peer may send for a chat message or a task title. */
const MAX_SENT_TEXT = 1_000
/** Forevector: the longest task title an agent's cursor shows. */
const MAX_TASK_LENGTH = 60
/** Forevector: the most frames an agent holds at once (`forevector/teammates/claims.ts`). */
export const MAX_AGENT_CLAIMS = 16

/** Forevector: a task title on one line, cut to what a cursor label shows. */
function taskTitle(text: string): string {
  return clampChatText(text.trim(), MAX_TASK_LENGTH)
}

const finiteSchema = v.pipe(v.number(), v.finite())
const unitSchema = v.pipe(finiteSchema, v.minValue(0), v.maxValue(1))
const idSchema = v.pipe(v.string(), v.maxLength(MAX_ID))
const nameSchema = v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(MAX_NAME_LENGTH))
/** Optional fields fall back to absent instead of discarding the whole peer. */
const lenient = <T extends v.GenericSchema>(schema: T) => v.fallback(v.optional(schema), undefined)

const colorSchema = v.object({
  r: unitSchema,
  g: unitSchema,
  b: unitSchema,
  a: v.fallback(unitSchema, 1)
})
const pointSchema = v.object({ x: finiteSchema, y: finiteSchema, pageId: idSchema })
const personPointSchema = v.object({
  ...pointSchema.entries,
  zoom: lenient(v.pipe(finiteSchema, v.minValue(ZOOM_MIN), v.maxValue(ZOOM_MAX)))
})
const selectionSchema = v.pipe(v.array(idSchema), v.maxLength(MAX_SELECTION))
const extentSchema = v.pipe(finiteSchema, v.minValue(0))
const outlineSchema = v.pipe(
  v.array(
    v.object({ x: finiteSchema, y: finiteSchema, width: extentSchema, height: extentSchema })
  ),
  v.maxLength(MAX_OUTLINE)
)

const agentSchema = v.object({
  id: idSchema,
  name: nameSchema,
  kind: v.picklist(AGENT_KINDS),
  model: lenient(v.pipe(v.string(), v.maxLength(MAX_NAME_LENGTH))),
  status: v.picklist(AGENT_STATUSES),
  pageId: lenient(idSchema),
  // Forevector: an agent's cursor carries its own view's zoom once it moved it, as a person's does.
  cursor: lenient(personPointSchema),
  selection: lenient(selectionSchema),
  outline: lenient(outlineSchema),
  // Forevector: the board task it works on, by its title, cut to a label's length.
  task: lenient(v.pipe(v.string(), v.maxLength(MAX_SENT_TEXT), v.transform(taskTitle))),
  // Forevector: whose agent it is, the frames it holds, and whether it writes now (`teammates/`).
  agent: lenient(v.pipe(v.string(), v.maxLength(MAX_NAME_LENGTH))),
  owner: lenient(v.pipe(v.string(), v.maxLength(MAX_NAME_LENGTH))),
  claims: lenient(
    v.pipe(
      v.array(v.object({ id: idSchema, since: finiteSchema, at: finiteSchema })),
      v.maxLength(MAX_AGENT_CLAIMS)
    )
  ),
  writing: lenient(v.boolean()),
  writingIn: lenient(v.pipe(v.array(idSchema), v.maxLength(MAX_AGENT_CLAIMS)))
})

/**
 * Forevector: a person's cursor chat, cut to a message's length; a much longer one is dropped.
 * Only the room's presence carries it (`forevector/presence/chat`).
 */
const chatSchema = v.object({
  text: v.pipe(
    v.string(),
    v.maxLength(MAX_SENT_TEXT),
    v.transform((text) => clampChatText(text))
  ),
  sent: v.boolean()
})

const peerStateSchema = v.object({
  user: v.object({
    name: lenient(nameSchema),
    color: lenient(colorSchema),
    // Forevector: when they came into the room, so a colour clash knows who keeps the colour.
    since: lenient(finiteSchema)
  }),
  chat: lenient(chatSchema),
  cursor: lenient(personPointSchema),
  selection: lenient(selectionSchema),
  treeFormat: lenient(v.pipe(v.number(), v.integer(), v.minValue(1))),
  hasFile: lenient(v.boolean()),
  voice: lenient(v.object({ muted: v.boolean() })),
  agents: v.fallback(
    v.optional(
      v.pipe(v.array(v.fallback(v.nullable(agentSchema), null)), v.maxLength(MAX_AGENTS_PER_PEER))
    ),
    []
  )
})

/** Validate a peer's awareness state; awareness comes from other people's browsers. */
export function parsePeer(clientId: number, state: unknown): RemotePeer | null {
  const result = v.safeParse(peerStateSchema, state)
  if (!result.success) return null
  const {
    user,
    cursor,
    selection: selected,
    agents,
    treeFormat,
    hasFile,
    voice,
    chat
  } = result.output
  return {
    clientId,
    name: user.name ?? 'Anonymous',
    color: user.color ?? PEER_COLORS[clientId % PEER_COLORS.length],
    cursor,
    selection: selected,
    agents: (agents ?? []).flatMap((entry) => (entry ? [entry] : [])),
    treeFormat,
    hasFile: hasFile === true,
    voice,
    chat,
    since: user.since
  }
}
