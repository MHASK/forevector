/**
 * Export (⇧⌘E), as Figma's: every layer in the file that has export settings, each to tick on or
 * off, exported together as one download, a zip when there is more than one file.
 */
import { shallowRef, type ShallowRef } from 'vue'

import type { ExportSetting, SceneGraph } from '@open-pencil/scene-graph'

import type { ExportTargetRequest } from '@/app/document/export/create'
import type { EditorStore } from '@/app/editor/active-store'
import { exportSettingOptions } from '@/app/forevector/export/settings'

export interface BulkExportLayer {
  nodeId: string
  name: string
  pageName: string
  settings: ExportSetting[]
}

const openStates = new WeakMap<EditorStore['state'], ShallowRef<boolean>>()

/**
 * Whether a document's Export dialog is open. Keyed by the document's state, which the shell's
 * active-tab store and a tab's own store share, so the shortcut and the dialog meet.
 */
export function bulkExportOpen(store: Pick<EditorStore, 'state'>): ShallowRef<boolean> {
  let open = openStates.get(store.state)
  if (!open) {
    open = shallowRef(false)
    openStates.set(store.state, open)
  }
  return open
}

export function openBulkExport(store: Pick<EditorStore, 'state'>): void {
  bulkExportOpen(store).value = true
}

/** Every layer with export settings, page by page in the file's order, each page top down. */
export function layersWithExports(graph: SceneGraph): BulkExportLayer[] {
  const layers: BulkExportLayer[] = []
  for (const page of graph.getPages()) {
    const stack = [...page.childIds].reverse()
    while (stack.length > 0) {
      const id = stack.pop()
      const node = id ? graph.getNode(id) : undefined
      if (!node) continue
      if (node.exportSettings.length > 0) {
        layers.push({
          nodeId: node.id,
          name: node.name,
          pageName: page.name,
          settings: node.exportSettings
        })
      }
      for (let i = node.childIds.length - 1; i >= 0; i--) stack.push(node.childIds[i])
    }
  }
  return layers
}

/** The files the ticked layers make: one per export setting. */
export function bulkExportFileCount(
  layers: readonly BulkExportLayer[],
  ticked: ReadonlySet<string>
): number {
  return layers.reduce(
    (total, layer) => total + (ticked.has(layer.nodeId) ? layer.settings.length : 0),
    0
  )
}

/** What exporting the ticked layers renders, in the list's order. */
export function bulkExportRequests(
  graph: SceneGraph,
  layers: readonly BulkExportLayer[],
  ticked: ReadonlySet<string>
): ExportTargetRequest[] {
  return layers.flatMap((layer) => {
    if (!ticked.has(layer.nodeId)) return []
    const node = graph.getNode(layer.nodeId)
    return layer.settings.map((setting) => ({
      target: { scope: 'node', nodeId: layer.nodeId } as const,
      formatId: setting.format,
      options: exportSettingOptions(setting, node)
    }))
  })
}
