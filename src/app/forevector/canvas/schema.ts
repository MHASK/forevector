/**
 * The shapes a canvas project's manifest entries must have: an artboard's place on the canvas,
 * and a note's (a title, sticky note, section or slice). Read from `canvas.json` and from other
 * browsers in a live room.
 */
import * as v from 'valibot'

export const boardSchema = v.looseObject({
  x: v.number(),
  y: v.number(),
  w: v.number(),
  h: v.number(),
  title: v.optional(v.string()),
  is_interactive: v.optional(v.boolean()),
  component: v.optional(v.string()),
  state: v.optional(v.string())
})
export const noteSchema = v.looseObject({
  kind: v.optional(v.string()),
  text: v.fallback(v.string(), ''),
  x: v.number(),
  y: v.number(),
  w: v.optional(v.number()),
  maxW: v.optional(v.number()),
  textWidth: v.optional(v.number()),
  h: v.optional(v.number()),
  color: v.optional(v.string()),
  family: v.optional(v.string()),
  weight: v.optional(v.string()),
  size: v.optional(v.number()),
  lineHeight: v.optional(v.string()),
  letterSpacing: v.optional(v.string()),
  align: v.optional(v.string()),
  opacity: v.optional(v.number())
})
