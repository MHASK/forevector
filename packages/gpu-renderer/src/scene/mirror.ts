import { classify, type Classified } from '#gpu-renderer/scene/classify'
import { largestFontSize } from '#gpu-renderer/scene/text'

import type { ColorProfile, SceneGraph, SceneNode } from '@onnich/scene-graph'
import { getNodeLocalMatrix } from '@onnich/scene-graph/coordinate'
import Matrix, { type Mat3 } from '@onnich/scene-graph/matrix'

/** One layer of a page as the GPU scene keeps it, in painter order, parents before children. */
export interface MirrorNode {
  id: string
  parent: number
  /** World matrix, row-major 3×3. */
  world: Mat3
  w: number
  h: number
  c: Classified
  /** Its largest font size, a text's; 0 otherwise. */
  fontSize: number
}

/** A page walked into mirror nodes, with how long it took. */
export interface MirroredPage {
  pageId: string
  nodes: MirrorNode[]
  islands: number
  reasons: Map<string, number>
  ms: number
}

/** What the walk asks of the renderer it mirrors. */
export interface MirrorContext {
  space: ColorProfile
  /** Whether a container draws layout guides. */
  guides: (node: SceneNode) => boolean
  /** Whether a layer waits for its fonts, drawing nothing yet. */
  blocked: (node: SceneNode) => boolean
  /** A layer as it draws now, as a rotation being previewed turns one; itself when absent. */
  project?: (node: SceneNode) => SceneNode
}

/** Whether `node` has a child the scene draws, so it is a container there. */
export function drawnChildren(graph: SceneGraph, node: SceneNode): boolean {
  for (const id of node.childIds) {
    const child = graph.getNode(id)
    if (child && child.visible && !child.internalOnly) return true
  }
  return false
}

/**
 * Walks a page in painter order into mirror nodes. A subtree island's children are left out:
 * the island draws them.
 */
export function mirrorPage(graph: SceneGraph, pageId: string, ctx: MirrorContext): MirroredPage {
  const t0 = performance.now()
  const nodes: MirrorNode[] = []
  const reasons = new Map<string, number>()
  let islands = 0
  const walk = (parentId: string, parent: number, parentWorld: Mat3) => {
    const container = graph.getNode(parentId)
    if (!container || container.type === 'BOOLEAN_OPERATION') return
    for (const id of container.childIds) {
      const node = graph.getNode(id)
      if (!node) continue
      const world = Matrix.multiply(parentWorld, getNodeLocalMatrix(ctx.project?.(node) ?? node))
      const children = drawnChildren(graph, node)
      const c = classify(graph, node, children, world, ctx.space, ctx.guides)
      if (c.route === 'skip' || ctx.blocked(node)) continue
      if (c.route !== 'native') {
        islands++
        reasons.set(c.reason, (reasons.get(c.reason) ?? 0) + 1)
      }
      const index = nodes.length
      nodes.push({
        id,
        parent,
        world,
        w: node.width,
        h: node.height,
        c,
        fontSize: c.shape === 'text' ? largestFontSize(node) : 0
      })
      if (c.route !== 'subtree' && children) walk(id, index, world)
    }
  }
  walk(pageId, -1, Matrix.identity())
  return { pageId, nodes, islands, reasons, ms: performance.now() - t0 }
}
