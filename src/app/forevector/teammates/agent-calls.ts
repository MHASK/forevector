/**
 * Forevector: what an outside agent's tool call goes through in a room it shares with other
 * people and agents (`src/app/automation/bridge/tool-handlers.ts`):
 * - an edit in a frame another agent holds is refused, naming who holds it (`claims.ts`);
 * - an edit holds the frames it targets from the start, says the agent writes there while it runs
 *   (`writing.ts`), and carries the agent's name as its undo step (`undo.ts`); once done, the
 *   agent holds the frames it edited too, such as a new one;
 * - a comment it writes is signed with its name in the room, "Codex · Nblessing", unless it signs
 *   otherwise, and holds nothing, as a comment is how an agent asks for a frame;
 * - a review tool's call acts as that agent, as a comment does (`review-calls.ts`).
 * Its owner's role is checked before, for every command (`role.ts`).
 */
import { ALL_TOOLS, isToolExposed } from '@open-pencil/core/tools'
import { isRecord } from '@open-pencil/std/records'

import type { EditorStore } from '@/app/editor/active-store'
import { presenceOf, type AgentHandle } from '@/app/presence/registry'

import { ago, CLAIM_IDLE_MS, claimFrames, framesOf, heldBy, type ClaimHolder } from './claims'
import { agentDisplayName } from './label'
import { isReviewTool, openReviewCall } from './review-calls'
import { agentRole } from './role'
import { agentUndoSource } from './undo'
import { startAgentWrite } from './writing'

/** Arguments naming the layers an edit changes, at the top and in a batch's entries. */
const TARGET_FIELDS = ['id', 'ids', 'node_id', 'node_ids', 'parent_id', 'replace_id', 'target_id']
const BATCH_FIELDS = ['operations', 'updates', 'nodes', 'items']
/** Comment tools that write; they sign with the agent's name and hold no frame. */
const COMMENT_WRITERS: ReadonlySet<string> = new Set([
  'add_comment',
  'reply_to_comment',
  'resolve_comment'
])

function addIds(record: Record<string, unknown>, ids: Set<string>): void {
  for (const field of TARGET_FIELDS) {
    const entry = record[field]
    if (typeof entry === 'string') ids.add(entry)
    else if (Array.isArray(entry)) for (const id of entry) if (typeof id === 'string') ids.add(id)
  }
}

/** The layers a call's arguments say it changes. */
export function targetIds(args: Record<string, unknown>): Set<string> {
  const ids = new Set<string>()
  addIds(args, ids)
  for (const field of BATCH_FIELDS) {
    const list = args[field]
    if (Array.isArray(list)) for (const item of list) if (isRecord(item)) addIds(item, ids)
  }
  return ids
}

/** What an agent is told when another agent holds a frame it would edit. */
export function claimRefusal(frameName: string, holder: ClaimHolder): string {
  const task = holder.task ? ` for "${holder.task}"` : ''
  const minutes = Math.round(CLAIM_IDLE_MS / 60_000)
  return (
    `"${frameName}" is held by ${holder.name}${task} since ${ago(holder.claim.since)}; nothing was changed. ` +
    `Stay in your lane: work in another frame, ask with add_comment on the frame mentioning @${holder.name}, ` +
    `or wait until it is released (claims lapse after ${minutes} minutes without edits). Call get_collaborators to see who holds what.`
  )
}

/** A call let through: its arguments, its undo label's source, and what to do once it ran. */
export interface AgentCall {
  readonly args: Record<string, unknown>
  readonly source?: string
  /**
   * A comment by the agent of someone who may comment but not edit: it goes into the document's
   * comments as that person's own comment does, outside the edit history the read-only tab
   * refuses (comments are never undo steps).
   */
  readonly asComment?: boolean
  finish(work: { edited: boolean; nodeIds: readonly string[] }): void
}

/** A call that holds nothing and says nothing once it ran. */
const NOTHING = (): void => undefined

/**
 * Lets the call of our agent `handle` run `toolName` with `args`, or throws why it may not. A
 * call no agent makes, and a tool that only reads, go through as they are.
 */
export function openAgentCall(
  store: EditorStore,
  handle: AgentHandle | null,
  toolName: string,
  args: Record<string, unknown>
): AgentCall {
  const def = ALL_TOOLS.find((tool) => tool.name === toolName && isToolExposed(tool, 'mcp'))
  if (def && isReviewTool(toolName)) return openReviewCall(store, handle, toolName, args)
  if (!handle || !def) return { args, finish: NOTHING }
  if (COMMENT_WRITERS.has(toolName)) {
    const presence = presenceOf(store)
    const self = presence.agents.value.find((agent) => agent.id === handle.id)
    const author = self ? agentDisplayName(self, presence.ownerName.value) : handle.name
    const signed =
      typeof args.author === 'string' && args.author.trim() ? args : { ...args, author }
    return { args: signed, asComment: agentRole(store) === 'comment', finish: NOTHING }
  }
  if (!def.mutates) return { args, finish: NOTHING }
  const targets = framesOf(store, targetIds(args))
  for (const frame of targets.values()) {
    const holder = heldBy(store, frame.id, handle.id)
    if (holder) throw new Error(claimRefusal(frame.name, holder))
  }
  // It holds the frames it is about to edit before the edit goes out, so others see it first.
  if (targets.size > 0) claimFrames(store, handle, targets.keys())
  const endWrite = startAgentWrite(handle, [...targets.keys()])
  return {
    args,
    source: agentUndoSource(handle.name),
    finish: ({ edited, nodeIds }) => {
      endWrite()
      if (!edited) return
      // A frame another agent holds stays theirs, as one a person's edit reached may.
      const free = [...framesOf(store, nodeIds).keys()].filter(
        (id) => !heldBy(store, id, handle.id)
      )
      if (free.length > 0) claimFrames(store, handle, free)
    }
  }
}
