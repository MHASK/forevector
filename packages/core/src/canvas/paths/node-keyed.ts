import { ResourceCache, type ResourceCacheOptions } from '#core/cache/resource'

/** The node a key `<nodeId>|…` belongs to; null for a key of no node. */
function nodeOf(key: string): string | null {
  const bar = key.indexOf('|')
  return bar === -1 ? null : key.slice(0, bar)
}

/**
 * A cache whose keys `<nodeId>|…` are indexed by node, so a node's entries are deleted
 * without reading every key. A resize moved hundreds of layers each frame, and deleting each
 * one's stroke outlines read the whole cache, most of a frame on a large page.
 */
export class NodeKeyedCache<V> extends ResourceCache<string, V> {
  private readonly byNode: Map<string, Set<string>>

  constructor(options: ResourceCacheOptions<string, V>) {
    const byNode = new Map<string, Set<string>>()
    super({
      ...options,
      dispose: (value, key, reason) => {
        // A replaced value leaves its key in the cache.
        if (reason !== 'replace') {
          const nodeId = nodeOf(key)
          const keys = nodeId === null ? undefined : byNode.get(nodeId)
          keys?.delete(key)
          if (nodeId !== null && keys?.size === 0) byNode.delete(nodeId)
        }
        options.dispose?.(value, key, reason)
      }
    })
    this.byNode = byNode
  }

  override set(key: string, value: V): boolean {
    const stored = super.set(key, value)
    const nodeId = nodeOf(key)
    if (stored && nodeId !== null) {
      let keys = this.byNode.get(nodeId)
      if (!keys) this.byNode.set(nodeId, (keys = new Set()))
      keys.add(key)
    }
    return stored
  }

  /** Deletes every entry keyed `<nodeId>|…`. */
  deleteNode(nodeId: string): void {
    const keys = this.byNode.get(nodeId)
    if (!keys) return
    this.byNode.delete(nodeId)
    for (const key of keys) this.delete(key)
  }
}
