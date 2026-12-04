/**
 * Forevector: comments addressed to an agent, which it reads with `get_mentions`. Anyone in the
 * room writes "@Codex · Nblessing" in a comment or a reply, as a person is mentioned; the comment
 * reaches every app with the room's document, and the app running that agent answers it from
 * there. A mention matches the agent's name in the room however its separator was typed
 * ("@Codex Nblessing", "@codex - nblessing"), and the program's name alone when no other agent
 * in the room goes by it. A mention the agent replied to after is answered.
 */
import { liveReplies, readComments } from '@open-pencil/scene-graph/comments'

import type { EditorStore } from '@/app/editor/active-store'
import { presenceOf } from '@/app/presence/registry'

import { agentDisplayName } from './label'

/** A comment or reply that mentions the agent. */
export interface AgentMention {
  thread_id: string
  /** The reply's ID, or null for the thread's first comment. */
  reply_id: string | null
  author: string
  text: string
  at: string
  layer: { id: string; name: string | null } | null
  page: { id: string; name: string | null }
  resolved: boolean
  /** The agent wrote in the thread after the mention. */
  answered: boolean
}

/** Text as mentions are compared: lower case, separators and runs of spaces as one space. */
function plain(text: string): string {
  return text
    .toLowerCase()
    .replaceAll(/[\s·•\-–—:,|/]+/g, ' ')
    .trim()
}

/** Whether `text` says "@" followed by one of `names`. */
export function mentions(text: string, names: readonly string[]): boolean {
  const body = ` ${plain(text.replaceAll('@', ' @'))} `
  return names.some((name) => {
    const wanted = plain(name)
    if (!wanted) return false
    const at = body.indexOf(`@${wanted}`)
    if (at === -1) return false
    // The name ends there, rather than run on into a longer one.
    return !/[\p{L}\p{N}]/u.test(body.charAt(at + wanted.length + 1))
  })
}

/** The names a mention of our agent `agentId` may use: its name in the room, and its program's. */
export function mentionNames(store: EditorStore, agentId: string): string[] {
  const presence = presenceOf(store)
  const agent = presence.agents.value.find((entry) => entry.id === agentId)
  if (!agent) return []
  const label = agentDisplayName(agent, presence.ownerName.value)
  const program = agent.agent ?? agent.name
  const others = [
    ...presence.agents.value.filter((entry) => entry.id !== agentId),
    ...presence.peers.value.flatMap((peer) => peer.agents)
  ]
  const shared = others.some((entry) => (entry.agent ?? entry.name.split(' · ')[0]) === program)
  return shared || program === label ? [label] : [label, program]
}

/** Comments in `store` that mention `names`, oldest first; `author` is how the agent signs. */
export function mentionsOf(
  store: EditorStore,
  names: readonly string[],
  author: string,
  options: { includeResolved?: boolean; includeAnswered?: boolean } = {}
): AgentMention[] {
  if (names.length === 0) return []
  const found: AgentMention[] = []
  for (const thread of readComments(store.graph)) {
    if (thread.deleted || (thread.resolved && !options.includeResolved)) continue
    const replies = liveReplies(thread)
    const messages = [
      { id: null, author: thread.author, text: thread.text, at: thread.createdAt },
      ...replies.map((reply) => ({
        id: reply.id,
        author: reply.author,
        text: reply.text,
        at: reply.createdAt
      }))
    ]
    messages.forEach((message, index) => {
      if (message.author === author || !mentions(message.text, names)) return
      const answered = messages.slice(index + 1).some((later) => later.author === author)
      if (answered && !options.includeAnswered) return
      const layer = thread.nodeId ? store.graph.getNode(thread.nodeId) : undefined
      found.push({
        thread_id: thread.id,
        reply_id: message.id,
        author: message.author,
        text: message.text,
        at: message.at,
        layer: thread.nodeId
          ? { id: thread.nodeId, name: layer?.name ?? thread.nodeName ?? null }
          : null,
        page: {
          id: thread.pageId,
          name: store.graph.getNode(thread.pageId)?.name ?? thread.pageName ?? null
        },
        resolved: thread.resolved,
        answered
      })
    })
  }
  return found.toSorted((a, b) => a.at.localeCompare(b.at))
}
