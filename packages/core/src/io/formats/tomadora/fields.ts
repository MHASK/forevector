/**
 * Forevector: which of a layer's fields the folder writes, and where. A layer keeps only the
 * fields that differ from a new layer of its type, as the versions engine's snapshots and an undo
 * step's created layer keep them (`storeLayer` in `editor/history/document-change.ts`), so new
 * `SceneNode` fields are covered with no list to keep. Derived caches and raw Figma payloads go to
 * the page's sidecars, which keeps the layer files readable.
 */
import { isEqual } from 'es-toolkit'

import type { NodeType, SceneNode } from '@open-pencil/scene-graph'
import { serializeInstanceOverrideState } from '@open-pencil/scene-graph/instances/overrides'
import { createDefaultNode } from '@open-pencil/scene-graph/node-defaults'

import { compareKeys } from './json'

/** Identity and tree, written as the file's shape, and caches no file keeps. */
const UNSTORED_FIELDS: ReadonlySet<string> = new Set([
  'id',
  'type',
  'parentId',
  'childIds',
  'textPicture'
])

export const OVERRIDES_FIELD = 'instanceOverrides'

/** Layout and text caches, kept in `derived.json`. */
export const DERIVED_FIELDS: ReadonlySet<string> = new Set([
  'derivedLayout',
  'derivedTextGlyphs',
  'derivedTextHeight'
])

/** Raw Figma payloads, kept in `figma.json`. */
export const FIGMA_FIELDS: ReadonlySet<string> = new Set(['source'])

/** The fields a layer opens with, in this order; the rest follow alphabetically. */
const HEAD_FIELDS = [
  'name',
  'visible',
  'locked',
  'x',
  'y',
  'width',
  'height',
  'rotation',
  'opacity'
] as const
const HEAD_RANK = new Map<string, number>(HEAD_FIELDS.map((key, index) => [key, index]))

const defaultsByType = new Map<NodeType, SceneNode>()

/** A new layer of `type`, shared: never written into. */
export function defaultNodeOf(type: NodeType): SceneNode {
  let node = defaultsByType.get(type)
  if (!node) {
    node = createDefaultNode(() => '', type)
    defaultsByType.set(type, node)
  }
  return node
}

function hasOverrides(node: SceneNode): boolean {
  const { self, descendants } = node.instanceOverrides
  return self.size > 0 || descendants.size > 0
}

/**
 * A layer's own fields that differ from a new layer of its type, as runtime values; instance
 * overrides as their serialized entries, which collaboration writes too.
 */
export function storedFieldValues(node: SceneNode): Map<string, unknown> {
  const defaults = defaultNodeOf(node.type)
  const fields = new Map<string, unknown>()
  for (const key of Object.keys(node)) {
    if (UNSTORED_FIELDS.has(key)) continue
    if (key === OVERRIDES_FIELD) {
      if (hasOverrides(node))
        fields.set(key, serializeInstanceOverrideState(node.instanceOverrides))
      continue
    }
    const value: unknown = Reflect.get(node, key)
    if (value === undefined) continue
    const fallback: unknown = Reflect.get(defaults, key)
    if (value === fallback) continue
    if (typeof value === 'object' && value !== null && isEqual(value, fallback)) continue
    fields.set(key, value)
  }
  return fields
}

/** The order a layer's fields print in: the head fields, then alphabetical. */
export function compareFieldKeys(a: string, b: string): number {
  const rankA = HEAD_RANK.get(a)
  const rankB = HEAD_RANK.get(b)
  if (rankA !== undefined || rankB !== undefined) {
    return (rankA ?? HEAD_FIELDS.length) - (rankB ?? HEAD_FIELDS.length)
  }
  return compareKeys(a, b)
}

export const SOURCE_FIELD = 'source'

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** The keys of `value` that differ from `fallback`'s. */
function sparse(value: Record<string, unknown>, fallback: object): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  for (const [key, item] of Object.entries(value)) {
    if (!isEqual(item, Reflect.get(fallback, key))) out[key] = item
  }
  return out
}

/**
 * A layer's import metadata with only what differs from a new layer's, its Figma payload alike,
 * so `figma.json` holds what an import carried rather than every empty list.
 */
export function sparseSource(type: NodeType, source: unknown): unknown {
  if (!isRecord(source)) return source
  const fallback = defaultNodeOf(type).source
  const out = sparse(source, fallback)
  if (isRecord(out.fig)) out.fig = sparse(out.fig, fallback.fig)
  return out
}

/** The whole import metadata `sparseSource` wrote, filled in from a new layer's. */
export function fullSource(type: NodeType, source: unknown): unknown {
  if (!isRecord(source)) return source
  const fallback = defaultNodeOf(type).source
  const fig = isRecord(source.fig) ? { ...fallback.fig, ...source.fig } : fallback.fig
  return { ...fallback, ...source, fig }
}
