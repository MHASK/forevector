import type { SceneGraph, SceneNode } from '@onnich/scene-graph'

import type { SkiaRenderer } from '#core/canvas/renderer/skia'
import { vectorStrokePaths } from '#core/canvas/strokes/dispatch'

import { chunkContext } from './build'
import type { RenderChunk } from './index'
import { recordRenderChunk } from './record'

/** Where readying a chunk has got to: its layers in draw order, and the next to ready. */
interface Readying {
  nodeIds: string[]
  next: number
  /** The steps of `VECTOR_PATHS` taken for the next layer. */
  paths: number
}

/**
 * A vector's paths, each built in a step of its own before the vector draws: its fills' and its
 * strokes'. Built as one drawing, a vector of a large network took a frame of 30–40 ms.
 */
const VECTOR_PATHS: ReadonlyArray<(renderer: SkiaRenderer, node: SceneNode) => void> = [
  (renderer, node) => renderer.getVectorPaths(node),
  (renderer, node) => vectorStrokePaths(renderer, node)
]

/** A subtree's visible layers in draw order, the root first. */
function drawnLayerIds(graph: SceneGraph, rootId: string): string[] {
  const ids: string[] = []
  const pending = [rootId]
  while (pending.length > 0) {
    const node = graph.getNode(pending.pop() ?? '')
    if (!node?.visible) continue
    ids.push(node.id)
    for (let index = node.childIds.length - 1; index >= 0; index--)
      pending.push(node.childIds[index])
  }
  return ids
}

/**
 * A chunk's layers drawn one at a time into a picture that is thrown away, so the
 * work drawing them first takes (shaping text, registering a font with CanvasKit, building a
 * vector network's stroke outlines) is done and cached a few layers a frame. Recorded whole on
 * a cold page, one chunk of 32 layers took frames of 60–98 ms; readied first, its recording only
 * replays what the caches hold. A chunk drawn as one, under opacity, a mask, or an effect, is
 * readied the same way before it is drawn.
 */
export class ChunkReadying {
  private readonly readying = new Map<string, Readying>()
  /** The font generation each chunk was readied or recorded at. */
  private readonly readied = new Map<string, number>()
  /** Steps taken so far, layers readied and paths built, which a caller watching progress compares. */
  layers = 0

  /** Whether `chunk` has layers to ready before it is drawn at the renderer's fonts. */
  needed(renderer: SkiaRenderer, chunk: RenderChunk): boolean {
    return (
      chunk.kind === 'subtree' &&
      chunk.nodeCount > 1 &&
      this.readied.get(chunk.id) !== renderer.fontGeneration
    )
  }

  /** `chunk` is drawn at the renderer's fonts: its caches are warm. */
  markReady(renderer: SkiaRenderer, chunkId: string): void {
    this.readying.delete(chunkId)
    this.readied.set(chunkId, renderer.fontGeneration)
  }

  /**
   * Readies `chunk`'s layers, a step at least, until `timeUp`; true once every layer is ready,
   * or none needed readying.
   */
  step(
    renderer: SkiaRenderer,
    graph: SceneGraph,
    chunk: RenderChunk,
    timeUp: () => boolean
  ): boolean {
    if (!this.needed(renderer, chunk)) return true
    let readying = this.readying.get(chunk.id)
    if (!readying) {
      readying = { nodeIds: drawnLayerIds(graph, chunk.nodeId), next: 0, paths: 0 }
      this.readying.set(chunk.id, readying)
    }
    let steps = 0
    while (readying.next < readying.nodeIds.length) {
      if (steps++ > 0 && timeUp()) return false
      this.layers++
      const node = graph.getNode(readying.nodeIds[readying.next])
      if (node?.type === 'VECTOR' && readying.paths < VECTOR_PATHS.length) {
        VECTOR_PATHS[readying.paths++](renderer, node)
        continue
      }
      readying.next++
      readying.paths = 0
      if (!node) continue
      const layer: RenderChunk = { ...chunk, nodeId: node.id, kind: 'self' }
      layer.context = chunkContext(graph, node)
      recordRenderChunk(renderer, graph, layer).picture.delete()
    }
    this.markReady(renderer, chunk.id)
    return true
  }

  clear(): void {
    this.readying.clear()
    this.readied.clear()
  }
}
