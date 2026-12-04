import type { Canvas, Color } from '@open-pencil/canvaskit'
import type { SceneGraph, SceneNode } from '@open-pencil/scene-graph'

import type { SkiaRenderer } from '#core/canvas/renderer/skia'

import type { LabelLayout } from './layout'

/**
 * Forevector: a short note after a top-level frame's name and status, where Dev Mode's status
 * sits: the number of the open task on it and its stage's glyph (`#4 ◐`). The app says what a
 * frame's note is (`setFrameNotes`); core only draws it, in the name's own colour, and leaves it
 * out when the frame is too narrow to hold it after the name.
 */

/** The stage glyphs, as the app's Board draws them (`WorkStageIcon`). */
export type FrameNoteGlyph = 'backlog' | 'in-progress' | 'in-review' | 'done' | 'canceled'

export interface FrameNote {
  readonly text: string
  readonly glyph: FrameNoteGlyph | null
}

/** A frame's note in a graph, or null for none. Called as frames are drawn, so it must be quick. */
export type FrameNotes = (graph: SceneGraph, node: SceneNode) => FrameNote | null

let notes: FrameNotes | null = null

/** Sets what a frame's note is; null takes every note off. */
export function setFrameNotes(next: FrameNotes | null): void {
  notes = next
}

/** Space between the name (and its status) and the note, and between the note's parts. */
const NOTE_GAP = 6
const GLYPH_GAP = 4
const GLYPH_RADIUS = 4.5
const GLYPH_STROKE = 1.2

function drawGlyph(
  r: SkiaRenderer,
  canvas: Canvas,
  glyph: FrameNoteGlyph,
  cx: number,
  cy: number,
  color: Color
): void {
  const stroke = r.auxStroke
  const fill = r.auxFill
  stroke.setColor(color)
  stroke.setStrokeWidth(GLYPH_STROKE)
  fill.setColor(color)
  const radius = GLYPH_RADIUS - GLYPH_STROKE / 2
  const dash = glyph === 'backlog' ? r.ck.PathEffect.MakeDash([1.4, 1.4], 0) : null
  stroke.setPathEffect(dash)
  canvas.drawCircle(cx, cy, radius, stroke)
  stroke.setPathEffect(null)
  dash?.delete()
  const oval = r.ck.LTRBRect(cx - radius, cy - radius, cx + radius, cy + radius)
  if (glyph === 'in-progress') canvas.drawArc(oval, -90, 180, true, fill)
  else if (glyph === 'in-review') canvas.drawArc(oval, -90, 270, true, fill)
  else if (glyph === 'done') {
    const s = radius * 0.5
    const path = new r.ck.PathBuilder()
    path.moveTo(cx - s, cy)
    path.lineTo(cx - s * 0.25, cy + s * 0.75)
    path.lineTo(cx + s, cy - s * 0.6)
    const check = path.detachAndDelete()
    canvas.drawPath(check, stroke)
    check.delete()
  } else if (glyph === 'canceled') {
    const s = radius * 0.45
    canvas.drawLine(cx - s, cy - s, cx + s, cy + s, stroke)
    canvas.drawLine(cx - s, cy + s, cx + s, cy - s, stroke)
  }
}

/**
 * Draws a frame's note after `after` pixels of its label (its name and status), in the label's
 * space and colour (asked for only when there is a note), when `screenWidth` has room for it.
 * Returns where the label ends now, so what follows (who is editing, `editing.ts`) goes after it.
 */
export function drawFrameNote(
  r: SkiaRenderer,
  canvas: Canvas,
  graph: SceneGraph,
  node: SceneNode,
  label: { layout: LabelLayout; after: number; screenWidth: number; color: () => Color }
): number {
  const note = notes?.(graph, node)
  const provider = r.fontProvider
  if (!note || !provider) return label.after
  const { layout, screenWidth } = label
  const color = label.color()
  const x = layout.text.x + label.after + NOTE_GAP
  if (x >= screenWidth) return label.after
  const textWidth = r.labelParagraphCache.draw(
    r.ck,
    canvas,
    provider,
    note.text,
    layout.fontSize,
    screenWidth - x,
    color,
    r.fontGeneration,
    x,
    layout.text.y,
    layout.fontWeight
  )
  if (!note.glyph) return x + textWidth - layout.text.x
  const cx = x + textWidth + GLYPH_GAP + GLYPH_RADIUS
  if (cx + GLYPH_RADIUS > screenWidth) return x + textWidth - layout.text.x
  drawGlyph(r, canvas, note.glyph, cx, layout.text.y + layout.fontSize / 2 + 1, color)
  return cx + GLYPH_RADIUS - layout.text.x
}
