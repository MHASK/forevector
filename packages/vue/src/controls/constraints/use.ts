import { uniqBy } from 'es-toolkit/array'
import { computed, shallowRef } from 'vue'

import type { ConstraintType } from '@open-pencil/scene-graph'
import {
  constraintLayers,
  isConstraintEligible,
  sharedConstraint
} from '@open-pencil/scene-graph/constraints'
import { FITTED_CONTAINER_TYPES } from '@open-pencil/scene-graph/node-defaults'

import {
  toggleConstraintPin,
  type ConstraintAxis,
  type ConstraintEdge,
  type ConstraintValue
} from '#vue/controls/constraints/model'
import { MIXED, useNodeProps } from '#vue/controls/node-props/use'
import { useEditorEvent } from '#vue/editor/events/use'

export function useConstraints() {
  const { store, nodes, isMulti } = useNodeProps()
  const active = computed(
    () =>
      nodes.value.length > 0 && nodes.value.every((node) => isConstraintEligible(store.graph, node))
  )
  // A group or boolean owns no constraints: it shows and sets those of the layers in it, which the
  // selection does not follow, so an edit to one of them refreshes it here.
  const revision = shallowRef(0)
  const layers = computed(() => {
    void revision.value
    return uniqBy(
      nodes.value.flatMap((node) => constraintLayers(store.graph, node)),
      (layer) => layer.id
    )
  })
  // Forevector: read from the graph, not from `layers`: the selection behind it is rebuilt after
  // every edit, so reading it here cost a copy of the whole selection per edited layer, seconds
  // for an edit to a large selection. A selected layer refreshes with the selection itself.
  function inSelectedGroup(id: string): boolean {
    let parentId = store.graph.getNode(id)?.parentId
    while (parentId) {
      const parent = store.graph.getNode(parentId)
      if (!parent || !FITTED_CONTAINER_TYPES.has(parent.type)) return false
      if (store.state.selectedIds.has(parentId)) return true
      parentId = parent.parentId
    }
    return false
  }
  useEditorEvent('node:updated', (id) => {
    if (inSelectedGroup(id)) revision.value++
  })
  const horizontal = computed<ConstraintValue>(
    () => sharedConstraint(layers.value, 'horizontalConstraint') ?? MIXED
  )
  const vertical = computed<ConstraintValue>(
    () => sharedConstraint(layers.value, 'verticalConstraint') ?? MIXED
  )

  function setAxis(axis: ConstraintAxis, value: ConstraintType) {
    if (!active.value) return
    const key = axis === 'horizontal' ? 'horizontalConstraint' : 'verticalConstraint'
    const targets = layers.value
    // Forevector: the layers are laid out once, not around each in turn.
    const apply = () =>
      store.deferringLayout(() => {
        for (const layer of targets) {
          store.updateNodeWithUndo(layer.id, { [key]: value }, `Change ${axis} constraint`)
        }
      })
    if (targets.length > 1) store.undo.runBatch(`Change ${axis} constraint`, apply)
    else apply()
  }

  function togglePin(axis: ConstraintAxis, edge: ConstraintEdge, additive: boolean) {
    const current = axis === 'horizontal' ? horizontal.value : vertical.value
    setAxis(axis, toggleConstraintPin(current, edge, additive))
  }

  return {
    active,
    isMulti,
    horizontal,
    vertical,
    setAxis,
    togglePin
  }
}
