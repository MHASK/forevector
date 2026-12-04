/**
 * Forevector: the script layer the Code panel shows, followed as the canvas changes, since a run
 * by a teammate or an agent changes the record too.
 */
import { computed, type ComputedRef } from 'vue'

import { resolveEditorProfile } from '@open-pencil/core'

import type { EditorStore } from '@/app/editor/active-store'

import { scriptLayerOf, type ScriptLayer } from './model'

/** The id of the one selected layer when it is a script layer, else null. */
export function useSelectedScriptLayer(store: EditorStore): ComputedRef<string | null> {
  return computed(() => {
    void store.state.sceneVersion
    const ids = [...store.state.selectedIds]
    const [id] = ids
    return ids.length === 1 && id && scriptLayerOf(store.graph, id) ? id : null
  })
}

/** The script of the frame `frameId` gives, and whether this tab may change and run it. */
export function useScriptLayer(
  store: EditorStore,
  frameId: () => string
): {
  script: ComputedRef<ScriptLayer | null>
  editable: ComputedRef<boolean>
} {
  const script = computed(() => {
    void store.state.sceneVersion
    return scriptLayerOf(store.graph, frameId())?.script ?? null
  })
  const editable = computed(
    () => resolveEditorProfile(store.state).edits && !store.state.hostRestrictions.readOnly
  )
  return { script, editable }
}
