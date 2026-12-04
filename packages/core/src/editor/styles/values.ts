/**
 * Forevector: what a new shared style holds, taken from a layer as Figma's "Create style" takes
 * the selection's current value, or Figma's default for a style made from the Local styles list.
 */
import { omit, pick } from 'es-toolkit'

import type { LayoutGrid, SceneNode, SharedStyleKind } from '@open-pencil/scene-graph'
import { copyEffects, copyFills, copyLayoutGrids } from '@open-pencil/scene-graph/copy'
import { isTextStyleField, SHARED_STYLE_FIELDS } from '@open-pencil/scene-graph/shared-styles'
import { STROKE_LINE_KEYS } from '@open-pencil/scene-graph/strokes'

import { DEFAULT_SHADOW_COLOR, DEFAULT_SHAPE_FILL } from '#core/constants'

/** The fields a style keeps for what uses it: its name and description aside. */
export type SharedStyleValues = Partial<
  Pick<
    SceneNode,
    | 'fills'
    | 'effects'
    | 'layoutGrids'
    | 'boundVariables'
    | 'variableBindingScales'
    | (typeof SHARED_STYLE_FIELDS.text)[number]
  >
>

/**
 * A layer's bindings under `from` (`fills/0/color`), named under `to` as the style keeps them, so
 * a style made from a bound paint or effect keeps following its variable, as in Figma.
 */
function bindingsUnder(
  bindings: Record<string, string>,
  from: string,
  to: string
): Record<string, string> {
  const result: Record<string, string> = {}
  for (const [path, id] of Object.entries(bindings)) {
    if (path.startsWith(`${from}/`)) result[`${to}${path.slice(from.length)}`] = id
  }
  return result
}

function scalesUnder(
  scales: Partial<Record<string, number>>,
  from: string,
  to: string
): Partial<Record<string, number>> {
  const result: Partial<Record<string, number>> = {}
  for (const [path, scale] of Object.entries(scales)) {
    if (scale !== undefined && path.startsWith(`${from}/`))
      result[`${to}${path.slice(from.length)}`] = scale
  }
  return result
}

function listValues(source: SceneNode, from: string, to: string) {
  return {
    boundVariables: bindingsUnder(source.boundVariables, from, to),
    variableBindingScales: scalesUnder(source.variableBindingScales, from, to)
  }
}

/** The text style fields' own bindings of `source`, which a text style takes with its values. */
function textBindings(source: SceneNode) {
  const boundVariables: Record<string, string> = {}
  const variableBindingScales: Partial<Record<string, number>> = {}
  for (const [field, id] of Object.entries(source.boundVariables))
    if (isTextStyleField(field)) boundVariables[field] = id
  for (const [field, scale] of Object.entries(source.variableBindingScales))
    if (isTextStyleField(field)) variableBindingScales[field] = scale
  return { boundVariables, variableBindingScales }
}

/** What a style of `kind` takes from `source`: its current value, with the variables it uses. */
export function styleValuesFrom(source: SceneNode, kind: SharedStyleKind): SharedStyleValues {
  if (kind === 'fill')
    return { fills: copyFills(source.fills), ...listValues(source, 'fills', 'fills') }
  // A stroke style is a color style: the strokes' paints, without how their lines run.
  if (kind === 'stroke')
    return {
      fills: copyFills(source.strokes.map((stroke) => omit(stroke, STROKE_LINE_KEYS))),
      ...listValues(source, 'strokes', 'fills')
    }
  if (kind === 'effect')
    return { effects: copyEffects(source.effects), ...listValues(source, 'effects', 'effects') }
  if (kind === 'grid') return { layoutGrids: copyLayoutGrids(source.layoutGrids) }
  return { ...structuredClone(pick(source, SHARED_STYLE_FIELDS.text)), ...textBindings(source) }
}

/** Figma's new layout guide: a 10 px grid in translucent red. */
const DEFAULT_GRID: LayoutGrid = {
  visible: true,
  color: { r: 1, g: 0, b: 0, a: 0.1 },
  pattern: 'GRID',
  alignment: 'STRETCH',
  count: 5,
  gutterSize: 20,
  offset: 0,
  sectionSize: 10
}

/**
 * A style made with nothing to take from: a new shape's gray, Figma's drop shadow, its 10 px grid;
 * a text style keeps a new text's fields.
 */
export function defaultStyleValues(kind: SharedStyleKind): SharedStyleValues {
  if (kind === 'fill' || kind === 'stroke') return { fills: copyFills([DEFAULT_SHAPE_FILL]) }
  if (kind === 'grid') return { layoutGrids: copyLayoutGrids([DEFAULT_GRID]) }
  if (kind === 'text') return {}
  return {
    effects: copyEffects([
      {
        type: 'DROP_SHADOW',
        color: { ...DEFAULT_SHADOW_COLOR },
        offset: { x: 0, y: 4 },
        radius: 4,
        spread: 0,
        visible: true,
        blendMode: 'NORMAL'
      }
    ])
  }
}
