import type { Canvas, Path } from '@open-pencil/canvaskit'
import { WHITE } from '@open-pencil/scene-graph/constants'
import type { Color, Rect } from '@open-pencil/scene-graph/primitives'

import type { PresenceCursor, SkiaRenderer } from '#core/canvas/renderer/skia'

import { clearOfPointer, extentAlong, screenDown, tiltMatrix, turnPoint } from './clearance'
import { drawLabelText, labelParts, presenceInk } from './label-text'
import {
  buildPath,
  resetPaints,
  rgba,
  rrect,
  setStroke,
  shadowFill,
  shadowStroke,
  underShadow
} from './paint'
import {
  DROP_CENTER,
  DROP_RADIUS,
  HAIRLINE_SHAFT,
  pointerShape,
  type PointerShape
} from './pointer'
import {
  bevelShader,
  drawLift,
  drawRim,
  fillBevel,
  uprightFrame,
  type BevelFrame,
  type BevelShape,
  type PresenceBevel
} from './shading'
import { presenceStyle, type PresenceStyle } from './style'
import { drawPresenceText, presenceText } from './text'

/*
 * Forevector: one person's or agent's cursor on the canvas, in screen pixels: the pointer in their
 * colour with a light ring and a layered shadow, and the name label that hangs off it, or, while
 * they chat, a bubble with their message, all in the controls' semi-3D bevel. Moving, the pointer
 * leans about its tip and the label and bubble trail a little behind, clear of it. An agent
 * wears its owner's colour in the same family, with a hollow pointer, the app's agent mark before
 * its name, and what it works on after it.
 */

/** A typing caret: this wide, and a little taller than the text's x-height. */
const CARET_WIDTH = 1.5
/** The least room between the pointer's ring and its label or bubble, however they move. */
export const LABEL_CLEARANCE = 1.5

type Phase = 'shadow' | 'ring' | 'fill'
const PHASES: readonly Phase[] = ['shadow', 'ring', 'fill']

/** A pointer as it is drawn now: its shape, and screen down in its own (tilted) frame. */
export interface PointerPose {
  readonly shape: PointerShape
  readonly tilt: number
  readonly frame: BevelFrame
}

export function pointerPose(cursor: PresenceCursor, style: PresenceStyle): PointerPose {
  const shape = pointerShape(style.pointer.form, cursor.kind === 'agent', style)
  const tilt = style.pointer.lean ? (cursor.tilt ?? 0) : 0
  const down = screenDown(tilt)
  return { shape, tilt, frame: { down, ...extentAlong(shape.hull, down) } }
}

/** A hollow pointer in the bevel: its coloured edge lit from above, round a pale body. */
function fillHollow(
  r: SkiaRenderer,
  canvas: Canvas,
  fill: Path,
  color: Color,
  edge: number,
  frame: BevelFrame,
  bevel: PresenceBevel
) {
  const shader = bevelShader(r, color, frame, bevel)
  const stroke = setStroke(r, edge * 2, r.ck.Color4f(0, 0, 0, 1))
  stroke.setShader(shader)
  canvas.drawPath(fill, stroke)
  stroke.setShader(null)
  shader.delete()
  fillBevel(r, canvas, { path: fill }, WHITE, frame, bevel)
}

/** A pointer's paths for one phase, and how far its ring reaches past them. */
interface PointerPaths {
  readonly fill: Path | null
  readonly strokes: readonly Path[]
  readonly ring: number
  /** A hollow pointer's coloured edge, outside its pale body, which its ring goes round. */
  readonly edge: number
}

/** The pointer's shadow: the bevel's layered lift, or the style's own soft shadow. */
function pointerShadow(
  r: SkiaRenderer,
  canvas: Canvas,
  style: PresenceStyle,
  frame: BevelFrame,
  paths: PointerPaths
) {
  const { fill, strokes, ring, edge } = paths
  if (style.bevel && fill) {
    drawLift(r, canvas, { path: fill }, frame, style.bevel, ring + edge)
    return
  }
  const { shadow, contact, stroke: width } = style.pointer
  const outer = (ring + edge) * 2
  canvas.save()
  canvas.translate(frame.down.x * shadow.dy, frame.down.y * shadow.dy)
  if (fill) {
    canvas.drawPath(fill, shadowFill(r, shadow.blur, shadow.alpha))
    canvas.drawPath(fill, shadowStroke(r, outer, shadow.blur, shadow.alpha))
  }
  for (const path of strokes) {
    canvas.drawPath(path, shadowStroke(r, width + ring * 2, shadow.blur, shadow.alpha))
  }
  canvas.restore()
  if (fill && contact > 0) canvas.drawPath(fill, shadowStroke(r, outer + 1, 1, contact))
}

