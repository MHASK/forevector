import { isEqual } from 'es-toolkit'

import type { YFields } from '../records'
import { PARENTS_FIELD, readCounter } from '../shared-tree/fields'
import type { OverlayEdits } from './fields'

/** Separates a layer's ID from its field in an entry's key. */
export const KEY_SEPARATOR = '\u001f'

/** The layer a key of the room's edits is about: the key itself where it names only a layer. */
export function overlayLayerOf(key: string): string {
  return key.split(KEY_SEPARATOR, 1)[0]
}

interface LayerEntries {
  fields: Map<string, unknown>
  parents: Map<string, number>
}

/** A layer's entries in a protocol 2 room, read and written as one map's fields. */
export type OverlayLayer = YFields & {
  entries(): IterableIterator<[string, unknown]>
}

/**
 * The layers of a protocol 2 room's flat `edits2` map (`overlay/fields.ts`), indexed
 * by layer, with each layer's entries readable and writable as one map, as the layer codec and
 * protocol 1's records expect.
 */
export class OverlayLayers {
  private readonly index = new Map<string, LayerEntries>()

  constructor(private readonly edits: OverlayEdits) {
    for (const [key, value] of edits.entries()) this.note(key, value)
  }

  /** Takes a change to one entry into the index; returns the layer it belongs to. */
  note(key: string, value: unknown): string | undefined {
    const parts = key.split(KEY_SEPARATOR)
    const [id, field] = parts
    const parentId = parts.length > 2 ? parts[2] : null
    if (!id || !field) return undefined
    let entries = this.index.get(id)
    if (value === undefined) {
      if (!entries) return id
      if (field === PARENTS_FIELD && parentId !== null) entries.parents.delete(parentId)
      else entries.fields.delete(field)
      if (entries.fields.size === 0 && entries.parents.size === 0) this.index.delete(id)
      return id
    }
    if (!entries) {
      entries = { fields: new Map(), parents: new Map() }
      this.index.set(id, entries)
    }
    if (field === PARENTS_FIELD && parentId !== null) {
      const counter = readCounter(value)
      if (counter !== undefined) entries.parents.set(parentId, counter)
    } else {
      entries.fields.set(field, value)
    }
    return id
  }

  has(id: string): boolean {
    return this.index.has(id)
  }

  ids(): string[] {
    return [...this.index.keys()]
  }

  get size(): number {
    return this.index.size
  }

  get(id: string, field: string): unknown {
    return this.index.get(id)?.fields.get(field)
  }

  /** The parents the room recorded for a layer, with their move counters. */
  parentsOf(id: string): ReadonlyMap<string, number> {
    return this.index.get(id)?.parents ?? new Map()
  }

  setParent(id: string, parentId: string, counter: number): void {
    if (this.parentsOf(id).get(parentId) === counter) return
    const key = [id, PARENTS_FIELD, parentId].join(KEY_SEPARATOR)
    this.edits.set(key, counter)
    this.note(key, counter)
  }

  /** Removes every entry of a layer. */
  deleteLayer(id: string): void {
    const entries = this.index.get(id)
    if (!entries) return
    // Copied first: deleting an entry changes the index being read.
    for (const field of Array.from(entries.fields.keys())) this.layer(id).delete(field)
    for (const parentId of Array.from(entries.parents.keys())) {
      const key = [id, PARENTS_FIELD, parentId].join(KEY_SEPARATOR)
      this.edits.delete(key)
      this.note(key, undefined)
    }
  }

  /** One layer's field entries, as a map of its own. */
  layer(id: string): OverlayLayer {
    const fieldKey = (field: string) => `${id}${KEY_SEPARATOR}${field}`
    const fields = () => this.index.get(id)?.fields ?? new Map<string, unknown>()
    return {
      get: (field) => fields().get(field),
      has: (field) => fields().has(field),
      keys: () => [...fields().keys()][Symbol.iterator](),
      entries: () => [...fields().entries()][Symbol.iterator](),
      set: <T>(field: string, value: T): T => {
        if (!isEqual(fields().get(field), value)) {
          this.edits.set(fieldKey(field), value)
          this.note(fieldKey(field), value)
        }
        return value
      },
      delete: (field) => {
        if (!fields().has(field)) return
        this.edits.delete(fieldKey(field))
        this.note(fieldKey(field), undefined)
      }
    }
  }
}
