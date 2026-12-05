import type { Canvas, SkPicture } from '@onnich/canvaskit'
import type { SceneGraph } from '@onnich/scene-graph'
import type { VisualBounds } from '@onnich/scene-graph/geometry'
import Matrix, { type Mat3 } from '@onnich/scene-graph/matrix'

import { recordPicture, withWorldViewport } from '#core/canvas/renderer/picture'
import type { SkiaRenderer } from '#core/canvas/renderer/skia'
import type { RenderOverlays } from '#core/canvas/renderer/types'
import {
  measureTextDetail,
  noteTextDetail,
  tileTextDetail
} from '#core/canvas/text/draw/low-detail'
import { mapVisualBounds } from '#core/geometry/render-bounds'

import { contains, expanded, moved } from './lift-bounds'

/**
 * The parts of a lifted layer a resize leaves as they were, drawn from pictures while
 * the layer draws from the graph (`./lifted`). Resized, an auto layout frame of 4,231 layers drew
 * them all from the graph every frame, 16–20 ms; most of them only move with the layout, or stay,
 * and a picture of each such part, drawn where its layer is now, draws it as the graph does.
 */

/** How far past the viewport, as a share of its size, a picture of a part reaches. */
const PICTURE_MARGIN = 0.2
/**
 * The time a frame spends drawing parts to pictures; the parts past it draw from the graph, and to
 * pictures in a later frame. Drawn all at once, the first frame of a resize drew the whole layer
 * twice over.
 */
const RECORD_BUDGET_MS = 4

interface SubtreePicture {
  picture: SkPicture
  /** The layer's place in its parent when drawn. */
  x: number
  y: number
  /** What of the parent's space the picture holds. */
  region: VisualBounds
  /** The finest text detail it holds for (`measureTextDetail`). */
  textDetailUpTo: number
}

/** Draws a layer and its subtree from a picture; false where it must draw from the graph. */
export interface SubtreePictureSource {
  draw(
    r: SkiaRenderer,
    canvas: Canvas,
    graph: SceneGraph,
    nodeId: string,
    overlays: RenderOverlays,
    parentAbsX: number,
    parentAbsY: number,
    frame: Mat3 | null
  ): boolean
}

export class LiftedSubtrees implements SubtreePictureSource {
  /** Layers that drew otherwise since they were lifted, and every layer around them. */
  private readonly changed = new Set<string>()
  private readonly pictures = new Map<string, SubtreePicture>()
  private viewport: VisualBounds | null = null
  private level = 0
  private fontGeneration = -1
  private recording = false
  /** A change came without the graph to place it: everything draws from the graph. */
  private off = false
  private recordUntil = 0
  /** Parts drawn from pictures, which a test or a bench reads. */
  drawn = 0

  constructor(private readonly rootId: string) {}

  /**
   * Records a change to a layer in the root: it, and every layer around it, draw from the graph
   * from now on. A layer only moved draws as it did, where it is now; its parent does not.
   */
  noteChange(graph: SceneGraph | undefined, nodeId: string, changedKeys?: readonly string[]): void {
    const placed = changedKeys?.every((key) => key === 'x' || key === 'y') ?? false
    if (placed && nodeId === this.rootId) return
    if (!graph) {
      this.off = true
      this.clear()
      return
    }
    let id = placed ? graph.getNode(nodeId)?.parentId : nodeId
    // A layer marked has every layer around it marked: the walk ends at the first.
    while (id && !this.changed.has(id)) {
      this.changed.add(id)
      this.drop(id)
      if (id === this.rootId) break
      id = graph.getNode(id)?.parentId
    }
  }

  /** The root draws over `viewport` at `level` from now on. */
  begin(r: SkiaRenderer, viewport: VisualBounds, level: number): void {
    if (level !== this.level || r.fontGeneration !== this.fontGeneration) {
      this.clear()
      this.level = level
      this.fontGeneration = r.fontGeneration
    }
    this.viewport = viewport
    this.recordUntil = performance.now() + RECORD_BUDGET_MS
  }

  draw(
    r: SkiaRenderer,
    canvas: Canvas,
    graph: SceneGraph,
    nodeId: string,
    overlays: RenderOverlays,
    parentAbsX: number,
    parentAbsY: number,
    frame: Mat3 | null
  ): boolean {
    const viewport = this.viewport
    if (this.off || this.recording || !viewport || this.changed.has(nodeId)) return false
    const node = graph.getNode(nodeId)
    const toParent = Matrix.invert(frame ?? Matrix.translated(parentAbsX, parentAbsY))
    if (!node || !toParent) return false
    let entry = this.pictures.get(nodeId)
    if (entry) {
      // What shows now, where the picture's drawing lies: it must hold all of it.
      const shown = moved(mapVisualBounds(toParent, viewport), entry.x - node.x, entry.y - node.y)
      const detail = entry.textDetailUpTo
      if (!contains(entry.region, shown) || !(tileTextDetail(r) < detail || detail === Infinity)) {
        this.drop(nodeId)
        entry = undefined
      }
    }
    if (!entry) {
      if (performance.now() >= this.recordUntil) return false
      const near = expanded(viewport, PICTURE_MARGIN)
      const region = mapVisualBounds(toParent, near)
      this.recording = true
      try {
        const { recorded, validUpTo } = measureTextDetail(r, () =>
          recordPicture(
            r,
            r.ck.LTRBRect(region.minX, region.minY, region.maxX, region.maxY),
            (target) =>
              withWorldViewport(r, near, () =>
                r.renderNode(target, graph, nodeId, overlays, parentAbsX, parentAbsY, frame)
              )
          )
        )
        entry = { picture: recorded, x: node.x, y: node.y, region, textDetailUpTo: validUpTo }
      } finally {
        this.recording = false
      }
      this.pictures.set(nodeId, entry)
    }
    noteTextDetail(r, entry.textDetailUpTo)
    canvas.save()
    canvas.translate(node.x - entry.x, node.y - entry.y)
    canvas.drawPicture(entry.picture)
    canvas.restore()
    this.drawn++
    return true
  }

  private drop(nodeId: string): void {
    this.pictures.get(nodeId)?.picture.delete()
    this.pictures.delete(nodeId)
  }

  clear(): void {
    for (const { picture } of this.pictures.values()) picture.delete()
    this.pictures.clear()
  }
}
