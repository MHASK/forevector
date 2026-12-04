/**
 * Forevector: the commands outside agents learn about each other and their room with, sent by
 * the MCP server's teammate tools (`packages/mcp/src/tool/teammates/`): who is here, the frames
 * an agent holds and lets go of, and the comments addressed to it. Each answers for the agent of
 * the session the call came from, which it shows on the canvas as any call does.
 */
import * as v from 'valibot'

import {
  agentHandleOf,
  ensureSessionAgent,
  readAgentSession,
  withSubagent
} from '@/app/automation/agents'
import type { AutomationTarget } from '@/app/automation/bridge/target'
import { presenceOf } from '@/app/presence/registry'
import { MAX_AGENT_CLAIMS } from '@/app/presence/schema'

import { claimFrames, framesOf, heldBy, releaseFrames } from './claims'
import { collaboratorsAnswer } from './collaborators'
import { agentDisplayName } from './label'
import { mentionNames, mentionsOf } from './mentions'
import { MAX_PROMPT_LENGTH } from './room-agent/protocol'
import { replyToPrompt, takeNextPrompt, waitingPrompts } from './room-agent/share'

const idsSchema = v.optional(v.pipe(v.array(v.string()), v.maxLength(64)), [])

/** Our agent for the session the call came from, made if it has not worked here yet. */
function callingAgent(target: AutomationTarget, args: unknown) {
  const read = readAgentSession(v.is(v.looseObject({}), args) ? args.agent : undefined)
  const session = read && withSubagent(read)
  return session ? ensureSessionAgent(target.store, session, target.pageId) : null
}

/** `get_collaborators`: the people and agents in the room, and the frames agents hold. */
export function handleGetCollaborators(target: AutomationTarget, args: unknown): Promise<unknown> {
  const handle = callingAgent(target, args)
  return Promise.resolve({
    ok: true,
    result: collaboratorsAnswer(target.store, handle?.id ?? null)
  })
}

const claimSchema = v.object({
  frame_ids: idsSchema,
  node_ids: idsSchema,
  task: v.optional(v.pipe(v.string(), v.trim(), v.maxLength(120)))
})

/**
 * `claim_frames`: the agent holds the frames it names, or the frames the layers it names are in,
 * but those another agent holds, which it is told about instead.
 */
export function handleClaimFrames(target: AutomationTarget, args: unknown): Promise<unknown> {
  const parsed = v.safeParse(claimSchema, args ?? {})
  if (!parsed.success)
    throw new Error(`Invalid claim_frames arguments: ${v.summarize(parsed.issues)}`)
  const handle = callingAgent(target, args)
  if (!handle) throw new Error('claim_frames needs an agent session')
  const { store } = target
  const frames = framesOf(store, [...parsed.output.frame_ids, ...parsed.output.node_ids])
  if (frames.size === 0) throw new Error('None of these layers is in a frame on a page')
  const held = [...frames.values()].flatMap((frame) => {
    const holder = heldBy(store, frame.id, handle.id)
    return holder
      ? [
          {
            frame: { id: frame.id, name: frame.name },
            held_by: holder.name,
            working_on: holder.task
          }
        ]
      : []
  })
  const free = [...frames.keys()].filter((id) => !held.some((entry) => entry.frame.id === id))
  const claims = free.length > 0 ? claimFrames(store, handle, free, parsed.output.task) : []
  return Promise.resolve({
    ok: true,
    result: {
      claimed: free.map((id) => ({ id, name: frames.get(id)?.name ?? null })),
      held_by_others: held,
      holding: claims.map((claim) => ({
        id: claim.id,
        name: store.graph.getNode(claim.id)?.name ?? null
      })),
      note:
        claims.length >= MAX_AGENT_CLAIMS
          ? `At most ${MAX_AGENT_CLAIMS} frames are held at once; the least recently edited went.`
          : null
    }
  })
}

const releaseSchema = v.object({
  frame_ids: v.optional(v.pipe(v.array(v.string()), v.maxLength(64)))
})

