/**
 * Forevector: one side of a diff (base, main or branch) with the lookups the diff makes of it:
 * fields with their defaults, names, pages, top-level frames, paths and paint order.
 */
import { encodedEqual, entryOf } from '../codec'
import type { NameLookup } from '../labels'
import { encodedDefault } from '../snapshot'
import type { DocSnapshot, EncodedValue, SnapshotNode } from '../types'

/** A field of a snapshot layer, its type's default when not stored. */
export function fieldOf(node: SnapshotNode | undefined, key: string): EncodedValue | undefined {
  if (!node) return undefined
  return Object.hasOwn(node.fields, key) ? node.fields[key] : encodedDefault(node.type, key)
}

/** Whether a field holds a value of its own, not its type's default. */
export function isSetField(node: SnapshotNode | undefined, key: string): boolean {
  return node !== undefined && Object.hasOwn(node.fields, key)
}

/** The fields that differ between two states of one layer (`type` when its type changed). */
export function changedFields(a: SnapshotNode, b: SnapshotNode): string[] {
  const keys: string[] = []
  if (a.type !== b.type) keys.push('type')
  for (const key in a.fields) {
    if (!encodedEqual(a.fields[key], fieldOf(b, key))) keys.push(key)
  }
  for (const key in b.fields) {
    if (!Object.hasOwn(a.fields, key) && !encodedEqual(fieldOf(a, key), b.fields[key]))
      keys.push(key)
  }
  return keys
}

function stringField(node: SnapshotNode | undefined, key: string): string | null {
  const value = fieldOf(node, key)
  return typeof value === 'string' ? value : null
}

export class Side {
  private readonly frames = new Map<string, string | null>()
  private readonly paths = new Map<string, string[]>()
  private preorder: Map<string, number> | null = null
  readonly names: NameLookup

  constructor(readonly snap: DocSnapshot) {
    this.names = {
      variable: (id) => entryOf(snap.variables, id)?.name ?? null,
      style: (id) => entryOf(snap.styles, id)?.name ?? null,
      node: (id) => this.name(id),
      mode: (id) => {
        for (const collection of Object.values(snap.collections)) {
          const mode = collection.modes.find((item) => item.modeId === id)
          if (mode) return mode.name
        }
        return null
      }
    }
  }

  node(id: string | null | undefined): SnapshotNode | undefined {
    return entryOf(this.snap.nodes, id)
  }

  name(id: string): string | null {
    return stringField(this.node(id), 'name')
  }

  /** Whether `id` is a page: a `CANVAS` right under the root. */
  isPage(id: string | null | undefined): boolean {
    const node = this.node(id)
    return node?.type === 'CANVAS' && node.parentId === this.snap.rootId
  }

  isInternalPage(id: string | null): boolean {
    return fieldOf(this.node(id), 'internalOnly') === true
  }

  /** Whether the layer sits right on a page, where its position is canvas arrangement. */
  isTopLevel(node: SnapshotNode): boolean {
    return this.isPage(node.parentId)
  }

  /** The layer and its ancestors, nearest first, stopping on a cycle. */
  *lineage(id: string): Generator<SnapshotNode> {
    let node = this.node(id)
    const seen = new Set<string>()
    while (node && !seen.has(node.id)) {
      seen.add(node.id)
      yield node
      node = this.node(node.parentId)
    }
  }

  /**
   * The top-level frame or section `id` sits in, itself when it sits right on a page; null for
   * pages, the root, and layers on internal pages (styles and the like).
   */
  frameOf(id: string): string | null {
    const cached = this.frames.get(id)
    if (cached !== undefined) return cached
    let frame: string | null = null
    for (const node of this.lineage(id)) {
      if (this.isPage(node.parentId)) {
        frame = this.isInternalPage(node.parentId) ? null : node.id
        break
      }
    }
    this.frames.set(id, frame)
    return frame
  }

  /** Page / frame / … / layer, by name. */
  pathOf(id: string): string[] {
    const cached = this.paths.get(id)
    if (cached) return cached
    // A parent cycle in bad data reads as a path that stops where it loops.
    this.paths.set(id, [])
    const node = this.node(id)
    let path: string[]
    if (!node || node.id === this.snap.rootId) path = []
    else {
      const parent = node.parentId && node.parentId !== this.snap.rootId ? node.parentId : null
      path = [...(parent ? this.pathOf(parent) : []), this.name(id) ?? '']
    }
    this.paths.set(id, path)
    return path
  }

  /** The nearest ancestor (not itself) of `type`. */
  ancestorOfType(id: string, type: SnapshotNode['type']): SnapshotNode | undefined {
    let first = true
    for (const node of this.lineage(id)) {
      if (!first && node.type === type) return node
      first = false
    }
    return undefined
  }

  /** Each layer's place in a depth-first walk of the document, for listing changes in order. */
  order(id: string): number | undefined {
    if (!this.preorder) {
      const order = new Map<string, number>()
      const stack = [this.snap.rootId]
      for (let id = stack.pop(); id !== undefined; id = stack.pop()) {
        if (order.has(id)) continue
        order.set(id, order.size)
        const node = entryOf(this.snap.nodes, id)
        if (!node) continue
        for (let i = node.childIds.length - 1; i >= 0; i--) stack.push(node.childIds[i])
      }
      this.preorder = order
    }
    return this.preorder.get(id)
  }

  pageIndex(pageId: string | null): number {
    return pageId ? this.snap.pageIds.indexOf(pageId) : -1
  }
}
