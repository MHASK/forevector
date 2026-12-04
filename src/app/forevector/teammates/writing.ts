/**
 * Forevector: whose edit an edit is, where a person and their own agent edit the same room. An
 * agent says it is writing just before its edit goes out and stops saying so just after
 * (`writing` on its presence), so this tab and every peer credit what arrives in between to the
 * agent and the rest to its owner (`src/app/forevector/activity/edits.ts`). It says which frames
 * the edit works in, when it knows (`writingIn`), so what its owner does in other frames at the
 * same moment stays the owner's. A room's presence goes out before the edit it announces, and the
 * flag stays a moment after the call, past the edit's last update.
 */
import { uniq } from 'es-toolkit'

import type { AgentHandle } from '@/app/presence/registry'
import type { AgentPresence } from '@/app/presence/types'

/** How long an agent still says it writes after its call, for the call's last update to go out. */
export const WRITE_SETTLE_MS = 400

interface Writes {
  /** The frames of each call writing now; null for a call that may write anywhere. */
  calls: Map<number, readonly string[] | null>
  timer?: ReturnType<typeof setTimeout>
}

const writes = new Map<string, Writes>()
let callIds = 0

/** What the agent says while `calls` write: in which frames, or anywhere. */
function writingPatch(calls: Writes['calls']): Pick<AgentPresence, 'writing' | 'writingIn'> {
  const lanes = [...calls.values()]
  if (lanes.some((lane) => lane === null)) return { writing: true, writingIn: undefined }
  return { writing: true, writingIn: uniq(lanes.flatMap((lane) => lane ?? [])) }
}

/**
 * The agent says it writes in `frames`, or anywhere for an empty list, until the returned
 * function is called; calls at once overlap.
 */
export function startAgentWrite(
  handle: Pick<AgentHandle, 'id' | 'update'>,
  frames: readonly string[] = []
): () => void {
  const entry: Writes = writes.get(handle.id) ?? { calls: new Map() }
  clearTimeout(entry.timer)
  const call = ++callIds
  entry.calls.set(call, frames.length > 0 ? frames : null)
  writes.set(handle.id, entry)
  handle.update(writingPatch(entry.calls))
  let ended = false
  return () => {
    if (ended) return
    ended = true
    entry.timer = setTimeout(() => {
      entry.calls.delete(call)
      if (entry.calls.size > 0) {
        handle.update(writingPatch(entry.calls))
        return
      }
      writes.delete(handle.id)
      handle.update({ writing: false, writingIn: undefined })
    }, WRITE_SETTLE_MS)
  }
}

/**
 * The agent among `agents` writing now: one that says so, or one at work editing that comes from
 * an earlier build, which does not say.
 */
export function writingAgent<T extends Pick<AgentPresence, 'writing' | 'status'>>(
  agents: readonly T[]
): T | undefined {
  return (
    agents.find((agent) => agent.writing === true) ??
    agents.find((agent) => agent.writing === undefined && agent.status === 'editing')
  )
}

/**
 * The agent among `agents` that made an edit to layers in `frames`: the one writing now, unless
 * it said it writes in other frames, which leaves the edit to its owner.
 */
export function editingAgent<T extends Pick<AgentPresence, 'writing' | 'writingIn' | 'status'>>(
  agents: readonly T[],
  frames: ReadonlySet<string>
): T | undefined {
  const writer = writingAgent(agents)
  const lane = writer?.writingIn
  if (!writer || !lane?.length || frames.size === 0) return writer
  return lane.some((id) => frames.has(id)) ? writer : undefined
}