/** `release_frames`: the agent lets go of the frames it names, or of all it holds. */
export function handleReleaseFrames(target: AutomationTarget, args: unknown): Promise<unknown> {
  const parsed = v.safeParse(releaseSchema, args ?? {})
  if (!parsed.success)
    throw new Error(`Invalid release_frames arguments: ${v.summarize(parsed.issues)}`)
  const handle = callingAgent(target, args)
  if (!handle) throw new Error('release_frames needs an agent session')
  const released = releaseFrames(target.store, handle, parsed.output.frame_ids)
  return Promise.resolve({
    ok: true,
    result: {
      released: released.map((id) => ({ id, name: target.store.graph.getNode(id)?.name ?? null }))
    }
  })
}

const mentionsSchema = v.object({
  include_answered: v.optional(v.boolean(), false),
  include_resolved: v.optional(v.boolean(), false)
})

/** `get_mentions`: comments and replies in the document that address the agent. */
export function handleGetMentions(target: AutomationTarget, args: unknown): Promise<unknown> {
  const parsed = v.safeParse(mentionsSchema, args ?? {})
  if (!parsed.success)
    throw new Error(`Invalid get_mentions arguments: ${v.summarize(parsed.issues)}`)
  const handle = callingAgent(target, args)
  if (!handle) throw new Error('get_mentions needs an agent session')
  const { store } = target
  const presence = presenceOf(store)
  const self = presence.agents.value.find((agent) => agent.id === handle.id)
  const name = self ? agentDisplayName(self, presence.ownerName.value) : handle.name
  const names = mentionNames(store, handle.id)
  const found = mentionsOf(store, names, name, {
    includeAnswered: parsed.output.include_answered,
    includeResolved: parsed.output.include_resolved
  })
  return Promise.resolve({
    ok: true,
    result: {
      you: name,
      matched_names: names,
      mentions: found,
      note: 'Answer with reply_to_comment on the thread; your reply marks the mention answered. Resolve it once the ask is done.'
    }
  })
}

/** `get_room_messages`: the next prompt from the room's shared session, for the shared agent. */
export function handleGetRoomMessages(target: AutomationTarget, args: unknown): Promise<unknown> {
  const handle = callingAgent(target, args)
  if (!handle) throw new Error('get_room_messages needs an agent session')
  return Promise.resolve({ ok: true, result: takeNextPrompt(target.store, handle.id) })
}

const replySchema = v.object({
  id: v.pipe(v.string(), v.minLength(1), v.maxLength(64)),
  text: v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(MAX_PROMPT_LENGTH)),
  done: v.optional(v.boolean(), true)
})

/** `reply_room_message`: the shared agent answers a prompt, which the whole room reads. */
export function handleReplyRoomMessage(target: AutomationTarget, args: unknown): Promise<unknown> {
  const parsed = v.safeParse(replySchema, args ?? {})
  if (!parsed.success) {
    throw new Error(`Invalid reply_room_message arguments: ${v.summarize(parsed.issues)}`)
  }
  const handle = callingAgent(target, args)
  if (!handle) throw new Error('reply_room_message needs an agent session')
  return Promise.resolve({
    ok: true,
    result: replyToPrompt(target.store, handle.id, parsed.output)
  })
}

/**
 * `peek_room_messages`, the MCP bridge's own command: the prompts waiting for the calling agent in
 * the room's shared session, to push to a client that listens; an agent not working here yet
 * has none, and asking does not bring it into the room.
 */
export function handlePeekRoomMessages(target: AutomationTarget, args: unknown): Promise<unknown> {
  const read = readAgentSession(v.is(v.looseObject({}), args) ? args.agent : undefined)
  const handle = read ? agentHandleOf(target.store, withSubagent(read)) : null
  const prompts = handle ? waitingPrompts(target.store, handle.id) : []
  return Promise.resolve({ ok: true, result: { prompts } })
}
