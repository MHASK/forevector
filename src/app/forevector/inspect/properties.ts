/**
 * What Dev Mode's Inspect tab reads off the selection, as Figma's Inspect panel lists it: the box
 * model, layout, typography, the colours and effects with the variables and styles behind them.
 * Plain data from the graph; the panel formats lengths in the person's units.
 */
import { uniqBy } from 'es-toolkit/array'

import type {
  Effect,
  Fill,
  LayoutSizing,
  SceneGraph,
  SceneNode,
  SharedStyleType,
  TextLength
} from '@open-pencil/scene-graph'
import { colorToHex } from '@open-pencil/scene-graph/color'
import { getAxisAlignedWorldBounds } from '@open-pencil/scene-graph/coordinate'
import { standardStyleName } from '@open-pencil/scene-graph/font-style'
import { layoutSizing } from '@open-pencil/scene-graph/layout'
import type { Rect } from '@open-pencil/scene-graph/primitives'
import { appendAll } from '@open-pencil/std/arrays'

import { formatLength, formatNumber, type InspectUnits } from './units'

/** A variable a value is bound to: its name, and the code syntax it gives the web, if any. */
export interface InspectToken {
  name: string
  codeSyntax?: string
}

export type InspectValue =
  | { kind: 'length'; px: number }
  /** CSS shorthand of four sides or corners, top first, collapsed as CSS writes it. */
  | { kind: 'lengths'; px: [number, number, number, number] }
  | { kind: 'percent'; value: number }
  | { kind: 'degrees'; value: number }
  | { kind: 'text'; text: string }
  /** A word the panel translates. */
  | { kind: 'label'; label: InspectLabel }

export type InspectLabel =
  | 'auto'
  | 'horizontal'
  | 'vertical'
  | 'grid'
  | 'wrap'
  | 'clip'
  | 'fixed'
  | 'hug'
  | 'fill'

export type InspectRowKey =
  | 'width'
  | 'height'
  | 'rotation'
  | 'opacity'
  | 'radius'
  | 'flow'
  | 'gap'
  | 'rowGap'
  | 'padding'
  | 'justify'
  | 'alignItems'
  | 'overflow'
  | 'font'
  | 'style'
  | 'fontSize'
  | 'fontWeight'
  | 'lineHeight'
  | 'letterSpacing'
  | 'paragraphSpacing'
  | 'textAlign'
  | 'decoration'
  | 'textCase'

export interface InspectRow {
  key: InspectRowKey
  value: InspectValue
  /** How the layer sizes along this axis, for width and height. */
  sizing?: LayoutSizing
  token?: InspectToken
}

export interface Sides {
  top: number
  right: number
  bottom: number
  left: number
}

/**
 * The layer as nested boxes: its distance to each edge of its parent, its border, its padding,
 * and its size. A side that has none is null.
 */
export interface BoxModel {
  width: number
  height: number
  parent: Sides | null
  border: Sides | null
  padding: Sides | null
}

export interface InspectColor {
  /** The paint as the swatch draws it. */
  fill: Fill
  /** `#RRGGBB` for a solid paint, the paint's kind otherwise. */
  value: string
  opacity: number
  token?: InspectToken
  /** The shared style the paint comes from. */
  style?: string
}

/** The effects CSS can write: shadows, and blurs of the layer or what is behind it. */
export type InspectEffectType = 'DROP_SHADOW' | 'INNER_SHADOW' | 'LAYER_BLUR' | 'BACKGROUND_BLUR'

const CSS_EFFECTS = new Set<Effect['type']>([
  'DROP_SHADOW',
  'INNER_SHADOW',
  'LAYER_BLUR',
  'BACKGROUND_BLUR'
])

function isCSSEffect(type: Effect['type']): type is InspectEffectType {
  return CSS_EFFECTS.has(type)
}

export interface InspectEffect {
  type: InspectEffectType
  /** The effect as CSS writes it: a shadow's offsets, blur, spread and colour, or a blur. */
  css: (units: InspectUnits) => string
  token?: InspectToken
}

/** The variable `field` of `node` is bound to, by its name and its web code syntax. */
export function boundToken(
  graph: SceneGraph,
  node: SceneNode,
  field: string
): InspectToken | undefined {
  const id = node.boundVariables[field]
  const variable = id ? graph.variables.get(id) : undefined
  if (!variable) return undefined
  const codeSyntax = variable.codeSyntax?.WEB?.trim()
  return codeSyntax ? { name: variable.name, codeSyntax } : { name: variable.name }
}

function styleName(graph: SceneGraph, id: string | null, type: SharedStyleType) {
  return id ? graph.getSharedStyleNode(id, type)?.name : undefined
}

