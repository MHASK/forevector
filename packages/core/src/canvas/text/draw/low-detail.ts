import type { Canvas } from '@open-pencil/canvaskit'
import type { Fill, SceneNode } from '@open-pencil/scene-graph'
import {
  textDecorationOverflow,
  unionVisualBounds,
  type VisualBounds
} from '@open-pencil/scene-graph/geometry'
import { textLinesReach } from '@open-pencil/scene-graph/text'

import type { SkiaRenderer } from '#core/canvas/renderer/skia'
import { canDrawSavedText, drawDerivedText } from '#core/canvas/text/derived'
import { savedTextInk } from '#core/canvas/text/ink-bounds'
import { DEFAULT_FONT_SIZE } from '#core/constants'

/**
 * Forevector: text whose largest letters come out smaller than this many device pixels is drawn
 * without being shaped: from its saved glyphs, or as a bar for each line. Below it no letter can
 * be told apart, and shaping thousands of texts made a zoomed-out page slow to draw.
 */
export const LOW_DETAIL_TEXT_PX = 2

/** Below this many device pixels a text's saved glyphs cost more to draw than they show. */
const LINE_BAR_TEXT_PX = 1

/**
 * The detail a tile draws at, by renderer, while it records or draws its chunks, and the finest
 * detail what was recorded since holds for. None outside a tile, so exports and every other
 * drawing shape all their text; a layer thumbnail draws at its own detail, as a tile does.
 */
const tiles = new WeakMap<SkiaRenderer, { detail: number; validUpTo: number }>()

/**
 * How many scopes are open that take text bounds without shaping: a renderer indexing its page,
 * or recording a tile below 100%. Bounds there only cull and place what is drawn, so they may be
 * larger than the ink. Not kept per renderer: the editor measures text with whichever of its
 * renderers it measures with, rarely the one drawing, and every scope is synchronous.
 */
let estimating = 0

/** Draws text for a tile at `detail` device pixels per unit until the returned call. */
export function enterTileTextDetail(renderer: SkiaRenderer, detail: number): () => void {
  const previous = tiles.get(renderer)
  tiles.set(renderer, { detail, validUpTo: Number.POSITIVE_INFINITY })
  const estimates = detail < 1
  if (estimates) estimating++
  return () => {
    if (estimates) estimating--
    if (previous) tiles.set(renderer, previous)
    else tiles.delete(renderer)
  }
}

/** The detail the tile being drawn shows text at; Infinity outside a tile. */
export function tileTextDetail(renderer: SkiaRenderer): number {
  return tiles.get(renderer)?.detail ?? Number.POSITIVE_INFINITY
}

/**
 * Runs `record` and returns, with what it recorded, the finest detail it holds for: text drawn
 * without shaping is shaped again once a tile shows it where its letters can be read. Infinity
 * when it drew all its text shaped.
 */
export function measureTextDetail<T>(
  renderer: SkiaRenderer,
  record: () => T
): { recorded: T; validUpTo: number } {
  const tile = tiles.get(renderer)
  if (!tile) return { recorded: record(), validUpTo: Number.POSITIVE_INFINITY }
  const outer = tile.validUpTo
  tile.validUpTo = Number.POSITIVE_INFINITY
  try {
    const recorded = record()
    return { recorded, validUpTo: tile.validUpTo }
  } finally {
    tile.validUpTo = Math.min(outer, tile.validUpTo)
  }
}

/**
 * Tells the tile being recorded that what it drew holds only below `validUpTo`, as a picture
 * replayed into it that drew its text unshaped does.
 */
export function noteTextDetail(renderer: SkiaRenderer, validUpTo: number): void {
  const tile = tiles.get(renderer)
  if (tile) tile.validUpTo = Math.min(tile.validUpTo, validUpTo)
}

function largestFontSize(node: SceneNode): number {
  let size = node.fontSize || DEFAULT_FONT_SIZE
  for (const run of node.styleRuns) size = Math.max(size, run.style.fontSize ?? 0)
  return size
}

/**
 * The largest font size of `node`, and the tile's detail, when it is drawn without shaping where
 * a tile draws it now, or null. Only below 100%: from there up every text is shaped, as it always was, and draws the same.
 */
