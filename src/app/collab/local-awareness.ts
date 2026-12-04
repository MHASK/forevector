import { watch, type Ref } from 'vue'
import type { Awareness } from 'y-protocols/awareness'

import type { Color } from '@open-pencil/scene-graph/primitives'

import type { EditorStore } from '@/app/editor/active-store'
import { publishedAgents } from '@/app/forevector/teammates/label'
import { presenceOf, setOwnerColor, setOwnerName } from '@/app/presence/registry'

/**
 * Publish our agents to the room while connected; they take our collaborator color. Forevector:
 * and our name, so everyone sees whose agent each is ("Claude Code · Mo", `teammates/label.ts`).
 */
export function publishLocalAgents(
  store: EditorStore,
  getAwareness: () => Awareness | null,
  color: Color,
  name?: Readonly<Ref<string>>
): () => void {
  setOwnerColor(store, color)
  const stop = watch(
    () => [presenceOf(store).agents.value, name?.value ?? null] as const,
    ([agents, owner]) => {
      setOwnerName(store, owner)
      getAwareness()?.setLocalStateField('agents', owner ? publishedAgents(agents, owner) : agents)
    },
    { immediate: true }
  )
  return () => {
    stop()
    setOwnerColor(store, null)
    setOwnerName(store, null)
  }
}
