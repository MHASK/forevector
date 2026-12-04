/**
 * Forevector: who writes in a file's design memory. A person goes by the name they have in the
 * document's room, as their comments do (`src/app/comments/use.ts`), or this device's own name
 * outside one; an agent by the name it shows on the canvas.
 */
import { useCollabIdentity } from '@/app/collab/identity'
import { roomForStore } from '@/app/collab/rooms'
import type { EditorStore } from '@/app/editor/active-store'
import { outsideAgentName } from '@/app/forevector/automation/agent-names'

import type { MemoryAuthor } from './model'

const NAME_MAX = 120

export function personAuthor(store: EditorStore): MemoryAuthor {
  const own = roomForStore(store)?.identity
  const name = (own?.name.value ?? useCollabIdentity().name.value).trim()
  return { name: name.slice(0, NAME_MAX) || 'Someone', kind: 'person' }
}

/**
 * An agent outside the app by the program its client says it is ("Claude Code", "Codex"), else
 * by the client's own name; the app's own agent when there is no client.
 */
export function agentAuthor(client: string | undefined, appAgent: string): MemoryAuthor {
  const name = outsideAgentName(client, new Set()) ?? client?.trim() ?? ''
  return { name: (name || appAgent).slice(0, NAME_MAX), kind: 'agent' }
}
