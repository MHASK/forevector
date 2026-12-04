import type { Canvas } from '@open-pencil/canvaskit'
import type { SceneGraph } from '@open-pencil/scene-graph'

import { drawPresenceCursor } from '#core/canvas/presence/draw'
import { presenceStyle } from '#core/canvas/presence/style'
import type { PresenceCursor, SkiaRenderer } from '#core/canvas/renderer/skia'
import { worldXToScreen, worldYToScreen } from '#core/geometry/viewport'

import { outlineNode } from './outline'

function drawSelection(r: SkiaRenderer, canvas: Canvas, graph: SceneGraph, cursor: PresenceCursor) {
  if (!cursor.selection?.length && !cursor.outline?.length) return
  const { r: red, g, b } = cursor.color
  // Forevector: in the cursor's colour, as wide and strong as its style draws it, fading with it.
  const { width, alpha } = presenceStyle().selection
  const strength = alpha * (cursor.opacity ?? 1)
  r.auxStroke.setColorComponents(red, g, b, strength)
  r.auxStroke.setStrokeWidth(width)
  r.auxStroke.setPathEffect(null)
  // Outlines of what is not a layer yet, such as JSX an agent is still streaming.
  for (const rect of cursor.outline ?? []) {
    canvas.drawRect(
      r.ck.XYWHRect(
        worldXToScreen(r, rect.x),
        worldYToScreen(r, rect.y),
        rect.width * r.zoom,
        rect.height * r.zoom
      ),
      r.auxStroke
    )
  }
  // In the layer's own space, so the box tracks rotation, flips, and parent transforms.
  const box = { color: r.ck.Color4f(red, g, b, strength), width }
  for (const nodeId of cursor.selection ?? []) outlineNode(r, canvas, graph, nodeId, box)
}

/**
 * Cursors of people and agents in screen space, with outlines of what they selected. Forevector:
 * every selection goes under every cursor and every chat bubble over them, each drawn in the
 * style in use (`canvas/presence/`).
 */
export function drawPresenceCursors(
  r: SkiaRenderer,
  canvas: Canvas,
  graph: SceneGraph,
  cursors?: PresenceCursor[]
): void {
  if (!cursors?.length) return
  for (const cursor of cursors) drawSelection(r, canvas, graph, cursor)
  const style = presenceStyle()
  // Pointers first, then chat bubbles over all of them, so no pointer covers what someone says.
  for (const part of ['pointer', 'chat'] as const) {
    for (const cursor of cursors) {
      const x = worldXToScreen(r, cursor.x)
      const y = worldYToScreen(r, cursor.y)
      drawPresenceCursor(r, canvas, x, y, cursor, style, part)
    }
  }
}