function worldRect(graph: SceneGraph, node: SceneNode): Rect {
  return getAxisAlignedWorldBounds(node, graph)
}

/** The frame, group or section around the layer that it is measured to; null on the page. */
export function measuredParent(graph: SceneGraph, node: SceneNode): SceneNode | null {
  const parent = node.parentId ? graph.getNode(node.parentId) : undefined
  if (!parent || parent.type === 'CANVAS') return null
  return parent
}

function visibleStroke(node: SceneNode): boolean {
  return node.strokes.some((stroke) => stroke.visible)
}

function borderSides(node: SceneNode): Sides | null {
  if (!visibleStroke(node)) return null
  if (node.independentStrokeWeights) {
    return {
      top: node.borderTopWeight,
      right: node.borderRightWeight,
      bottom: node.borderBottomWeight,
      left: node.borderLeftWeight
    }
  }
  const weight = node.strokeWeight
  return { top: weight, right: weight, bottom: weight, left: weight }
}

function paddingSides(node: SceneNode): Sides | null {
  if (node.layoutMode === 'NONE') return null
  return {
    top: node.paddingTop,
    right: node.paddingRight,
    bottom: node.paddingBottom,
    left: node.paddingLeft
  }
}

export function boxModel(graph: SceneGraph, node: SceneNode): BoxModel {
  const parent = measuredParent(graph, node)
  let parentSides: Sides | null = null
  if (parent) {
    const own = worldRect(graph, node)
    const outer = worldRect(graph, parent)
    parentSides = {
      top: own.y - outer.y,
      right: outer.x + outer.width - (own.x + own.width),
      bottom: outer.y + outer.height - (own.y + own.height),
      left: own.x - outer.x
    }
  }
  return {
    width: node.width,
    height: node.height,
    parent: parentSides,
    border: borderSides(node),
    padding: paddingSides(node)
  }
}

const JUSTIFY_CSS: Record<SceneNode['primaryAxisAlign'], string> = {
  MIN: 'flex-start',
  CENTER: 'center',
  MAX: 'flex-end',
  SPACE_BETWEEN: 'space-between'
}

const ALIGN_CSS: Record<SceneNode['counterAxisAlign'], string> = {
  MIN: 'flex-start',
  CENTER: 'center',
  MAX: 'flex-end',
  STRETCH: 'stretch',
  BASELINE: 'baseline'
}

const FLOW_LABELS: Record<Exclude<SceneNode['layoutMode'], 'NONE'>, InspectLabel> = {
  HORIZONTAL: 'horizontal',
  VERTICAL: 'vertical',
  GRID: 'grid'
}

function corners(node: SceneNode): [number, number, number, number] {
  if (!node.independentCorners) {
    const radius = node.cornerRadius
    return [radius, radius, radius, radius]
  }
  return [node.topLeftRadius, node.topRightRadius, node.bottomRightRadius, node.bottomLeftRadius]
}

/** Width, height, how the layer looks, and the auto layout it lays its children out with. */
export function layoutRows(graph: SceneGraph, node: SceneNode): InspectRow[] {
  const rows: InspectRow[] = [
    {
      key: 'width',
      value: { kind: 'length', px: node.width },
      sizing: layoutSizing(graph, node, 'HORIZONTAL'),
      token: boundToken(graph, node, 'width')
    },
    {
      key: 'height',
      value: { kind: 'length', px: node.height },
      sizing: layoutSizing(graph, node, 'VERTICAL'),
      token: boundToken(graph, node, 'height')
    }
  ]
  if (node.rotation !== 0) {
    rows.push({ key: 'rotation', value: { kind: 'degrees', value: node.rotation } })
  }
  const radii = corners(node)
  if (radii.some((radius) => radius > 0)) {
    rows.push({
      key: 'radius',
      value: { kind: 'lengths', px: radii },
      token: boundToken(graph, node, 'topLeftRadius') ?? boundToken(graph, node, 'cornerRadius')
    })
  }
  if (node.opacity < 1) {
    rows.push({
      key: 'opacity',
      value: { kind: 'percent', value: node.opacity * 100 },
      token: boundToken(graph, node, 'opacity')
    })
  }
  if (node.layoutMode !== 'NONE') {
    appendAll(rows, autoLayoutRows(graph, node, node.layoutMode))
  }
  if (node.clipsContent && node.type !== 'TEXT') {
    rows.push({ key: 'overflow', value: { kind: 'label', label: 'clip' } })
  }
  return rows
}

