import type { SceneGraph, SceneNode } from '@open-pencil/scene-graph'
import { embedsLayer, isGeneratedFrame } from '@open-pencil/scene-graph/generated'

import { countTextMatches, includesNeedle, searchNeedle } from './text'

/**
 * Forevector: layer search, as Figma's Find and replace searches a file: layer names and the
 * characters of text layers, kept to kinds of layer if asked, in the order the layers panel lists
 * them. A search walks a page a slice at a time, so a front end can keep a large file responsive
 * while it searches; the CLI's and MCP's `find_nodes` share it.
 */

/** The kinds of layer a search can keep to, as Figma's find filters name them. */
export const LAYER_SEARCH_KINDS = [
  'frame',
  'group',
  'component',
  'instance',
  'text',
  'image',
  'shape',
  'section'
] as const

export type LayerSearchKind = (typeof LAYER_SEARCH_KINDS)[number]

const KIND_OF_TYPE: Partial<Record<SceneNode['type'], LayerSearchKind>> = {
  FRAME: 'frame',
  GROUP: 'group',
  COMPONENT: 'component',
  COMPONENT_SET: 'component',
  INSTANCE: 'instance',
  TEXT: 'text',
  SECTION: 'section',
  RECTANGLE: 'shape',
  ROUNDED_RECTANGLE: 'shape',
  ELLIPSE: 'shape',
  LINE: 'shape',
  STAR: 'shape',
  POLYGON: 'shape',
  VECTOR: 'shape',
  BOOLEAN_OPERATION: 'shape'
}

/** A visible image paint, which makes a shape an image, as the layers panel marks it. */
function showsImage(node: SceneNode): boolean {
  return node.fills.some((paint) => paint.type === 'IMAGE' && paint.visible)
}

/** The kind a layer is searched as, or null for one no filter names, such as a sticky. */
export function layerSearchKind(node: SceneNode): LayerSearchKind | null {
  const kind = KIND_OF_TYPE[node.type] ?? null
  return kind === 'shape' && showsImage(node) ? 'image' : kind
}

export interface LayerSearchQuery {
  /** What to find, without regard to case. Blank finds every layer of `kinds`, or none. */
  text: string
  /** Kinds of layer to keep to; empty or left out keeps every kind. */
  kinds?: readonly LayerSearchKind[]
  /** Whether a text layer's characters are searched beside its name; true when left out. */
  content?: boolean
  /** Whether the layer whose ID is the query matches too, as a pasted ID finds it; false when left out. */
  id?: boolean
}

export interface LayerMatch {
  id: string
  /** Whether the query is in the layer's name. */
  inName: boolean
  /** How many times the query is in a text layer's characters. */
  inText: number
  /** Whether the query is the layer's ID, searched for only when the query asks. */
  inId?: boolean
}

/** Whether a query finds anything at all: it has text, or keeps to some kinds. */
export function isLayerSearchQuery(query: LayerSearchQuery): boolean {
  return searchNeedle(query.text) !== '' || (query.kinds?.length ?? 0) > 0
}

/** How `needle` (from `searchNeedle`) matches one layer of the kinds asked for, if it does. */
function matchLayer(
  node: SceneNode,
  needle: string,
  kinds: ReadonlySet<LayerSearchKind>,
  content: boolean,
  idNeedle: string
): LayerMatch | null {
  if (kinds.size > 0) {
    const kind = layerSearchKind(node)
    if (!kind || !kinds.has(kind)) return null
  }
  if (needle === '') return kinds.size > 0 ? { id: node.id, inName: false, inText: 0 } : null
  const inName = includesNeedle(node.name, needle)
  const inText = content && node.type === 'TEXT' ? countTextMatches(node.text, needle) : 0
  if (idNeedle !== '' && node.id.toLowerCase() === idNeedle)
    return { id: node.id, inName, inText, inId: true }
  return inName || inText > 0 ? { id: node.id, inName, inText } : null
}

/**
 * A layer's children as the layers panel lists them, last to first, so popping them off a stack
 * visits them in its order: an auto layout's in its flow, others front-most first. A generated
 * frame lists only the layers it embeds, and internal layers are never listed.
 */
function pushListedChildren(graph: SceneGraph, parent: SceneNode, stack: string[]): void {
  const inFlow = parent.layoutMode === 'HORIZONTAL' || parent.layoutMode === 'VERTICAL'
  const generated = isGeneratedFrame(parent)
  const ids = parent.childIds
  for (let step = 0; step < ids.length; step++) {
    // In flow the panel lists from the first child, so the stack takes them from the last.
    const id = ids[inFlow ? ids.length - 1 - step : step]
    const child = graph.getNode(id)
    if (!child || child.internalOnly) continue
    if (generated && !embedsLayer(parent, child)) continue
    stack.push(id)
  }
}

export interface LayerSearchCursor {
  /** Searches up to `budget` more layers and gives the matches among them, in the panel's order. */
  step(budget: number): LayerMatch[]
  /** Whether every layer under the root has been searched. */
  readonly done: boolean
}

/**
 * A search of the layers under `rootId`, usually a page, that runs as far as each `step` asks.
 * Layers changed or removed meanwhile are searched as they are when reached.
 */
export function searchLayers(
  graph: SceneGraph,
  rootId: string,
  query: LayerSearchQuery
): LayerSearchCursor {
  const needle = searchNeedle(query.text)
  const kinds = new Set(query.kinds)
  const content = query.content ?? true
  const idNeedle = query.id ? needle.trim() : ''
  const stack: string[] = []
  const root = graph.getNode(rootId)
  if (root && isLayerSearchQuery(query)) pushListedChildren(graph, root, stack)
  return {
    step(budget) {
      const found: LayerMatch[] = []
      for (let left = budget; left > 0 && stack.length > 0; left--) {
        const id = stack.pop()
        const node = id === undefined ? undefined : graph.getNode(id)
        if (!node) continue
        const match = matchLayer(node, needle, kinds, content, idNeedle)
        if (match) found.push(match)
        pushListedChildren(graph, node, stack)
      }
      return found
    },
    get done() {
      return stack.length === 0
    }
  }
}

/** How many layers `findLayers` searches between checks of its limit. */
const SEARCH_STEP = 4096

/** Every match under `rootId`, at once; `limit` stops the search after that many. */
export function findLayers(
  graph: SceneGraph,
  rootId: string,
  query: LayerSearchQuery,
  limit = Infinity
): LayerMatch[] {
  const cursor = searchLayers(graph, rootId, query)
  const found: LayerMatch[] = []
  while (!cursor.done && found.length < limit) {
    for (const match of cursor.step(SEARCH_STEP)) found.push(match)
  }
  return found.slice(0, limit)
}
