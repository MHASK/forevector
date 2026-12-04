import type { ComputedRef } from 'vue'

import { useNodeProps } from '@open-pencil/vue/controls/node-props'
import { useSceneComputed } from '@open-pencil/vue/internal/scene-computed'

import {
  layoutPlace,
  selectionLayoutRows,
  type LayoutRows
} from '@/app/forevector/design/layout-rows'

/** The Layout rows for the panel's selection, kept current as the layers or their parents change. */
export function useLayoutRows(): ComputedRef<LayoutRows | null> {
  const { store, nodes } = useNodeProps()
  return useSceneComputed(() =>
    selectionLayoutRows(nodes.value.map((node) => layoutPlace(store.graph, node)))
  )
}