function autoLayoutRows(
  graph: SceneGraph,
  node: SceneNode,
  mode: Exclude<SceneNode['layoutMode'], 'NONE'>
): InspectRow[] {
  const rows: InspectRow[] = [
    {
      key: 'flow',
      value: {
        kind: 'label',
        label: node.layoutWrap === 'WRAP' && mode !== 'GRID' ? 'wrap' : FLOW_LABELS[mode]
      }
    }
  ]
  if (mode === 'GRID') {
    rows.push({
      key: 'gap',
      value: { kind: 'length', px: node.gridColumnGap },
      token: boundToken(graph, node, 'gridColumnGap')
    })
    rows.push({
      key: 'rowGap',
      value: { kind: 'length', px: node.gridRowGap },
      token: boundToken(graph, node, 'gridRowGap')
    })
  } else {
    rows.push({
      key: 'gap',
      value:
        node.primaryAxisAlign === 'SPACE_BETWEEN'
          ? { kind: 'label', label: 'auto' }
          : { kind: 'length', px: node.itemSpacing },
      token: boundToken(graph, node, 'itemSpacing')
    })
    if (node.layoutWrap === 'WRAP' && node.counterAxisSpacing !== null) {
      rows.push({
        key: 'rowGap',
        value: { kind: 'length', px: node.counterAxisSpacing },
        token: boundToken(graph, node, 'counterAxisSpacing')
      })
    }
  }
  rows.push({
    key: 'padding',
    value: {
      kind: 'lengths',
      px: [node.paddingTop, node.paddingRight, node.paddingBottom, node.paddingLeft]
    },
    token: boundToken(graph, node, 'paddingTop') ?? boundToken(graph, node, 'paddingLeft')
  })
  if (mode !== 'GRID') {
    rows.push({ key: 'justify', value: { kind: 'text', text: JUSTIFY_CSS[node.primaryAxisAlign] } })
    rows.push({
      key: 'alignItems',
      value: { kind: 'text', text: ALIGN_CSS[node.counterAxisAlign] }
    })
  }
  return rows
}

function textLength(length: TextLength): InspectValue {
  return length.unit === 'PERCENT'
    ? { kind: 'percent', value: length.value }
    : { kind: 'length', px: length.value }
}

const TEXT_ALIGN_CSS: Record<SceneNode['textAlignHorizontal'], string> = {
  LEFT: 'left',
  CENTER: 'center',
  RIGHT: 'right',
  JUSTIFIED: 'justify'
}

const DECORATION_CSS: Record<SceneNode['textDecoration'], string> = {
  NONE: 'none',
  UNDERLINE: 'underline',
  STRIKETHROUGH: 'line-through'
}

const CASE_CSS: Record<SceneNode['textCase'], string> = {
  ORIGINAL: 'none',
  UPPER: 'uppercase',
  LOWER: 'lowercase',
  TITLE: 'capitalize',
  SMALL_CAPS: 'small-caps',
  SMALL_CAPS_FORCED: 'all-small-caps'
}

/** A text layer's type, as its own style sets it; null for any other layer. */
export function typographyRows(graph: SceneGraph, node: SceneNode): InspectRow[] | null {
  if (node.type !== 'TEXT') return null
  const rows: InspectRow[] = [
    {
      key: 'font',
      value: { kind: 'text', text: node.fontFamily },
      token: boundToken(graph, node, 'fontFamily')
    },
    {
      key: 'style',
      value: {
        kind: 'text',
        text: node.fontStyle ?? standardStyleName(node.fontWeight, node.italic)
      },
      token: boundToken(graph, node, 'fontStyle')
    },
    {
      key: 'fontSize',
      value: { kind: 'length', px: node.fontSize },
      token: boundToken(graph, node, 'fontSize')
    },
    {
      key: 'fontWeight',
      value: { kind: 'text', text: String(node.fontWeight) },
      token: boundToken(graph, node, 'fontWeight')
    },
    {
      key: 'lineHeight',
      value: node.lineHeight ? textLength(node.lineHeight) : { kind: 'label', label: 'auto' },
      token: boundToken(graph, node, 'lineHeight')
    },
    {
      key: 'letterSpacing',
      value: textLength(node.letterSpacing),
      token: boundToken(graph, node, 'letterSpacing')
    }
  ]
  if (node.paragraphSpacing > 0) {
    rows.push({
      key: 'paragraphSpacing',
      value: { kind: 'length', px: node.paragraphSpacing },
      token: boundToken(graph, node, 'paragraphSpacing')
    })
  }
  rows.push({
    key: 'textAlign',
    value: { kind: 'text', text: TEXT_ALIGN_CSS[node.textAlignHorizontal] }
  })
  if (node.textDecoration !== 'NONE') {
    rows.push({
      key: 'decoration',
      value: { kind: 'text', text: DECORATION_CSS[node.textDecoration] }
    })
  }
  if (node.textCase !== 'ORIGINAL') {
    rows.push({ key: 'textCase', value: { kind: 'text', text: CASE_CSS[node.textCase] } })
  }
  return rows
}

