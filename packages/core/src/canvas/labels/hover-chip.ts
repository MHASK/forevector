import type { Canvas } from '@open-pencil/canvaskit'
import type { SceneGraph, SceneNode } from '@open-pencil/scene-graph'

import type { RenderOverlays, SkiaRenderer } from '#core/canvas/renderer/skia'
import {
  HOVER_CHIP_GAP,
  HOVER_CHIP_HEIGHT,
  HOVER_CHIP_MAX_TEXT_WIDTH,
  HOVER_CHIP_PADDING_X,
  HOVER_CHIP_RADIUS,
  HOVER_CHIP_TEXT_OFFSET_Y
} from '#core/constants'
import { isDefaultName } from '#core/lint/utils'

import { hasFrameTitle } from './layout'
import { cachedGlyphWidth } from './paragraphs'
import { frameLabelPlacement, labelScreenMatrix } from './transform'

/**
 * Forevector: the name chip the measured canvas shows over a hovered layer, at its top-left just
 * above the hover outline: a component, instance or set always, any other layer once it has a name
 * of its own (not "Rectangle 3", and not a text layer still named after its text). Layers whose
 * name the canvas already shows (a top-level frame's title, a component's label, a section's
 * title) take no chip.
 */

const COMPONENT_LIKE = new Set(['COMPONENT', 'COMPONENT_SET', 'INSTANCE'])
/** Parents under which the canvas already labels a component or set with its name. */
const COMPONENT_LABEL_PARENTS = new Set(['CANVAS', 'SECTION', 'COMPONENT_SET'])
const UNLABELLED = new Set(['CANVAS', 'SECTION', 'SLIDE'])

/** The name a hovered layer's chip shows, or null when it shows none. */
export function hoverChipName(node: SceneNode, parentType: string | undefined): string | null {
  if (UNLABELLED.has(node.type)) return null
  const name = node.name.trim()
  if (!name) return null
  if (hasFrameTitle(node, parentType)) return null
  if (COMPONENT_LIKE.has(node.type)) {
    if (node.type !== 'INSTANCE' && parentType && COMPONENT_LABEL_PARENTS.has(parentType))
      return null
    return name
  }
  if (node.type === 'TEXT') return node.autoRename ? null : name
  return isDefaultName(name) ? null : name
}

const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' })

/**
 * `text` as it fits in `maxWidth`: whole, or cut on a character with an ellipsis after it.
 * `measure` gives a string's advance width.
 */
export function fitText(text: string, maxWidth: number, measure: (text: string) => number): string {
  if (measure(text) <= maxWidth) return text
  const chars = Array.from(graphemes.segment(text), (part) => part.segment)
  let low = 0
  let high = chars.length
  while (low < high) {
    const mid = Math.ceil((low + high) / 2)
    if (measure(`${chars.slice(0, mid).join('').trimEnd()}…`) <= maxWidth) low = mid
    else high = mid - 1
  }
  return `${chars.slice(0, low).join('').trimEnd()}…`
}

/** Draws the hovered layer's name chip, unless it is selected, moving, or shows its name already. */
export function drawHoverNameChip(
  r: SkiaRenderer,
  canvas: Canvas,
  graph: SceneGraph,
  hoveredNodeId: string | null | undefined,
  selectedIds: ReadonlySet<string>,
  overlays: RenderOverlays
): void {
  const font = r.chromeFonts.size
  if (!font || !hoveredNodeId || selectedIds.has(hoveredNodeId)) return
  if (overlays.transforming || overlays.playing || overlays.marquee) return
  if (overlays.editingTextId === hoveredNodeId || overlays.renamingLabelId === hoveredNodeId) return
  const node = graph.getNode(hoveredNodeId)
  if (!node?.visible) return
  const parent = node.parentId ? graph.getNode(node.parentId) : undefined
  const name = hoverChipName(node, parent?.type)
  if (!name) return

  const measure = (text: string) => cachedGlyphWidth(r, font, text)
  const text = fitText(name, HOVER_CHIP_MAX_TEXT_WIDTH, measure)
  const width = measure(text) + HOVER_CHIP_PADDING_X * 2
  const bottom = -HOVER_CHIP_GAP
  const top = bottom - HOVER_CHIP_HEIGHT
  const transform = frameLabelPlacement(node, graph, overlays.rotationPreview)

  canvas.save()
  canvas.concat(labelScreenMatrix(transform, r))
  r.auxFill.setColor(r.outlineColor(node, graph))
  canvas.drawRRect(
    r.ck.RRectXY(r.ck.LTRBRect(0, top, width, bottom), HOVER_CHIP_RADIUS, HOVER_CHIP_RADIUS),
    r.auxFill
  )
  r.auxFill.setColor(r.outlineForegroundColor(node, graph))
  canvas.drawText(text, HOVER_CHIP_PADDING_X, top + HOVER_CHIP_TEXT_OFFSET_Y, r.auxFill, font)
  canvas.restore()
}
