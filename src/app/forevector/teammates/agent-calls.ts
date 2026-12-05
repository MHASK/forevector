/**
 * What an outside agent's tool call goes through in a room it shares with other
 * people and agents (`src/app/automation/bridge/tool-handlers.ts`):
 * - an edit in a frame another agent holds is refused, naming who holds it (`claims.ts`); the
 *   layers an edit changes are the ones its tool says (`targets` of Core's tools), so no tool
 *   edits a held frame unseen;
 * - an edit holds the frames it targets from the start, says the agent writes there while it runs
 *   (`writing.ts`), and carries the agent's name as its undo step (`undo.ts`); once done, the
 *   agent holds the frames it edited too, such as a new one;
 * - a tool that only reads or moves the agent's own view, as zoom_to_fit does, holds nothing and
 *   is never refused;
 * - a comment it writes is signed with its name in the room, "Codex · Nblessing", unless it signs
 *   otherwise, and holds nothing, as a comment is how an agent asks for a frame;
 * - a review tool's call acts as that agent, as a comment does (`review-calls.ts`).
 * Its owner's role is checked before, for every command (`role.ts`).
 */
import type { FigmaAPI } from '@onnich/core/figma-api'
import { ALL_TOOLS, isToolExposed, toolChangesDocument } from '@onnich/core/tools'

import type { EditorStore } from '@/app/editor/active-store'
import { presenceOf, type AgentHandle } from '@/app/presence/registry'

import { ago, CLAIM_IDLE_MS, claimFrames, framesOf, heldBy, type ClaimHolder } from './claims'
import { agentDisplayName } from './label'
import { isReviewTool, openReviewCall } from './review-calls'
import { agentRole } from './role'
import { agentUndoSource } from './undo'
import { startAgentWrite } from './writing'

/** Comment tools that write; they sign with the agent's name and hold no frame. */
const COMMENT_WRITERS: ReadonlySet<string> = new Set([
  'add_comment',
  'reply_to_comment',
  'resolve_comment'
])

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
 * call no agent makes, and a tool that changes no layer, go through as they are. `figma` is the
 * call's own, for a tool that finds the layers it changes in the document, as lint_fix does.
 */
export function openAgentCall(
  store: EditorStore,
  handle: AgentHandle | null,
  toolName: string,
  args: Record<string, unknown>,
  figma: () => FigmaAPI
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
  if (!toolChangesDocument(def)) return { args, finish: NOTHING }
  const targets = framesOf(store, def.targets?.(figma(), args) ?? [])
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
