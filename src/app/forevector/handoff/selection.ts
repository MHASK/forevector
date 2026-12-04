/**
 * Forevector: the approval the status menu and Dev Mode show for the selection: who marked the one
 * selected layer Ready for dev and when, and whether it changed since.
 */
import type { ComputedRef } from 'vue'

import type { SceneGraph } from '@open-pencil/scene-graph'
import { useSceneComputed } from '@open-pencil/vue/internal/scene-computed'

import { useEditorStore } from '@/app/editor/active-store'

import { CHANGED_STATE_ID, isHandoffState, readHandoff, type HandoffRecord } from './record'

export interface SelectedHandoff {
  readonly id: string
  readonly name: string
  readonly changed: boolean
  readonly record: HandoffRecord
}

/** The approval of the one selected layer, or null when it keeps none or more are selected. */
export function selectedHandoff(
  graph: SceneGraph,
  selectedIds: ReadonlySet<string>
): SelectedHandoff | null {
  if (selectedIds.size !== 1) return null
  const [id] = selectedIds
  const node = graph.getNode(id)
  const record = readHandoff(node)
  if (!node || !record || !isHandoffState(node.status)) return null
  return { id: node.id, name: node.name, changed: node.status === CHANGED_STATE_ID, record }
}

export function useSelectedHandoff(): ComputedRef<SelectedHandoff | null> {
  const store = useEditorStore()
  return useSceneComputed(() => selectedHandoff(store.graph, store.state.selectedIds))
}
