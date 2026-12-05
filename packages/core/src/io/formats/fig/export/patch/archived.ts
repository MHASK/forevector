import { isEqual } from 'es-toolkit/predicate'

import { figCheckpointRecords } from '@onnich/fig'
import type { SceneGraph, SceneNode } from '@onnich/scene-graph'

import type { FigArchiveAccess } from '#core/kiwi/fig/session/archive/access'
import { archiveBaseline, type ArchiveChangeSummary } from '#core/kiwi/fig/session/archive/changes'
import {
  isReaderPagePending,
  populateFigPage,
  readerCheckpoint
} from '#core/kiwi/fig/session/document-state'

/** The layer each archive record became, by record GUID, and the record each such layer is. */
export interface ArchiveRecords {
  byGuid: ReadonlyMap<string, string>
  byNode: ReadonlyMap<string, string>
  /** Records a component loop repair left out, which have no layer to keep them. */
  dropped: readonly string[]
  /**
   * The main components the reader built, by record GUID, with the layer each became,
   * read with the records: each read of the reader's checkpoint copies all of it.
   */
  componentIds: ReadonlyArray<readonly [string, string]>
  /** Kept main components that instances on pages not loaded yet still use. */
  keptUsedUnloaded?: ReadonlySet<string>
}

export function archiveRecords(graph: SceneGraph): ArchiveRecords | null {
  const checkpoint = readerCheckpoint(graph)
  if (!checkpoint) return null
  const byGuid = figCheckpointRecords(checkpoint)
  return {
    byGuid,
    byNode: new Map([...byGuid].map(([guid, nodeId]) => [nodeId, guid])),
    dropped: checkpoint.droppedRecordIds ?? [],
    componentIds: checkpoint.componentIds
  }
}

/** The component definition a record sits in, if any. */
export function enclosingComponent(graph: SceneGraph, id: string): SceneNode | undefined {
  for (let node = graph.getNode(id); node;) {
    if (node.type === 'COMPONENT') return node
    if (node.type === 'CANVAS') return undefined
    node = node.parentId ? graph.getNode(node.parentId) : undefined
  }
  return undefined
}

/**
 * What a main component's own layer has that its instances do not take from it
 * (`INSTANCE_SYNC_PROPS`): where it sits and its name. Its order key is in `source`, with the
 * fields edits marked, which say nothing of the values.
 */
const COMPONENT_PLACEMENT_FIELDS: ReadonlySet<string> = new Set(['x', 'y', 'parentId', 'name'])

/** Whether a main component's own edit, from `before`, reaches its instances. */
function reachesInstances(component: SceneNode, before: SceneNode | undefined): boolean {
  if (!before) return true
  const keys = new Set([...Object.keys(before), ...Object.keys(component)])
  for (const key of keys) {
    if (COMPONENT_PLACEMENT_FIELDS.has(key)) continue
    const was = before[key as keyof SceneNode]
    const now = component[key as keyof SceneNode]
    if (key === 'source') {
      const own = { orderKey: null, editedFields: [] }
      if (!isEqual({ ...before.source, ...own }, { ...component.source, ...own })) return true
    } else if (was !== now && !isEqual(was, now)) {
      return true
    }
  }
  return false
}

/** Components holding edited layers, by archive GUID, for finding the pages that use them. */
function editedComponents(
  graph: SceneGraph,
  changes: ArchiveChangeSummary,
  archived: ArchiveRecords
): string[] {
  const components = new Set<string>()
  const before = archiveBaseline(graph)?.before
  for (const id of changes.touched) {
    const component = enclosingComponent(graph, id)
    // A component moved or renamed leaves its instances as they are.
    if (component?.id === id && !reachesInstances(component, before?.get(id))) continue
    const guid = component ? archived.byNode.get(component.id) : undefined
    if (guid) components.add(guid)
  }
  // A main component deleted since it loaded: pages not loaded yet may hold instances of it, and
  // loading them builds it again on the internal page, as Figma keeps it for them.
  for (const [sourceId, layerId] of archived.componentIds) {
    if (!graph.nodes.has(layerId)) components.add(sourceId)
  }
  return [...components]
}

/**
 * Instances on pages not loaded yet still carry the overrides and sizes derived from their
 * components as saved. Loading those pages lets the edits reach them, and their records follow.
 */
export async function loadComponentUsePages(
  graph: SceneGraph,
  archive: FigArchiveAccess,
  changes: ArchiveChangeSummary,
  archived: ArchiveRecords
): Promise<boolean> {
  const components = editedComponents(graph, changes, archived)
  if (components.length === 0) return false
  let loaded = false
  for (const pageGuid of await archive.componentPages(components)) {
    const pageId = archived.byGuid.get(pageGuid)
    if (pageId && isReaderPagePending(graph, pageId))
      loaded = populateFigPage(graph, pageId) || loaded
  }
  return loaded
}
