import type { Canvas } from '@open-pencil/canvaskit'
import type { Color } from '@open-pencil/scene-graph/primitives'

import type { SkiaRenderer } from '#core/canvas/renderer/skia'

import { agentMarkWidth } from './agent-mark'
import { drawLabelText, GLYPH_GAP, MARK_SIZE, presenceInk, type LabelParts } from './label-text'
import { resetPaints, rgba } from './paint'
import { drawRim, fillBevel, uprightFrame } from './shading'
import { presenceStyle } from './style'
import { presenceText } from './text'

/*
 * Forevector: a name tab, as the editing label sets on a frame's top edge: the person's colour
 * in the bevel with their name, or an agent's mark and name, in the cursor labels' family.
 */

/** Who a name tab names: a person, or an agent with its mark. */
export interface TabSubject {
  readonly name: string
  readonly color: Color
  readonly agent: boolean
  /** The AI system's logo an agent's mark shows (`agent-logos.ts`), or none for the agent glyph. */
  readonly logo?: string
}

/** How a name tab is set: its height, corners, padding and type size. */
export interface TabLook {
  readonly height: number
  readonly radius: number
  readonly paddingX: number
  readonly fontSize: number
  /** Longer names end with an ellipsis. */
  readonly maxNameWidth: number
}

function tabParts(r: SkiaRenderer, subject: TabSubject, look: TabLook, ink: Color): LabelParts {
  const name = presenceText(r, subject.name, {
    size: look.fontSize,
    weight: 600,
    color: rgba(r, ink),
    maxWidth: look.maxNameWidth
  })
  const glyph = subject.agent ? agentMarkWidth(look.fontSize * MARK_SIZE) + GLYPH_GAP - 1 : 0
  const logo = subject.agent ? subject.logo : undefined
  return { name, detail: null, glyph, logo, width: glyph + (name?.width ?? 0) }
}

/** How wide `subject`'s name tab draws, or null before the canvas has its fonts. */
export function measureNameTab(r: SkiaRenderer, subject: TabSubject, look: TabLook): number | null {
  const parts = tabParts(r, subject, look, presenceInk(subject.color))
  if (!parts.name) return null
  return Math.ceil(parts.width + look.paddingX * 2)
}

/**
 * A name tab in the cursor labels' family: the person's colour in the bevel with their name, its
 * bottom edge square so it sits on the line below it, with its top-left at `x`, `y`.
 */
export function drawNameTab(
  r: SkiaRenderer,
  canvas: Canvas,
  x: number,
  y: number,
  subject: TabSubject,
  look: TabLook
): void {
  const ink = presenceInk(subject.color)
  const parts = tabParts(r, subject, look, ink)
  if (!parts.name) return
  const width = Math.ceil(parts.width + look.paddingX * 2)
  const radius = Math.min(look.radius, look.height / 2)
  const tab = Float32Array.of(
    x,
    y,
    x + width,
    y + look.height,
    radius,
    radius,
    radius,
    radius,
    0,
    0,
    0,
    0
  )
  const bevel = presenceStyle().bevel
  if (bevel) {
    // Set on the frame's edge, so no lift: only its rim and its lit fill.
    drawRim(r, canvas, { rrect: tab }, bevel)
    fillBevel(r, canvas, { rrect: tab }, subject.color, uprightFrame(y, y + look.height), bevel)
    resetPaints(r)
  } else {
    r.auxFill.setColor(rgba(r, subject.color))
    canvas.drawRRect(tab, r.auxFill)
  }
  drawLabelText(r, canvas, parts, x + look.paddingX, y, look.height, look.fontSize, ink, 1)
}
