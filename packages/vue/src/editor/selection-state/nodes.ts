import { tryOnScopeDispose, watchImmediate } from '@vueuse/core'
import { computed, effectScope, shallowReactive, shallowRef, toRaw } from 'vue'
import type { ComputedRef, Ref } from 'vue'

import type { Editor } from '@open-pencil/core'
import type { SceneNode } from '@open-pencil/scene-graph'

import { useEditor } from '#vue/editor/context'
import { useRetainedActivity } from '#vue/lifecycle/retention/context'

export interface SelectedNodeState {
  nodes: ComputedRef<SceneNode[]>
  node: ComputedRef<SceneNode | null>
  dispose: () => void
}

/**
 * The selected layers as the panel shows them: text has the style of its first character, or of
 * its selected characters while it is edited, which the panel then edits.
 */
export function selectedNodesAsShown(editor: Editor): SceneNode[] {
  if (editor.state.editingTextId) void editor.state.textSelectionVersion
  return editor.getSelectedNodes().map((node) => {
    const style = editor.getTextSelectionStyle(node)
    return style ? { ...node, ...style } : node
  })
}

/** Selected-node copies with property-level preview tracking; never proxies the graph. */
export function createSelectedNodeState(
  editor: Editor,
  active?: Readonly<Ref<boolean>>
): SelectedNodeState {
  const revision = shallowRef(0)
  /**
   * Forevector: previews of the selected layers waiting for the next frame. A gesture previews
   * layers far more often than a frame shows them, every layer it moves among them, and the panel
   * took most of each move updating for each.
   */
  let pendingPreviews: Map<string, Partial<SceneNode>> | null = null
  const refresh = () => {
    pendingPreviews = null
    revision.value++
  }
  const refreshSelected = (id: string) => {
    if (editor.state.selectedIds.has(id)) refresh()
  }
  const nodes = computed<SceneNode[]>((previous) => {
    if (active?.value === false && previous) return previous
    void revision.value
    void editor.state.sceneVersion
    void editor.state.currentPageId
    return selectedNodesAsShown(editor).map((node) => shallowReactive(structuredClone(node)))
  })
  const byId = computed(() => new Map(nodes.value.map((node) => [node.id, node])))
  const node = computed(() => (nodes.value.length === 1 ? nodes.value[0] : null))

  function showPreview(id: string, changes: Partial<SceneNode>) {
    const selected = byId.value.get(id)
    if (selected) Object.assign(selected, structuredClone(changes))
  }

  function showPendingPreviews() {
    const pending = pendingPreviews
    pendingPreviews = null
    if (pending) for (const [id, changes] of pending) showPreview(id, changes)
  }

  function updatePreview(id: string, changes: Partial<SceneNode>) {
    // Forevector: read without tracking, as this runs for every layer a gesture moves.
    if (!toRaw(editor.state.selectedIds).has(id)) return
    if (typeof requestAnimationFrame !== 'function') {
      showPreview(id, changes)
      return
    }
    if (!pendingPreviews) {
      pendingPreviews = new Map()
      requestAnimationFrame(showPendingPreviews)
    }
    pendingPreviews.set(id, { ...pendingPreviews.get(id), ...changes })
  }

  const dispose = watchImmediate(
    () => active?.value ?? true,
    (enabled, _previous, onCleanup) => {
      if (!enabled) return
      refresh()
      onCleanup(editor.onEditorEvent('node:previewUpdated', updatePreview))
      onCleanup(editor.onEditorEvent('node:updated', refreshSelected))
      onCleanup(editor.onEditorEvent('selection:changed', refresh))
      onCleanup(editor.onEditorEvent('graph:replaced', refresh))
      onCleanup(editor.onEditorEvent('page:changed', refresh))
      onCleanup(editor.onEditorEvent('node:created', refresh))
      onCleanup(editor.onEditorEvent('node:deleted', refresh))
      onCleanup(editor.onEditorEvent('node:reparented', refresh))
      onCleanup(editor.onEditorEvent('node:reordered', refresh))
    },
    { flush: 'sync' }
  )
  return { nodes, node, dispose }
}

interface SharedSelectedNodeState {
  state: SelectedNodeState
  users: number
}

/**
 * Forevector: one state per editor and retained panel, shared by every control that reads the
 * selected layers. Each control kept its own, so a selection copied the selected layers once per
 * control, and a resize of six layers updated sixty copies of each every frame.
 */
const sharedStates = new WeakMap<
  Editor,
  Map<Readonly<Ref<boolean>> | null, SharedSelectedNodeState>
>()

export function useSelectedNodeState(editor = useEditor()): SelectedNodeState {
  const active = useRetainedActivity() ?? null
  let byActivity = sharedStates.get(editor)
  if (!byActivity) {
    byActivity = new Map()
    sharedStates.set(editor, byActivity)
  }
  let shared = byActivity.get(active)
  if (!shared) {
    // Its own scope, so the control that made it may unmount while others read it.
    const scope = effectScope(true)
    const state = expectState(scope.run(() => createSelectedNodeState(editor, active ?? undefined)))
    const dispose = () => {
      state.dispose()
      scope.stop()
    }
    shared = { state: { ...state, dispose }, users: 0 }
    byActivity.set(active, shared)
  }
  const entry = shared
  const states = byActivity
  entry.users++
  let released = false
  const release = () => {
    if (released) return
    released = true
    if (--entry.users > 0) return
    entry.state.dispose()
    if (states.get(active) === entry) states.delete(active)
  }
  tryOnScopeDispose(release)
  return { nodes: entry.state.nodes, node: entry.state.node, dispose: release }
}

function expectState(state: SelectedNodeState | undefined): SelectedNodeState {
  if (!state) throw new Error('Selected node state requires an active scope')
  return state
}
