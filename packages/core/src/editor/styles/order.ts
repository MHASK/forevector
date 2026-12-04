/**
 * Forevector: the document's local styles in the order its Local styles list shows them. A style
 * is a layer on the internal page, and its place among that page's layers is its place in the
 * list, so reordering is a layer move that undo, collaboration and `.fig` files already carry.
 */
import type {
  SceneGraph,
  SceneNode,
  SharedStyleKind,
  SharedStyleType
} from '@open-pencil/scene-graph'
import { referencedStyleIds, sharedStyleTypeForKind } from '@open-pencil/scene-graph/shared-styles'

/** A local style as the panel lists it. */
export interface LocalSharedStyle {
  /** The ID layers use the style by. */
  id: string
  /** The layer that keeps its values. */
  nodeId: string
  /** Its full name, folders first: "Brand/Primary". */
  name: string
  description: string
  type: SharedStyleType
}

const STYLE_TYPES: readonly SharedStyleType[] = ['FILL', 'TEXT', 'EFFECT', 'GRID']

function isStyle(node: SceneNode): boolean {
  return node.sharedStyleType !== null && node.source.id !== null && node.source.id !== ''
}

/**
 * Every local style layer, in list order: those on internal pages in their place among the
 * page's layers, then any kept elsewhere in the order the document holds them.
 */
export function sharedStyleNodesInOrder(graph: SceneGraph): SceneNode[] {
  const ordered: SceneNode[] = []
  const placed = new Set<string>()
  for (const page of graph.getPages(true)) {
    if (!page.internalOnly) continue
    for (const child of graph.getChildren(page.id)) {
      if (!isStyle(child)) continue
      ordered.push(child)
      placed.add(child.id)
    }
  }
  for (const node of graph.getAllNodes()) {
    if (isStyle(node) && !placed.has(node.id)) ordered.push(node)
  }
  return ordered
}

/** The local styles of `kind`, in list order; a stroke lists the color styles. */
export function localSharedStyles(graph: SceneGraph, kind?: SharedStyleKind): LocalSharedStyle[] {
  const type = kind ? sharedStyleTypeForKind(kind) : null
  return sharedStyleNodesInOrder(graph)
    .filter((node) => type === null || node.sharedStyleType === type)
    .map((node) => ({
      id: node.source.id ?? '',
      nodeId: node.id,
      name: node.name,
      description: node.symbolDescription,
      type: node.sharedStyleType ?? 'FILL'
    }))
}

/** The layer keeping the style with `styleId`, of any kind. */
export function findSharedStyleNode(graph: SceneGraph, styleId: string): SceneNode | undefined {
  if (!styleId) return undefined
  for (const type of STYLE_TYPES) {
    const node = graph.getSharedStyleNode(styleId, type)
    if (node) return node
  }
  return undefined
}

/**
 * A style name as Figma keeps one: its folders and name split at `/`, each trimmed, empty ones
 * dropped, so "Brand / Primary" is "Brand/Primary".
 */
export function normalizeStyleName(name: string): string {
  return name
    .split('/')
    .map((part) => part.trim())
    .filter((part) => part !== '')
    .join('/')
}

/** The layers that use the style with `styleId`: themselves, in a text's characters, or a region. */
export function sharedStyleUsers(graph: SceneGraph, styleId: string): SceneNode[] {
  const users: SceneNode[] = []
  for (const node of graph.getAllNodes()) {
    if (node.sharedStyleType !== null) continue
    if (referencedStyleIds(node).includes(styleId)) users.push(node)
  }
  return users
}