/** The pointer's white ring, with the bevel's crisp rim outside it. */
function pointerRing(r: SkiaRenderer, canvas: Canvas, style: PresenceStyle, paths: PointerPaths) {
  const { fill, strokes, ring, edge } = paths
  if (style.bevel && fill) drawRim(r, canvas, { path: fill }, style.bevel, ring + edge)
  if (fill) canvas.drawPath(fill, setStroke(r, (ring + edge) * 2, r.ck.WHITE))
  for (const path of strokes) {
    canvas.drawPath(path, setStroke(r, style.pointer.stroke + ring * 2, r.ck.WHITE))
  }
}

/** The pointer in the person's colour: lit in the bevel, or flat. */
function pointerFill(
  r: SkiaRenderer,
  canvas: Canvas,
  cursor: PresenceCursor,
  style: PresenceStyle,
  frame: BevelFrame,
  paths: PointerPaths
) {
  const { fill, strokes, edge } = paths
  const color = rgba(r, cursor.color)
  const hollow = edge > 0
  if (fill && style.bevel) {
    if (hollow) fillHollow(r, canvas, fill, cursor.color, edge, frame, style.bevel)
    else fillBevel(r, canvas, { path: fill }, cursor.color, frame, style.bevel)
  } else if (fill) {
    if (hollow) {
      canvas.drawPath(fill, setStroke(r, edge * 2, color))
      r.auxFill.setColor(r.ck.WHITE)
    } else r.auxFill.setColor(color)
    canvas.drawPath(fill, r.auxFill)
  }
  const dash = cursor.kind === 'agent' && style.pointer.agent === 'dashed' ? [2.5, 2.5] : undefined
  strokes.forEach((path, index) =>
    canvas.drawPath(path, setStroke(r, style.pointer.stroke, color, index === 0 ? dash : undefined))
  )
}

/** One phase of the pointer at the origin, in its own frame: its shadow, its ring, or its fill. */
function drawPointer(
  r: SkiaRenderer,
  canvas: Canvas,
  cursor: PresenceCursor,
  style: PresenceStyle,
  pose: PointerPose,
  phase: Phase
) {
  const { shape, frame } = pose
  const hollow = cursor.kind === 'agent' && style.pointer.agent === 'hollow'
  const fill = shape.fill ? buildPath(r, shape.fill) : null
  const strokes = shape.strokes.map((steps) => buildPath(r, steps))
  const paths = { fill, strokes, ring: style.pointer.ring, edge: hollow ? 1.5 : 0 }
  try {
    if (phase === 'shadow') pointerShadow(r, canvas, style, frame, paths)
    else if (phase === 'ring') pointerRing(r, canvas, style, paths)
    else pointerFill(r, canvas, cursor, style, frame, paths)
  } finally {
    resetPaints(r)
    fill?.delete()
    for (const path of strokes) path.delete()
  }
}

/** A label or bubble's box in the bevel: its lift, rim and lit fill; flat without a bevel. */
function drawBox(
  r: SkiaRenderer,
  canvas: Canvas,
  box: BevelShape,
  rect: Rect,
  color: Color,
  style: PresenceStyle,
  lift: { readonly dy: number; readonly blur: number; readonly alpha: number }
) {
  const bevel = style.bevel
  const frame = uprightFrame(rect.y, rect.y + rect.height)
  if (bevel) {
    drawLift(r, canvas, box, frame, bevel, 0, lift.alpha)
    drawRim(r, canvas, box, bevel)
    fillBevel(r, canvas, box, color, frame, bevel)
    resetPaints(r)
    return
  }
  const { shadow } = style.pointer
  canvas.save()
  canvas.translate(0, shadow.dy * lift.dy)
  const paint = shadowFill(r, shadow.blur * lift.blur, shadow.alpha * lift.alpha)
  if ('path' in box) canvas.drawPath(box.path, paint)
  else canvas.drawRRect(box.rrect, paint)
  canvas.restore()
  resetPaints(r)
  r.auxFill.setColor(rgba(r, color))
  if ('path' in box) canvas.drawPath(box.path, r.auxFill)
  else canvas.drawRRect(box.rrect, r.auxFill)
}

/**
 * The capsule a joined label makes with the drop: its round end is the drop's own, and idle it
 * folds back into the drop, `shown` from 0 to 1.
 */
