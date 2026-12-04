/**
 * Forevector: the document's shared styles for agents. Text styles came only from
 * `import_design_tokens`, and nothing put a layer on one: an agent asked for "a text style set"
 * made the styles, then set every text's font by hand. `list_styles` names them, `apply_style`
 * puts layers on one, as picking it in the panel does.
 */
import * as v from 'valibot'

import { errorMessage } from '@open-pencil/std/errors'

import type { FigmaAPI } from '#core/figma-api'
import {
  FigmaPaintStyle,
  FigmaTextStyle,
  type FigmaBaseStyle
} from '#core/figma-api/styles/handles'
import { defineTool } from '#core/tools/schema'

const STYLE_TYPES = ['TEXT', 'PAINT', 'EFFECT', 'GRID'] as const
type StyleType = (typeof STYLE_TYPES)[number]

async function localStyles(figma: FigmaAPI, type?: StyleType): Promise<FigmaBaseStyle[]> {
  const lists = await Promise.all([
    type === undefined || type === 'TEXT' ? figma.getLocalTextStylesAsync() : [],
    type === undefined || type === 'PAINT' ? figma.getLocalPaintStylesAsync() : [],
    type === undefined || type === 'EFFECT' ? figma.getLocalEffectStylesAsync() : [],
    type === undefined || type === 'GRID' ? figma.getLocalGridStylesAsync() : []
  ])
  return lists.flat()
}

/** A style as the tools report it: what an agent picks it by, and what it sets. */
function reported(style: FigmaBaseStyle): Record<string, unknown> {
  const base = { id: style.id, name: style.name, type: style.type }
  if (style instanceof FigmaTextStyle) {
    const { fontName, fontSize, lineHeight } = style
    return { ...base, font: `${fontName.family} ${fontName.style}`, fontSize, lineHeight }
  }
  if (style instanceof FigmaPaintStyle) return { ...base, paints: style.paints }
  return base
}

/** The style `ref` names: its id, else its exact name, else its name in any case. */
async function findStyle(figma: FigmaAPI, ref: string): Promise<FigmaBaseStyle | null> {
  const byId = await figma.getStyleByIdAsync(ref)
  if (byId) return byId
  const styles = await localStyles(figma)
  return (
    styles.find((style) => style.name === ref) ??
    styles.find((style) => style.name.toLowerCase() === ref.toLowerCase()) ??
    null
  )
}

export const listStyles = defineTool({
  name: 'list_styles',
  description:
    'List the document’s shared styles (text, paint, effect, grid) with their ids and names, ' +
    'optionally of one type or whose name contains a text. A text style says its font and size.',
  execution: { kind: 'async', mutation: 'none' },
  input: v.strictObject({
    type: v.optional(v.pipe(v.picklist(STYLE_TYPES), v.description('Only styles of this type'))),
    name: v.optional(
      v.pipe(v.string(), v.description('Only styles whose name contains this, in any case'))
    )
  }),
  execute: async (figma, args) => {
    const needle = args.name?.toLowerCase()
    const styles = (await localStyles(figma, args.type)).filter(
      (style) => needle === undefined || style.name.toLowerCase().includes(needle)
    )
    return { count: styles.length, styles: styles.map(reported) }
  }
})

/** Each style type's setter on a layer, and for paint, fill or stroke. */
const SETTERS = {
  TEXT: 'setTextStyleIdAsync',
  EFFECT: 'setEffectStyleIdAsync',
  GRID: 'setGridStyleIdAsync',
  fill: 'setFillStyleIdAsync',
  stroke: 'setStrokeStyleIdAsync'
} as const

export const applyStyle = defineTool({
  name: 'apply_style',
  description:
    'Put layers on a shared style, as picking it in the panel does: a text style on text layers, ' +
    'a paint style on fills (or strokes with target "stroke"), an effect or grid style. The ' +
    'layers take the style’s values and follow it when it changes. Name the style by id or name ' +
    '(list_styles); an empty style takes the style off and keeps the values.',
  execution: { kind: 'async', mutation: 'document' },
  input: v.strictObject({
    ids: v.pipe(v.array(v.string()), v.minLength(1), v.description('Layer IDs')),
    style: v.pipe(v.string(), v.description('Style id or name, or "" to take the style off')),
    type: v.optional(
      v.pipe(v.picklist(STYLE_TYPES), v.description('With style "", the type of style to take off'))
    ),
    target: v.optional(
      v.pipe(
        v.picklist(['fill', 'stroke']),
        v.description('Where a paint style goes (default fill)')
      )
    )
  }),
  execute: async (figma, args) => {
    const style = args.style === '' ? null : await findStyle(figma, args.style)
    if (args.style !== '' && !style) {
      return { error: `No style "${args.style}". list_styles names the document's styles.` }
    }
    const type = style?.type ?? args.type
    if (!type) return { error: 'To take a style off, pass the type of style.' }
    const setter = type === 'PAINT' ? SETTERS[args.target ?? 'fill'] : SETTERS[type]
    const applied: string[] = []
    const skipped: { id: string; reason: string }[] = []
    for (const id of args.ids) {
      const node = figma.getNodeById(id)
      // Each layer type has the setters of the styles that go on it, as in Figma.
      const set: unknown = node ? Reflect.get(node, setter) : undefined
      if (typeof set !== 'function') {
        skipped.push({ id, reason: node ? `${type} styles do not go on this layer` : 'not found' })
        continue
      }
      try {
        await Reflect.apply(set, node, [style?.id ?? ''])
        applied.push(id)
      } catch (error) {
        skipped.push({ id, reason: errorMessage(error) })
      }
    }
    return {
      style: style ? { id: style.id, name: style.name, type: style.type } : null,
      applied,
      ...(skipped.length > 0 && { skipped })
    }
  }
})
