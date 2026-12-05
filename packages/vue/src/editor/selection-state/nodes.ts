import { tryOnScopeDispose, watchImmediate } from '@vueuse/core'
import { isEqual } from 'es-toolkit'
import { computed, effectScope, shallowReactive, shallowRef, toRaw } from 'vue'
import type { ComputedRef, Ref } from 'vue'

import type { Editor } from '@onnich/core'
import type { SceneNode } from '@onnich/scene-graph'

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

/** Whether `copies` are of the layers `shown`, in that order. */
function copiesOf(
  copies: SceneNode[] | undefined,
  shown: readonly SceneNode[]
): copies is SceneNode[] {
  return copies?.length === shown.length && shown.every((node, i) => copies[i].id === node.id)
}

/**
 * Brings `copy` up to `node` in `keys`, or in every property, writing only those that
 * differ, so only what reads them updates. Each change to the selected layers copied them whole,
 * and every control of the panel drew again for each key typed into a text layer.
 */
function updateCopy(copy: SceneNode, node: SceneNode, keys?: ReadonlySet<string>) {
  const raw = toRaw(copy)
  if (!keys)
    for (const key of Object.keys(raw)) if (!(key in node)) Reflect.deleteProperty(copy, key)
  for (const key of keys ?? Object.keys(node)) {
    const value: unknown = Reflect.get(node, key)
    if (!(key in node)) Reflect.deleteProperty(copy, key)
    else if (!isEqual(Reflect.get(raw, key), value)) Reflect.set(copy, key, structuredClone(value))
  }
}

/**
 * What changed in the selected layers since their copies were brought up to date:
 * the properties each update named, by layer, or anything. A layer changes only by an update
 * that names what it changed, which the canvas draws from too; a move of 1,500 selected layers
 * compared each copy whole.
 */
class ChangedProperties {
  private byNode: Map<string, Set<string>> | null = null

  anything(): void {
    this.byNode = null
  }

  note(id: string, changes: object): void {
    if (!this.byNode) return
    let keys = this.byNode.get(id)
    if (!keys) this.byNode.set(id, (keys = new Set()))
    for (const key of Object.keys(changes)) keys.add(key)
  }

  /** What changed since the last call, null for anything; from now on, nothing has. */
  take(): ReadonlyMap<string, ReadonlySet<string>> | null {
    const taken = this.byNode
    this.byNode = new Map()
    return taken
  }
}

/** Selected-node copies with property-level preview tracking; never proxies the graph. */
export function createSelectedNodeState(
  editor: Editor,
  active?: Readonly<Ref<boolean>>
): SelectedNodeState {
  const revision = shallowRef(0)
  /**
   * Previews of the selected layers waiting for the next frame. A gesture previews
   * layers far more often than a frame shows them, every layer it moves among them, and the panel
   * took most of each move updating for each.
   */
  let pendingPreviews: Map<string, Partial<SceneNode>> | null = null
  const changed = new ChangedProperties()
  const refresh = () => {
    pendingPreviews = null
    changed.anything()
    revision.value++
  }
  const refreshSelected = (id: string, changes: Partial<SceneNode>) => {
    if (!editor.state.selectedIds.has(id)) return
    // Previews still waiting for a frame are read from the layers as they are now.
    for (const [previewed, preview] of pendingPreviews ?? []) changed.note(previewed, preview)
    pendingPreviews = null
    changed.note(id, changes)
    revision.value++
  }
  const nodes = computed<SceneNode[]>((previous) => {
    if (active?.value === false && previous) return previous
    void revision.value
    void editor.state.sceneVersion
    void editor.state.currentPageId
    const shown = selectedNodesAsShown(editor)
    const since = changed.take()
    if (!copiesOf(previous, shown))
      return shown.map((node) => shallowReactive(structuredClone(node)))
    // The same layers keep their copies (`updateCopy`); a text being edited shows the
    // style of its selected characters, which changes with them.
    shown.forEach((node, i) => {
      if (!since || node.id === editor.state.editingTextId) updateCopy(previous[i], node)
      else {
        const keys = since.get(node.id)
        if (keys) updateCopy(previous[i], node, keys)
      }
    })
    return previous
  })
  const byId = computed(() => new Map(nodes.value.map((node) => [node.id, node])))
  // One layer selected is told from the selection, not from copies of every layer in
  // it; reading the one selected layer copied all 1,500 of a large selection.
  const node = computed(() => {
    if (active?.value !== false) {
      void revision.value
      void editor.state.sceneVersion
      if (editor.getSelectedNodes().length !== 1) return null
    }
    return nodes.value.length === 1 ? nodes.value[0] : null
  })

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
    // Read without tracking, as this runs for every layer a gesture moves.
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
      // Other layers get copies of their own; the same ones again keep theirs.
      onCleanup(editor.onEditorEvent('selection:changed', () => revision.value++))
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
 * One state per editor and retained panel, shared by every control that reads the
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
