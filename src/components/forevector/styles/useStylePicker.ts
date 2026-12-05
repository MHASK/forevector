import { computed } from 'vue'

import type { SharedStyleKind } from '@onnich/scene-graph'
import { MIXED, useNodeProps } from '@onnich/vue/controls/node-props'
import { useSharedStyleBinding } from '@onnich/vue/controls/shared-style'
import { equalComputed } from '@onnich/vue/internal/scene-computed'

import { useEditorStore } from '@/app/editor/active-store'
import { splitStyleName, styleSwatch } from '@/app/forevector/styles'

/** A picker row, as `AppPicker` takes one. */
interface PickerItem {
  value: string
  label: string
  group?: string
}

export interface PickerStyle {
  id: string
  name: string
  swatch: string | null
}

/**
 * A style picker's state for the selection: the file's styles of `kind` in the Local styles
 * list's order, foldered by name, then the styles of its libraries; the style the selection uses;
 * and applying, detaching or making one from the selection, as Figma's picker does.
 */
export function useStylePicker(kind: SharedStyleKind) {
  const store = useEditorStore()
  const { nodes } = useNodeProps()
  const binding = useSharedStyleBinding(kind)
  const { active, styleId, libraryStyles } = binding

  // Kept while they are the same, so the picker draws again only as the styles change.
  const local = equalComputed<PickerStyle[]>(() => {
    void store.state.sceneVersion
    return store.listSharedStyles(kind).map((style) => ({
      id: style.id,
      name: style.name,
      swatch:
        kind === 'fill' || kind === 'stroke' ? styleSwatch(store.graph.getNode(style.nodeId)) : null
    }))
  })
  const localById = computed(() => new Map(local.value.map((style) => [style.id, style])))
  const libraryIds = computed(() => new Set(libraryStyles.value.map((style) => style.id)))

  const hasStyle = computed(() => styleId.value !== null)
  const mixed = computed(() => styleId.value === MIXED)
  /** The local style every selected layer uses, if they share one the file holds. */
  const applied = computed(() =>
    typeof styleId.value === 'string' ? (localById.value.get(styleId.value) ?? null) : null
  )
  /** The ID of a style the selection uses that the file no longer holds. */
  const missingId = computed(() =>
    typeof styleId.value === 'string' && !applied.value ? styleId.value : null
  )

  const items = equalComputed<PickerItem[]>(() => [
    ...local.value.map((style) => {
      const { folder, leaf } = splitStyleName(style.name)
      return { value: style.id, label: leaf, group: folder || undefined }
    }),
    // A library's styles the file does not hold yet follow its own, grouped by library.
    ...libraryStyles.value.map((style) => ({
      value: style.id,
      label: style.name,
      group: style.libraryName
    }))
  ])

  function isLocal(id: string): boolean {
    return localById.value.has(id)
  }

  function select(id: string) {
    if (libraryIds.value.has(id)) binding.bindLibrary(id)
    else binding.bind(id)
  }

  /** Makes a style from the first selected layer's value and gives it to every selected one. */
  function create(name: string, description: string): string | null {
    const targets = nodes.value.map((node) => node.id)
    return store.createSharedStyle(kind, {
      name,
      description,
      from: targets[0],
      applyTo: targets
    })
  }

  return {
    active,
    styleId,
    hasStyle,
    mixed,
    applied,
    missingId,
    local,
    items,
    nodes,
    isLocal,
    swatchOf: (id: string) => localById.value.get(id)?.swatch ?? null,
    select,
    detach: binding.unbind,
    create
  }
}

export type StylePickerState = ReturnType<typeof useStylePicker>