function drawCapsule(
  r: SkiaRenderer,
  canvas: Canvas,
  cursor: PresenceCursor,
  style: PresenceStyle,
  shown: number,
  phase: Phase
) {
  if (shown <= 0 || !cursor.name) return
  const { label, pointer } = style
  const ink = presenceInk(cursor.color)
  const parts = labelParts(r, cursor, style, ink)
  const height = label.height
  const left = DROP_CENTER.x - DROP_RADIUS
  const textStart = DROP_CENTER.x + DROP_RADIUS + 1
  const full = textStart - left + parts.width + label.paddingX
  const width = 2 * DROP_RADIUS + (full - 2 * DROP_RADIUS) * shown
  const rect = { x: left, y: DROP_CENTER.y - height / 2, width, height }
  const capsule = rrect(r, rect, height / 2)
  try {
    if (phase === 'shadow') {
      underShadow(canvas, pointer.shadow.dy, () =>
        canvas.drawRRect(capsule, shadowFill(r, pointer.shadow.blur, pointer.shadow.alpha))
      )
    } else if (phase === 'ring') {
      canvas.drawRRect(capsule, setStroke(r, pointer.ring * 2, r.ck.WHITE))
    } else {
      r.auxFill.setColor(rgba(r, cursor.color))
      canvas.drawRRect(capsule, r.auxFill)
      canvas.save()
      canvas.clipRRect(capsule, r.ck.ClipOp.Intersect, true)
      drawLabelText(r, canvas, parts, textStart, rect.y, height, label.fontSize, ink, shown)
      canvas.restore()
    }
  } finally {
    resetPaints(r)
  }
}

/**
 * Where a label or bubble that rests at `rect` sits now: trailed behind its place, and kept
 * clear of the pointer however it leans.
 */
export function placeBesidePointer(
  rect: Rect,
  cursor: Pick<PresenceCursor, 'trail'>,
  style: PresenceStyle,
  pose: Pick<PointerPose, 'shape' | 'tilt'>
): Rect {
  const trail = style.pointer.lean ? cursor.trail : undefined
  if (!trail && pose.tilt === 0) return rect
  const moved = trail ? { ...rect, x: rect.x + trail.x, y: rect.y + trail.y } : rect
  const hull = pose.shape.hull.map((point) => turnPoint(point, pose.tilt))
  return clearOfPointer(moved, hull, style.pointer.ring + LABEL_CLEARANCE)
}

/** Folds `rect` toward its corner as `shown` goes from 1 to 0, inside a layer that fades it. */
function beginFold(r: SkiaRenderer, canvas: Canvas, rect: Rect, shown: number, least: number) {
  if (shown >= 1) return
  const scale = least + (1 - least) * shown
  canvas.translate(rect.x, rect.y)
  canvas.scale(scale, scale)
  canvas.translate(-rect.x, -rect.y)
  r.auxFill.setColor(r.ck.Color4f(0, 0, 0, shown))
  canvas.saveLayer(r.auxFill)
}

/** The name label off the pointer, `shown` from 0 (folded away) to 1. */
function drawLabel(
  r: SkiaRenderer,
  canvas: Canvas,
  cursor: PresenceCursor,
  style: PresenceStyle,
  pose: PointerPose,
  shown: number
) {
  if (shown <= 0 || !cursor.name) return
  const { label } = style
  const ink = presenceInk(cursor.color)
  const parts = labelParts(r, cursor, style, ink)
  const height = label.height
  const radius = label.radius === 'pill' ? height / 2 : label.radius
  const rest = {
    x: label.offset.x,
    y: label.offset.y,
    width: Math.ceil(parts.width + label.paddingX * 2),
    height
  }
  const rect = placeBesidePointer(rest, cursor, style, pose)
  canvas.save()
  beginFold(r, canvas, rect, shown, 0.85)
  const box = rrect(r, rect, radius)
  drawBox(r, canvas, { rrect: box }, rect, cursor.color, style, { dy: 0.8, blur: 1, alpha: 0.75 })
  drawLabelText(r, canvas, parts, rect.x + label.paddingX, rect.y, height, label.fontSize, ink, 1)
  if (shown < 1) canvas.restore()
  canvas.restore()
}

/**
 * Where the chat bubble's top-left corner sits from the tip at rest, so a person's own bubble,
 * drawn by the page at their pointer, sits where everyone else sees it.
 */
export function presenceBubbleOrigin(style: PresenceStyle = presenceStyle()) {
  if (style.label.joined) return { x: DROP_CENTER.x - DROP_RADIUS, y: DROP_CENTER.y - 2 }
  if (style.pointer.form === 'hairline') return { x: HAIRLINE_SHAFT - 1, y: HAIRLINE_SHAFT - 1 }
  return style.label.offset
}

