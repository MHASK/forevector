import { ACP_AGENTS } from '@open-pencil/core/constants'

import type { EditorStore } from '@/app/editor/active-store'
import { presenceOf } from '@/app/presence/registry'

/**
 * Forevector: what an agent outside the app goes by on the canvas, as a teammate goes by their
 * name: its program's, such as "Claude Code" for the client that says it is `claude-code`, or
 * "Codex" for `codex-mcp-client`. A second session of the same program counts on, "Codex 2"; a
 * program not known here keeps its callsign (null).
 */
export function outsideAgentName(
  client: string | undefined,
  taken: ReadonlySet<string>
): string | null {
  const id = client?.trim().toLowerCase()
  if (!id) return null
  const agent = ACP_AGENTS.find((entry) => id === entry.id || id.startsWith(`${entry.id}-`))
  if (!agent) return null
  for (let count = 1; count < 100; count++) {
    const name = count === 1 ? agent.name : `${agent.name} ${count}`
    if (!taken.has(name)) return name
  }
  return null
}

/** The names agents in `store`'s room go by now, but the one `except` names. */
export function agentNamesIn(store: EditorStore, except: string): Set<string> {
  const presence = presenceOf(store)
  return new Set([
    ...presence.agents.value.filter((agent) => agent.id !== except).map((agent) => agent.name),
    ...presence.peers.value.flatMap((peer) => peer.agents.map((agent) => agent.name))
  ])
}
