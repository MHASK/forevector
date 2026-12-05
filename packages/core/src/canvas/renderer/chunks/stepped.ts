import type { SceneGraph } from '@onnich/scene-graph'
import { appendAll } from '@onnich/std/arrays'

import { countDescendants, SubtreeChunks, type RenderChunk } from './build'
import { RenderChunkIndex } from './index'

/**
 * A page's chunk index built over frames, some layers each, rather than in one. A
 * page of 18,000 layers took a frame of 90 ms to index when it was first shown, most of it
 * measuring the bounds of its text. Its page children are taken as they were when the build
 * began: when they change, the build begins again; a change inside one is applied once built.
 */
export class SteppedIndexBuild {
  private readonly tops: readonly string[]
  private counts: Map<string, number> | null = null
  private top = 0
  private subtree: SubtreeChunks | null = null
  private readonly chunks: RenderChunk[] = []

  constructor(
    private readonly graph: SceneGraph,
    readonly pageId: string
  ) {
    this.tops = [...(graph.getNode(pageId)?.childIds ?? [])]
  }

  /** Whether the page's children are still those the build began with. */
  holds(): boolean {
    const now = this.graph.getNode(this.pageId)?.childIds ?? []
    return now.length === this.tops.length && now.every((id, index) => id === this.tops[index])
  }

  /** Builds until `timeUp`, a layer at least; the index once every layer is in it. */
  step(timeUp: () => boolean): RenderChunkIndex | null {
    const { graph } = this
    if (!this.counts) {
      this.counts = countDescendants(graph, [...this.tops]).counts
      if (timeUp()) return null
    }
    while (this.top < this.tops.length) {
      this.subtree ??= new SubtreeChunks(
        graph,
        this.tops[this.top],
        this.tops[this.top],
        this.top,
        this.counts
      )
      this.subtree.step()
      if (this.subtree.done) {
        appendAll(this.chunks, this.subtree.chunks)
        this.subtree = null
        this.top++
      }
      if (timeUp()) return null
    }
    const index = new RenderChunkIndex()
    index.bulkLoad(this.chunks, graph)
    return index
  }
}
