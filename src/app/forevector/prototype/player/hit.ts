import type {
  PrototypeReaction,
  PrototypeTriggerType,
  SceneGraph,
  SceneNode
} from '@open-pencil/scene-graph'
import type { Vector } from '@open-pencil/scene-graph/primitives'

/**
 * Forevector: which layers of a playing frame are under the pointer, and which of them answers a
 * trigger. A press goes to the deepest layer under it and on up through the layers around it, as
 * Figma's hotspots pass it on, until one has an interaction for it.
 */

const CLIPPING_TYPES = new Set(['FRAME', 'COMPONENT', 'COMPONENT_SET', 'INSTANCE'])

/**
 * The layers of `rootId` under `point`, a point from the root's corner, topmost path first.
 * `offsets` moves layers as scrolling does; `variants` draws a variant in an instance's place,
 * whose layers are then tested instead of the instance's.
 */
export function hitPath(
  graph: SceneGraph,
  rootId: string,
  point: Vector,
  offsets: ReadonlyMap<string, Vector>,
  variants: ReadonlyMap<string, string>
): string[] {
  const root = graph.getNode(rootId)
  if (!root) return []
  const inside = (x: number, y: number, node: SceneNode) =>
    point.x >= x && point.y >= y && point.x <= x + node.width && point.y <= y + node.height

  function visit(node: SceneNode, x: number, y: number): string[] | null {
    const variantId = variants.get(node.id)
    const variant = variantId ? graph.getNode(variantId) : undefined
    if (variant) {
      // The variant is drawn at the instance's corner.
      const below = visitChildren(variant, x, y)
      if (below) return [node.id, variant.id, ...below]
      return inside(x, y, variant) ? [node.id, variant.id] : null
    }
    const below =
      !(node.clipsContent && CLIPPING_TYPES.has(node.type)) || inside(x, y, node)
        ? visitChildren(node, x, y)
        : null
    if (below) return [node.id, ...below]
    return inside(x, y, node) ? [node.id] : null
  }

  function visitChildren(node: SceneNode, x: number, y: number): string[] | null {
    const children = graph.getChildren(node.id)
    for (let index = children.length - 1; index >= 0; index--) {
      const child = children[index]
      if (!child.visible) continue
      const offset = offsets.get(child.id)
      const found = visit(child, x + child.x + (offset?.x ?? 0), y + child.y + (offset?.y ?? 0))
      if (found) return found
    }
    return null
  }

  return visit(root, 0, 0) ?? []
}

/**
 * A layer's interactions: its own, or for an instance with none, its main component's, as an
 * instance plays the interactions set on the component.
 */
export function reactionsOf(graph: SceneGraph, id: string): readonly PrototypeReaction[] {
  const node = graph.getNode(id)
  if (!node) return []
  if (node.reactions.length > 0) return node.reactions
  if (node.type === 'INSTANCE') return graph.getMainComponent(node.id)?.reactions ?? []
  return []
}

/** The deepest layer on a path that answers `trigger`, with the interaction that does. */
export function answering(
  graph: SceneGraph,
  path: readonly string[],
  trigger: PrototypeTriggerType
): { layerId: string; reaction: PrototypeReaction; depth: number } | null {
  for (let depth = path.length - 1; depth >= 0; depth--) {
    const reaction = reactionsOf(graph, path[depth]).find((item) => item.trigger.type === trigger)
    if (reaction) return { layerId: path[depth], reaction, depth }
  }
  return null
}

/**
 * The instance a Change to on the layer at `depth` changes: the nearest instance at or above it,
 * or the instance a shown variant stands in for.
 */
export function changingInstance(
  graph: SceneGraph,
  path: readonly string[],
  depth: number
): string | null {
  for (let at = depth; at >= 0; at--) {
    const node = graph.getNode(path[at])
    if (node?.type === 'INSTANCE') return node.id
  }
  return null
}

/** Every layer of `rootId` with an interaction for `trigger`, the root too. */
export function layersAnswering(
  graph: SceneGraph,
  rootId: string,
  trigger: PrototypeTriggerType
): { layerId: string; reaction: PrototypeReaction }[] {
  const found: { layerId: string; reaction: PrototypeReaction }[] = []
  const visit = (id: string) => {
    for (const reaction of reactionsOf(graph, id))
      if (reaction.trigger.type === trigger) found.push({ layerId: id, reaction })
    for (const child of graph.getChildren(id)) if (child.visible) visit(child.id)
  }
  visit(rootId)
  return found
}