function lowDetailFontSize(
  r: SkiaRenderer,
  node: SceneNode
): { fontSize: number; detail: number } | null {
  const tile = tiles.get(r)
  if (!tile || tile.detail >= 1) return null
  // Edited and path text keep their own drawing; their caret and curve need the real layout.
  if (r.editingTextId === node.id || node.textPathData !== null) return null
  const size = largestFontSize(node)
  if (size * tile.detail >= LOW_DETAIL_TEXT_PX) return null
  tile.validUpTo = Math.min(tile.validUpTo, LOW_DETAIL_TEXT_PX / size)
  return { fontSize: size, detail: tile.detail }
}

function lineHeight(node: SceneNode, fontSize: number): number {
  const length = node.lineHeight
  if (length?.unit === 'PIXELS' && length.value > 0) return length.value
  if (length?.unit === 'PERCENT' && length.value > 0) return (fontSize * length.value) / 100
  return fontSize * 1.2
}

/** A bar where each line's letters would be, about as dark as they are on average. */
function drawLineBars(r: SkiaRenderer, canvas: Canvas, node: SceneNode, fontSize: number): void {
  const height = lineHeight(node, fontSize)
  const lines = Math.max(1, Math.round(node.height / height))
  const barHeight = fontSize * 0.4
  for (let line = 0; line < lines; line++) {
    const top = line * height + (height - barHeight) / 2
    const width = line === lines - 1 && lines > 1 ? node.width * 0.6 : node.width
    canvas.drawRect(r.ck.XYWHRect(0, top, width, barHeight), r.fillPaint)
  }
}

/** Whether `node` is drawn without shaping where a tile draws it now. */
export function drawsLowDetailText(r: SkiaRenderer, node: SceneNode): boolean {
  return lowDetailFontSize(r, node) !== null
}

/**
 * Draws `node` without shaping when its letters are too small to read where a tile draws it:
 * its saved glyphs, or a bar per line where even they would not show. False when it is drawn as
 * usual.
 */
export function drawLowDetailText(
  r: SkiaRenderer,
  canvas: Canvas,
  node: SceneNode,
  fill?: Fill
): boolean {
  const low = lowDetailFontSize(r, node)
  if (low === null) return false
  const glyphs = low.fontSize * low.detail >= LINE_BAR_TEXT_PX && canDrawSavedText(node, fill)
  if (glyphs && drawDerivedText(r, canvas, node, fill)) return true
  drawLineBars(r, canvas, node, low.fontSize)
  return true
}

/** Runs `fn` with text bounds taken without shaping where they can be (`estimatedTextInk`). */
export function withEstimatedTextInk<T>(fn: () => T): T {
  estimating++
  try {
    return fn()
  } finally {
    estimating--
  }
}

/**
 * Whether text bounds are taken without shaping now: while a page is indexed, and in a tile
 * below 100%, whose text is not shaped either. Exports and every other caller shape.
 */
export function estimatesTextInk(): boolean {
  return estimating > 0
}

/**
 * Where `node` may draw ink, found without shaping it: its saved glyphs and its box, with the
 * lines and decoration a fixed box lets run past it, grown by half its largest font size for
 * what live layout places differently. Never smaller than its ink, so drawing culls nothing it
 * shows; undefined for text with no saved glyphs, set on a path, or being edited.
 */
export function estimatedTextInk(r: SkiaRenderer, node: SceneNode): VisualBounds | undefined {
  if (!node.derivedTextGlyphs?.length || node.textPathData !== null) return undefined
  if (r.editingTextId === node.id) return undefined
  const lines = textLinesReach(node)
  const box: VisualBounds = {
    minX: 0,
    minY: lines.minY,
    maxX: node.width,
    maxY: lines.maxY + textDecorationOverflow(node)
  }
  const reach = unionVisualBounds(box, savedTextInk(r, node)) ?? box
  const margin = largestFontSize(node) / 2
  return {
    minX: reach.minX - margin,
    minY: reach.minY - margin,
    maxX: reach.maxX + margin,
    maxY: reach.maxY + margin
  }
}
