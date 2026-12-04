/**
 * Forevector: whose agent an agent is, in the words everyone in a room sees: "Claude Code · Mo",
 * the program and the person who runs it. Each person's app publishes its agents with the name
 * already put together, and with `agent` and `owner` apart for whoever styles the two parts
 * (`src/app/collab/local-awareness.ts`); outside a room an agent goes by its name alone.
 */
import { MAX_NAME_LENGTH } from '@/app/presence/schema'
import type { AgentPresence } from '@/app/presence/types'

/** Between an agent's name and its owner's. */
export const OWNER_SEPARATOR = ' · '

/** "Claude Code · Mo", cut to the length presence carries; the name alone without an owner. */
export function agentLabel(name: string, owner: string | null | undefined): string {
  const person = owner?.trim()
  if (!person) return name
  const label = `${name}${OWNER_SEPARATOR}${person}`
  if (label.length <= MAX_NAME_LENGTH) return label
  const room = MAX_NAME_LENGTH - name.length - OWNER_SEPARATOR.length - 1
  return room > 0 ? `${name}${OWNER_SEPARATOR}${person.slice(0, room)}…` : name
}

/**
 * The name an agent shows as. A peer's agent published by this build carries its owner and its
 * name already reads "Claude Code · Mo"; one from an older build is put together with the peer's
 * name. Ours is put together with our name in the room, `owner`, and alone outside one.
 */
export function agentDisplayName(agent: AgentPresence, owner: string | null | undefined): string {
  if (agent.owner) return agent.name
  return agentLabel(agent.name, owner)
}

/** Our agents as the room hears them: each named with its owner, who is `owner`. */
export function publishedAgents(agents: readonly AgentPresence[], owner: string): AgentPresence[] {
  return agents.map((agent) => ({
    ...agent,
    name: agentLabel(agent.name, owner),
    agent: agent.agent ?? agent.name,
    owner
  }))
}
