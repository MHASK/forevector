import type { Canvas } from '@open-pencil/canvaskit'
import type { SceneGraph, SceneNode } from '@open-pencil/scene-graph'
import type { Color } from '@open-pencil/scene-graph/primitives'

import { presenceStyle } from '#core/canvas/presence/style'
import { drawNameTab, measureNameTab, type TabLook } from '#core/canvas/presence/tab'
import type { SkiaRenderer } from '#core/canvas/renderer/skia'

import type { LabelLayout } from './layout'

/*
 * Forevector: who is editing inside a top-level frame. The frame takes a hairline in the first
 * editor's colour, and their names sit as tabs on its top edge at the right end of its title row,
 * in the cursor labels' family (`canvas/presence/`), clear of the frame's name on the left. The
 * app says who edits where (`setFrameEditors`); core only draws them, and leaves out the tabs
 * that would reach the name.
 */

/** Someone editing inside a frame, as the room shows them. */
export interface FrameEditor {
  readonly name: string
  readonly color: Color
  readonly agent: boolean
  /** An agent's AI system, by the logo its tab shows (`registerAgentLogo`). */
  readonly logo?: string
}

/** Who edits inside a frame, or nobody. Called as frames are drawn, so it must be quick. */
export type FrameEditors = (graph: SceneGraph, node: SceneNode) => readonly FrameEditor[]

let editors: FrameEditors | null = null

/** Sets who edits inside each frame; null takes every label off. */
export function setFrameEditors(next: FrameEditors | null): void {
  editors = next
}

/** Longer names end with an ellipsis. */
const MAX_NAME_WIDTH = 96
/** Between two tabs, and the least room left between the frame's name and the nearest tab. */
const GAP = 2
const NAME_CLEARANCE = 8
/** The most tabs a frame shows; any more are left to the Layers panel and the cursors. */
const MAX_LABELS = 2

/**
 * Draws who edits inside `node`: a hairline round the frame, `screenWidth` by `screenHeight` on
 * screen, and their name tabs from its top-right corner leftward, while they stay clear of what
 * the title row already shows up to `after` pixels past the start of its name.
 */
export function drawFrameEditors(
  r: SkiaRenderer,
  canvas: Canvas,
  graph: SceneGraph,
  node: SceneNode,
  label: { layout: LabelLayout; after: number; screenWidth: number; screenHeight?: number }
): void {
  const shown = editors?.(graph, node).slice(0, MAX_LABELS) ?? []
  if (shown.length === 0) return
  const first = shown[0]
  const look = presenceStyle().editing
  const { layout, screenWidth, screenHeight } = label
  if (screenHeight !== undefined && look.outline > 0) {
    const half = look.outline / 2
    r.auxStroke.setColorComponents(first.color.r, first.color.g, first.color.b, look.outlineAlpha)
    r.auxStroke.setStrokeWidth(look.outline)
    r.auxStroke.setPathEffect(null)
    canvas.drawRect(
      r.ck.XYWHRect(-half, -half, screenWidth + look.outline, screenHeight + look.outline),
      r.auxStroke
    )
  }
  const tab: TabLook = { ...look, maxNameWidth: MAX_NAME_WIDTH }
  const top = -look.height - (screenHeight !== undefined ? look.outline : 0)
  const start = layout.text.x + label.after + NAME_CLEARANCE
  let right = screenWidth + (screenHeight !== undefined ? look.outline / 2 : 0)
  for (const editor of shown) {
    const width = measureNameTab(r, editor, tab)
    if (width === null) return
    const left = right - width
    if (left < start) return
    drawNameTab(r, canvas, left, top, editor, tab)
    right = left - GAP
  }
}
