import type { Image } from '@open-pencil/canvaskit'
import type { SceneGraph } from '@open-pencil/scene-graph'
import { getWorldMatrix } from '@open-pencil/scene-graph/coordinate'
import type { VisualBounds } from '@open-pencil/scene-graph/geometry'

import type {
  RenderChunk,
  RenderChunkIndex,
  RenderChunkPictureCache
} from '#core/canvas/renderer/chunks'
import { chunkContext } from '#core/canvas/renderer/chunks/build'
import type { SkiaRenderer } from '#core/canvas/renderer/skia'

import { boundsOf } from './lift-bounds'

/**
 * Forevector: which layers a drag lifts over the tiles, and what each holds when it is lifted
 * (`./lifted`).
 */

/** Past this many lifted roots, landing them is more structural changes than a frame applies. */
const MAX_LIFTED_ROOTS = 24

/** A lifted layer drawn once to an image: where the image covers, and where the layer was. */
export interface LiftedRaster {
  image: Image
  region: VisualBounds
  /** The layer's drawn bounds and world translation when drawn. */
  content: VisualBounds
  x: number
  y: number
}

export interface LiftedRoot {
  nodeId: string
  /** Its parent when lifted, where a root since removed is pruned from when it lands. */
  parentId: string | null
  /** Its chunks and its descendants', in draw order, as the index held them when lifted. */
  chunks: RenderChunk[]
  /** The last chunk the tiles drew of it; anything drawn after must not overlap it. */
  maxOrder: number
  /** Where it drew when lifted, which the tiles render again without it. */
  startBounds: VisualBounds
  /** Where it draws now, as last drawn. */
  bounds: VisualBounds
  /** Its world translation when lifted, where its chunks' pictures hold it. */
  liftX: number
  liftY: number
  /** Unclipped by the layers around it, so its chunks' pictures move with it. */
  movable: boolean
  /** Nothing in it changed since it was lifted but its place: its chunks' pictures hold it. */
  pristine: boolean
  /** Something in it changed since it was last drawn. */
  dirty: boolean
  /** Its size, its scale, turn, and flip on the page, and the detail it is drawn at. */
  shape: string
  raster: LiftedRaster | null
}

/** The layer whose chunks hold `nodeId` whole: itself when it owns chunks, else its holder. */
function chunkRootOf(graph: SceneGraph, index: RenderChunkIndex, nodeId: string): string | null {
  if (index.getChunksForNode(nodeId).length > 0) return nodeId
  const holder = index.chunksHolding(graph, nodeId).find((chunk) => chunk.kind === 'subtree')
  return holder?.nodeId ?? null
}

function isUnder(graph: SceneGraph, nodeId: string, ancestorIds: ReadonlySet<string>): boolean {
  for (let id = graph.getNode(nodeId)?.parentId; id; id = graph.getNode(id)?.parentId) {
    if (ancestorIds.has(id)) return true
  }
  return false
}

/**
 * The outermost layers whose chunks hold the visible selected layers whole, or why they cannot
 * be lifted.
 */
export function liftRootIds(
  graph: SceneGraph,
  index: RenderChunkIndex,
  selectedIds: ReadonlySet<string>
): Set<string> | string {
  const rootIds = new Set<string>()
  for (const id of selectedIds) {
    if (!graph.getNode(id)?.visible) continue
    const root = chunkRootOf(graph, index, id)
    if (!root) return 'unplaced'
    rootIds.add(root)
  }
  // A root inside another is drawn by it.
  for (const id of rootIds) if (isUnder(graph, id, rootIds)) rootIds.delete(id)
  if (rootIds.size === 0 || rootIds.size > MAX_LIFTED_ROOTS) return 'count'
  return rootIds
}

function subtreeIds(graph: SceneGraph, nodeId: string): Set<string> {
  const inside = new Set<string>()
  const pending = [nodeId]
  while (pending.length > 0) {
    const id = pending.pop()
    const layer = id ? graph.getNode(id) : undefined
    if (!layer) continue
    inside.add(layer.id)
    for (const childId of layer.childIds) pending.push(childId)
  }
  return inside
}

/**
 * `nodeId` as lifted, with the layers in it, its own pictures recorded where it is now; or why it
 * cannot be lifted.
 */
export function planLiftedRoot(
  renderer: SkiaRenderer,
  graph: SceneGraph,
  index: RenderChunkIndex,
  pictureCache: RenderChunkPictureCache,
  nodeId: string
): { root: LiftedRoot; inside: Set<string> } | string {
  const node = graph.getNode(nodeId)
  if (!node) return 'unplaced'
  const inside = subtreeIds(graph, nodeId)
  const chunks = index
    .getChunksDependingOnNode(nodeId)
    .filter((chunk) => inside.has(chunk.nodeId))
    .sort((a, b) => a.painterOrder - b.painterOrder)
  // What reads the canvas under it would read the tiles without what lies between.
  if (chunks.some((chunk) => chunk.backdropReach > 0)) return 'backdrop'
  const bounds = boundsOf(chunks)
  if (!bounds) return 'bounds'
  // Its own pictures hold it where it is now; recorded later, they would hold it moved.
  for (const chunk of chunks) {
    if (chunk.nodeId === nodeId) pictureCache.get(renderer, graph, chunk)
  }
  const world = getWorldMatrix(node, graph)
  const context = chunkContext(graph, node)
  const root: LiftedRoot = {
    nodeId,
    parentId: node.parentId,
    chunks,
    maxOrder: chunks.at(-1)?.painterOrder ?? 0,
    startBounds: bounds,
    bounds,
    liftX: world[2],
    liftY: world[5],
    movable: context.clipRect === null && context.ancestorClipIds.length === 0,
    pristine: true,
    dirty: false,
    shape: '',
    raster: null
  }
  return { root, inside }
}