/** The cursor chat bubble: the name small on top, the message below, a caret while typing. */
function drawChat(
  r: SkiaRenderer,
  canvas: Canvas,
  cursor: PresenceCursor,
  style: PresenceStyle,
  pose: PointerPose
) {
  const chat = cursor.chat
  if (!chat || chat.opacity <= 0) return
  const { chat: look, pointer } = style
  const ink = presenceInk(cursor.color)
  const inner = look.maxWidth - look.paddingX * 2
  const name = presenceText(r, cursor.name, {
    size: look.nameSize,
    weight: 600,
    color: rgba(r, ink),
    maxWidth: inner
  })
  const message = presenceText(r, chat.text, {
    size: look.fontSize,
    weight: 400,
    color: rgba(r, ink),
    lineHeight: look.lineHeight,
    maxWidth: inner,
    maxLines: look.maxLines
  })
  const nameHeight = name ? name.height + 2 : 0
  const messageHeight = message?.height ?? look.lineHeight
  const caret = chat.typing ? CARET_WIDTH + 2 : 0
  const contentWidth = Math.max(name?.width ?? 0, (message?.width ?? 0) + caret, 24)
  const origin = presenceBubbleOrigin(style)
  const rest = {
    x: origin.x,
    y: origin.y,
    width: Math.ceil(contentWidth + look.paddingX * 2),
    height: Math.ceil(look.paddingY * 2 + nameHeight + messageHeight)
  }
  const rect = placeBesidePointer(rest, cursor, style, pose)
  canvas.save()
  beginFold(r, canvas, rect, chat.opacity, 0.94)
  const box = rrect(r, rect, look.radius)
  if (style.label.joined) {
    underShadow(canvas, pointer.shadow.dy * 1.4, () =>
      canvas.drawRRect(box, shadowFill(r, pointer.shadow.blur * 1.6, pointer.shadow.alpha * 0.8))
    )
    canvas.drawRRect(box, setStroke(r, pointer.ring * 2, r.ck.WHITE))
    resetPaints(r)
    r.auxFill.setColor(rgba(r, cursor.color))
    canvas.drawRRect(box, r.auxFill)
  } else {
    drawBox(r, canvas, { rrect: box }, rect, cursor.color, style, {
      dy: 1.4,
      blur: 1.6,
      alpha: 0.8
    })
  }
  const textX = rect.x + look.paddingX
  let textY = rect.y + look.paddingY
  if (name) {
    drawPresenceText(r, canvas, name, textX, textY)
    textY += nameHeight
  }
  if (message) drawPresenceText(r, canvas, message, textX, textY)
  if (chat.typing) {
    const caretHeight = look.fontSize * 1.15
    const caretX = textX + (message?.lastLineEnd ?? 0) + 1
    const caretY = textY + (message ? message.lastLineTop : 0) + (look.lineHeight - caretHeight) / 2
    r.auxFill.setColor(rgba(r, ink, 0.85))
    canvas.drawRect(r.ck.XYWHRect(caretX, caretY, CARET_WIDTH, caretHeight), r.auxFill)
  }
  if (chat.opacity < 1) canvas.restore()
  canvas.restore()
}

/**
 * Draws a cursor with its tip at `x`, `y` on screen: its pointer and name label, then its chat
 * bubble, or only one of them (`part`), so every bubble can go over every pointer. The pointer
 * leans about its tip, which stays on `x`, `y`.
 */
export function drawPresenceCursor(
  r: SkiaRenderer,
  canvas: Canvas,
  x: number,
  y: number,
  cursor: PresenceCursor,
  style: PresenceStyle = presenceStyle(),
  part: 'pointer' | 'chat' | 'all' = 'all'
): void {
  const opacity = cursor.opacity ?? 1
  if (opacity <= 0) return
  if (part === 'chat' && !cursor.chat) return
  const pose = pointerPose(cursor, style)
  canvas.save()
  canvas.translate(x, y)
  if (opacity < 1) {
    r.auxFill.setColor(r.ck.Color4f(0, 0, 0, opacity))
    canvas.saveLayer(r.auxFill)
  }
  if (part !== 'chat') {
    const chatShown = cursor.chat?.opacity ?? 0
    const labelShown = (cursor.label ?? 1) * (1 - chatShown)
    canvas.save()
    if (pose.tilt !== 0) canvas.concat(tiltMatrix(pose.tilt))
    for (const phase of PHASES) {
      drawPointer(r, canvas, cursor, style, pose, phase)
      // A joined capsule is the pointer's own body: its shadow, ring and fill go with the drop's.
      if (style.label.joined) drawCapsule(r, canvas, cursor, style, labelShown, phase)
    }
    canvas.restore()
    if (!style.label.joined) drawLabel(r, canvas, cursor, style, pose, labelShown)
  }
  if (part !== 'pointer') drawChat(r, canvas, cursor, style, pose)
  if (opacity < 1) canvas.restore()
  canvas.restore()
}
