import type { Canvas } from '@open-pencil/canvaskit'
import { readableForeground } from '@open-pencil/scene-graph/color'
import { WHITE } from '@open-pencil/scene-graph/constants'
import type { Color } from '@open-pencil/scene-graph/primitives'

import type { PresenceCursor, SkiaRenderer } from '#core/canvas/renderer/skia'

import { agentMarkWidth, drawAgentMark } from './agent-mark'
import { rgba } from './paint'
import type { PresenceStyle } from './style'
import { drawPresenceText, presenceText, type PresenceText } from './text'

/*
 * Forevector: the text in a cursor's label and a name tab: white or ink on the person's colour,
 * the app's agent mark before an agent's name, and what it works on after it.
 */

/** The dark text a light colour takes: near black, softer than pure black on a bright fill. */
const INK: Color = { r: 0.07, g: 0.07, b: 0.08, a: 1 }
/** The agent mark's size against the label's type, and the space after it. */
export const MARK_SIZE = 1.05
export const GLYPH_GAP = 4
/** The space between an agent's name and its task. */
const DETAIL_GAP = 6
const DETAIL_MAX_WIDTH = 150

/** The text colour that reads on a person's colour: white, or ink on a light one. */
export function presenceInk(color: Color): Color {
  return readableForeground(color) === WHITE ? WHITE : INK
}

export interface LabelParts {
  name: PresenceText | null
  detail: PresenceText | null
  /** The space the agent mark takes with its gap, 0 for a person. */
  glyph: number
  /** The AI system's logo the agent mark shows (`agent-logos.ts`), or none for the agent glyph. */
  logo?: string
  width: number
}

export function labelParts(
  r: SkiaRenderer,
  cursor: PresenceCursor,
  style: PresenceStyle,
  ink: Color
): LabelParts {
  const { label } = style
  const shown = label.uppercase ? cursor.name.toLocaleUpperCase() : cursor.name
  const name = presenceText(r, shown, {
    size: label.fontSize,
    weight: label.fontWeight,
    color: rgba(r, ink),
    letterSpacing: label.letterSpacing,
    maxWidth: label.maxWidth
  })
  const agent = cursor.kind === 'agent'
  // The task in the same ink as the name, set lighter, so it reads on every colour.
  const detail =
    agent && cursor.detail
      ? presenceText(r, cursor.detail, {
          size: label.fontSize,
          weight: 400,
          color: rgba(r, ink),
          maxWidth: DETAIL_MAX_WIDTH
        })
      : null
  const glyph = agent ? agentMarkWidth(label.fontSize * MARK_SIZE) + GLYPH_GAP : 0
  const width = glyph + (name?.width ?? 0) + (detail ? DETAIL_GAP + detail.width : 0)
  return { name, detail, glyph, logo: agent ? cursor.logo : undefined, width }
}

/** Draws a label's agent mark, name and task from `x`, centred on a row `height` tall at `y`. */
export function drawLabelText(
  r: SkiaRenderer,
  canvas: Canvas,
  parts: LabelParts,
  x: number,
  y: number,
  height: number,
  fontSize: number,
  ink: Color,
  alpha: number
) {
  if (alpha <= 0) return
  if (alpha < 1) {
    r.auxFill.setColor(r.ck.Color4f(0, 0, 0, alpha))
    canvas.saveLayer(r.auxFill)
  }
  let left = x
  if (parts.glyph > 0) {
    const size = fontSize * MARK_SIZE
    drawAgentMark(r, canvas, left, y + (height - size) / 2, size, rgba(r, ink), parts.logo)
    left += parts.glyph
  }
  if (parts.name) {
    drawPresenceText(r, canvas, parts.name, left, y + (height - parts.name.height) / 2)
    left += parts.name.width
  }
  if (parts.detail) {
    drawPresenceText(
      r,
      canvas,
      parts.detail,
      left + DETAIL_GAP,
      y + (height - parts.detail.height) / 2
    )
  }
  if (alpha < 1) canvas.restore()
}
