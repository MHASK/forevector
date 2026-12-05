import type { ImageAtlas } from '#gpu-renderer/atlas/images'
import { mirrorPage, type MirrorContext } from '#gpu-renderer/scene/mirror'
import { PageScene } from '#gpu-renderer/scene/page-scene'
import { glyphRun, type GlyphKeys } from '#gpu-renderer/scene/text'

import {
  drawnRectInParent,
  drawsLayoutGuides,
  ownDrawnRect,
  waitsForFonts,
  type SkiaRenderer
} from '@onnich/core/canvas'
import type { ColorProfile, SceneGraph, SceneNode } from '@onnich/scene-graph'

/** The document and the canvas renderer the GPU scene mirrors and draws islands with. */
export interface GpuSceneHost {
  graph: SceneGraph
  /**
   * A canvas renderer of the GPU scene's own: it lays text out and draws islands, its layout
   * guides shown as the editor's are.
   */
  skia: SkiaRenderer
  space: ColorProfile
  /** A layer as it draws now, as a rotation being previewed turns one; itself when absent. */
  project?: (node: SceneNode) => SceneNode
}

export interface PageEntry {
  scene: PageScene
  /** Tile scopes of this build start with it. */
  scope: string
  graph: SceneGraph
  version: string
  lastShown: number
}

let serial = 0

/** What walking `host`'s document asks of it. */
export function mirrorContext(host: GpuSceneHost): MirrorContext {
  const { graph, skia, space, project } = host
  return {
    space,
    guides: (node) => drawsLayoutGuides(skia, node),
    blocked: (node) => waitsForFonts(graph, node),
    project
  }
}

/**
 * Mirrors a page of `host`'s document into a GPU scene. Built again after an edit, it keeps
 * `previous`'s laid-out texts but those of the layers changed.
 */
export function buildPage(
  host: GpuSceneHost,
  pageId: string,
  version: string,
  keys: GlyphKeys,
  images: ImageAtlas,
  previous?: { scene: PageScene; changed: ReadonlySet<string> }
): PageEntry {
  const { graph, skia, space } = host
  const mirrored = mirrorPage(graph, pageId, mirrorContext(host))
  const scene = new PageScene(
    mirrored,
    {
      graph,
      space,
      imageId: (hash) => images.id(hash),
      drawnRect: (node) => drawnRectInParent(skia, graph, node),
      ownRect: (node) => ownDrawnRect(node),
      glyphRun: (node) => glyphRun(skia, node, keys, space)
    },
    previous
  )
  serial++
  return { scene, scope: `s${serial}:`, graph, version, lastShown: 0 }
}
