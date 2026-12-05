import type { SceneGraph, SceneNode } from '@onnich/scene-graph'

/**
 * A document's changes as the GPU scene takes them (`FieldChanges`): each changed layer's
 * changed fields, merged until taken. Children added, removed, moved or reordered count as a
 * change of the parent's `childIds`, and a layer added or moved, of its `parentId`. A
 * collaborator's batch is taken whole (`nodes:updated`), not layer by layer.
 */
export class ChangeCollector {
  private fields = new Map<string, Set<string>>()
  private readonly stops: Array<() => void>

  constructor(graph: SceneGraph) {
    const touch = (id: string, key: string) => this.add(id, [key])
    const fields = (id: string, changes: Partial<SceneNode>) => {
      let keys = this.fields.get(id)
      if (!keys) this.fields.set(id, (keys = new Set()))
      for (const key of Object.keys(changes)) keys.add(key)
    }
    this.stops = [
      graph.onNodeEvents({
        created: (node) => {
          touch(node.id, 'parentId')
          if (node.parentId) touch(node.parentId, 'childIds')
        },
        updated: (id, changes) => {
          if (!graph.isApplyingPeerChanges) fields(id, changes)
        },
        previewUpdated: fields,
        deleted: (_id, parentId) => {
          if (parentId) touch(parentId, 'childIds')
        },
        reparented: (id, from, to) => {
          touch(id, 'parentId')
          if (from) touch(from, 'childIds')
          touch(to, 'childIds')
        },
        reordered: (_id, parentId, _index, previous) => {
          touch(parentId, 'childIds')
          if (previous && previous !== parentId) touch(previous, 'childIds')
        },
        peerUpdated: (batch) => {
          for (const [id, changes] of batch) fields(id, changes)
        }
      })
    ]
  }

  /** Notes a change the document's events do not carry, as a rotation being previewed. */
  add(id: string, keys: Iterable<string>): void {
    let set = this.fields.get(id)
    if (!set) this.fields.set(id, (set = new Set()))
    for (const key of keys) set.add(key)
  }

  /** The changes since the last take. */
  take(): Map<string, Set<string>> {
    const out = this.fields
    this.fields = new Map()
    return out
  }

  get size(): number {
    return this.fields.size
  }

  dispose(): void {
    for (const stop of this.stops) stop()
    this.fields.clear()
  }
}