/** The text style a text layer uses, by name. */
export function textStyleName(graph: SceneGraph, node: SceneNode): string | undefined {
  return styleName(graph, node.textStyleId, 'TEXT')
}

/** The effect style a layer uses, by name. */
export function effectStyleName(graph: SceneGraph, node: SceneNode): string | undefined {
  return styleName(graph, node.effectStyleId, 'EFFECT')
}

/** A value as the panel shows and copies it, in the person's units. */
export function formatValue(value: InspectValue, units: InspectUnits): string | null {
  switch (value.kind) {
    case 'length':
      return formatLength(value.px, units)
    case 'lengths':
      return shorthand(value.px)
        .map((px) => formatLength(px, units))
        .join(' ')
    case 'percent':
      return `${formatNumber(value.value)}%`
    case 'degrees':
      return `${formatNumber(value.value)}°`
    case 'text':
      return value.text
    default:
      return null
  }
}

/** Four sides as CSS shortens them: one value, two, three, or all four. */
export function shorthand([top, right, bottom, left]: [number, number, number, number]): number[] {
  if (top === right && right === bottom && bottom === left) return [top]
  if (top === bottom && right === left) return [top, right]
  if (right === left) return [top, right, bottom]
  return [top, right, bottom, left]
}

/** How many layers the colour list reads before it stops, so a whole page stays quick. */
const COLOR_LAYER_LIMIT = 2_000

function paintValue(fill: Fill): string {
  return fill.type === 'SOLID' ? colorToHex(fill.color) : fill.type
}

function paintColors(
  graph: SceneGraph,
  node: SceneNode,
  paints: readonly Fill[],
  field: 'fills' | 'strokes',
  style: string | undefined
): InspectColor[] {
  return paints.flatMap((fill, index) => {
    if (!fill.visible) return []
    return [
      {
        fill,
        value: paintValue(fill),
        opacity: fill.opacity,
        token: boundToken(graph, node, `${field}/${index}/color`),
        style
      }
    ]
  })
}

/**
 * The colours the selection paints with, its layers' own and those inside them, each once: the
 * fills, strokes and text colours, with the variable or style each comes from.
 */
export function inspectColors(graph: SceneGraph, ids: readonly string[]): InspectColor[] {
  const colors: InspectColor[] = []
  const queue = [...ids]
  let read = 0
  for (let index = 0; index < queue.length && read < COLOR_LAYER_LIMIT; index++) {
    const node = graph.getNode(queue[index])
    if (!node?.visible) continue
    read += 1
    const fillStyle = styleName(graph, node.fillStyleId, 'FILL')
    appendAll(colors, paintColors(graph, node, node.fills, 'fills', fillStyle))
    const strokeStyle = styleName(graph, node.strokeStyleId, 'FILL')
    appendAll(colors, paintColors(graph, node, node.strokes, 'strokes', strokeStyle))
    appendAll(queue, node.childIds)
  }
  return uniqBy(
    colors,
    (color) =>
      `${color.value}|${formatNumber(color.opacity)}|${color.token?.name ?? ''}|${color.style ?? ''}`
  )
}

function shadowCSS(effect: Effect, units: InspectUnits): string {
  const lengths = [effect.offset.x, effect.offset.y, effect.radius, effect.spread]
    .map((px) => formatLength(px, units))
    .join(' ')
  const color = `${colorToHex(effect.color)}${effect.color.a < 1 ? ` ${formatNumber(effect.color.a * 100)}%` : ''}`
  return `${effect.type === 'INNER_SHADOW' ? 'inset ' : ''}${lengths} ${color}`
}

/** A layer's visible effects that CSS can write, each as CSS would write its values. */
export function inspectEffects(graph: SceneGraph, node: SceneNode): InspectEffect[] {
  return node.effects.flatMap((effect, index) => {
    const type = effect.type
    if (!effect.visible || !isCSSEffect(type)) return []
    const token =
      boundToken(graph, node, `effects/${index}/color`) ??
      boundToken(graph, node, `effects/${index}/radius`)
    const css =
      type === 'DROP_SHADOW' || type === 'INNER_SHADOW'
        ? (units: InspectUnits) => shadowCSS(effect, units)
        : (units: InspectUnits) => `blur(${formatLength(effect.radius, units)})`
    return [{ type, css, token }]
  })
}
