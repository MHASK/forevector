/**
 * Forevector: who edited a git file since its last commit, for the next commit's
 * `Co-authored-by` trailers. In a live room the room's own record of edits names each author as
 * the room shows them (`activity/edits.ts`: "Maya", or "Codex · Nblessing" for a teammate's
 * agent); this tab's own agents are noted as they edit, in a room or alone, as "<agent> · <owner>".
 * The person who commits is the author, never a co-author of their own commit.
 */
import type { EditorStore } from '@/app/editor/session'
import { roomEdits } from '@/app/forevector/activity/edits'
import { agentLabel } from '@/app/forevector/teammates/label'
import { writingAgent } from '@/app/forevector/teammates/writing'
import { presenceOf } from '@/app/presence/registry'
import type { AgentPresence } from '@/app/presence/types'

import type { CoAuthor } from './message'

export interface CoAuthorTracker {
  /** Everyone who edited since the last commit, in the order they first did. */
  collect(): CoAuthor[]
  /** A commit was made: the next one starts from now. */
  reset(): void
  stop(): void
}

/** "Claude Code · Mo": the program, else the agent's own name, with its owner. */
export function agentCoAuthorName(
  agent: Pick<AgentPresence, 'name' | 'agent' | 'owner'>,
  owner: string | null
): string {
  return agentLabel(agent.agent ?? agent.name, agent.owner ?? owner)
}

/**
 * Starts noting `store`'s editors. `owner` is the person's own name, which their agents carry
 * outside a room; in a room the room's name for them comes first.
 */
export function trackCoAuthors(
  store: EditorStore,
  owner: () => string | null,
  now: () => number = Date.now
): CoAuthorTracker {
  const presence = presenceOf(store)
  const agents = new Map<string, CoAuthor>()
  let since = now()

  function noteAgents() {
    const writing = writingAgent(presence.agents.value)
    if (!writing) return
    const name = agentCoAuthorName(writing, presence.ownerName.value ?? owner())
    const key = name.toLowerCase()
    if (!agents.has(key)) agents.set(key, { name })
  }

  const stops = [
    store.onEditorEvent('node:created', noteAgents),
    store.onEditorEvent('node:updated', noteAgents),
    store.onEditorEvent('node:deleted', noteAgents)
  ]

  return {
    collect() {
      const fromRoom = roomEdits(store)
        .value.filter(
          (record) => record.at >= since && !(record.author.local && !record.author.agent)
        )
        .toReversed()
        .map((record): CoAuthor => ({ name: record.author.name }))
      return [...fromRoom, ...agents.values()]
    },
    reset() {
      agents.clear()
      since = now()
    },
    stop() {
      for (const stop of stops) stop()
    }
  }
}
