/**
 * Forevector: property values in plain words, "Fill Neutral/900 → Sand/500". A bound variable or
 * a used style is named rather than its value; ids are never shown.
 */
import { colorToHex } from '@open-pencil/scene-graph/color'

import { isEncodedObject } from './codec'
import { fieldLabel, humanizeEnum } from './fields'
import type { EncodedValue } from './types'

/** Names of what values point at, on one side of the diff. */
export interface NameLookup {
  variable(id: string): string | null
  style(id: string): string | null
  node(id: string): string | null
  mode(id: string): string | null
}

/** Reads another field of the same layer on the same side, such as its bindings. */
export type FieldReader = (key: string) => EncodedValue | undefined

const MAX_TEXT = 40
const PAINT_FIELDS = new Set(['fills', 'strokes', 'textDecorationFills'])
const STYLE_OF_FIELD: Record<string, string> = {
  fills: 'fillStyleId',
  strokes: 'strokeStyleId',
  effects: 'effectStyleId',
  layoutGrids: 'gridStyleId'
}
const STYLE_FIELDS = new Set(Object.values(STYLE_OF_FIELD).concat('textStyleId'))
const PAINT_TYPE_NAMES: Record<string, string> = {
  GRADIENT_LINEAR: 'Linear gradient',
  GRADIENT_RADIAL: 'Radial gradient',
  GRADIENT_ANGULAR: 'Angular gradient',
  GRADIENT_DIAMOND: 'Diamond gradient',
  IMAGE: 'Image',
  VIDEO: 'Video',
  PATTERN: 'Pattern',
  NOISE: 'Noise'
}

function quote(text: string): string {
  const line = text.replaceAll(/\s+/g, ' ').trim()
  return `'${line.length > MAX_TEXT ? `${line.slice(0, MAX_TEXT - 1)}…` : line}'`
}

function round(value: number): string {
  return String(Math.round(value * 100) / 100)
}

function numberOf(value: EncodedValue | undefined): number | null {
  return typeof value === 'number' ? value : null
}

function colorText(value: EncodedValue | undefined): string | null {
  if (value === undefined || !isEncodedObject(value)) return null
  const r = numberOf(value.r)
  const g = numberOf(value.g)
  const b = numberOf(value.b)
  if (r === null || g === null || b === null) return null
  return colorToHex({ r, g, b, a: 1 })
}

/** One paint: its variable's name, else its color or kind, with its opacity when not whole. */
function paintText(paint: EncodedValue, boundName: string | null): string {
  if (!isEncodedObject(paint)) return 'Paint'
  const type = typeof paint.type === 'string' ? paint.type : 'SOLID'
  const opacity = numberOf(paint.opacity) ?? 1
  const hidden = paint.visible === false ? ' (hidden)' : ''
  const alpha = opacity < 1 ? ` ${Math.round(opacity * 100)}%` : ''
  if (boundName) return `${boundName}${alpha}${hidden}`
  if (type === 'SOLID') return `${colorText(paint.color) ?? 'Color'}${alpha}${hidden}`
  return `${PAINT_TYPE_NAMES[type] ?? humanizeEnum(type)}${alpha}${hidden}`
}

function boundVariableName(read: FieldReader, names: NameLookup, field: string): string | null {
  const bound = read('boundVariables')
  if (bound === undefined || !isEncodedObject(bound)) return null
  const id = bound[field]
  return typeof id === 'string' ? (names.variable(id) ?? null) : null
}

function paintsText(
  key: string,
  value: EncodedValue,
  read: FieldReader,
  names: NameLookup
): string {
  if (!Array.isArray(value) || value.length === 0) return 'None'
  const styleKey = STYLE_OF_FIELD[key]
  const styleId = styleKey ? read(styleKey) : undefined
  if (typeof styleId === 'string' && styleId) {
    const name = names.style(styleId)
    if (name) return name
  }
  // The topmost paint is the one people see; the others are counted.
  const index = value.length - 1
  const top = value[index] ?? null
  const text = paintText(top, boundVariableName(read, names, `${key}/${index}/color`))
  return value.length > 1 ? `${text} + ${value.length - 1} more` : text
}

function effectsText(value: EncodedValue, read: FieldReader, names: NameLookup): string {
  if (!Array.isArray(value) || value.length === 0) return 'None'
  const styleId = read('effectStyleId')
  if (typeof styleId === 'string' && styleId) {
    const name = names.style(styleId)
    if (name) return name
  }
  return value
    .map((effect) => {
      if (!isEncodedObject(effect)) return 'Effect'
      const type = typeof effect.type === 'string' ? humanizeEnum(effect.type) : 'Effect'
      const radius = numberOf(effect.radius)
      return radius === null ? type : `${type} ${round(radius)}`
    })
    .join(', ')
}

function bindingsText(value: EncodedValue, names: NameLookup): string {
  if (!isEncodedObject(value)) return 'None'
  const entries = Object.entries(value)
  if (entries.length === 0) return 'None'
  return entries
    .map(([field, id]) => {
      const name = typeof id === 'string' ? names.variable(id) : null
      return `${fieldLabel(field.split('/')[0] ?? field)} ${name ?? 'variable'}`
    })
    .join(', ')
}

function lengthText(value: EncodedValue): string | null {
  if (!isEncodedObject(value)) return null
  const amount = numberOf(value.value)
  if (amount === null) return null
  return value.unit === 'PERCENT' ? `${round(amount)}%` : round(amount)
}

function genericText(value: EncodedValue): string {
  if (value === null) return 'None'
  if (typeof value === 'string') return value === '' ? 'Empty' : value
  if (typeof value === 'number') return round(value)
  if (typeof value === 'boolean') return value ? 'On' : 'Off'
  if (Array.isArray(value)) return value.length === 0 ? 'None' : `${value.length} items`
  return 'Set'
}

type Describer = (
  value: EncodedValue,
  read: FieldReader,
  names: NameLookup,
  key: string
) => string | null

const nodeName =
  (fallback: string): Describer =>
  (value, _read, names) =>
    typeof value === 'string' ? (names.node(value) ?? fallback) : 'None'

/** Fields with their own wording; a describer's null falls through to the general wording. */
const DESCRIBERS = new Map<string, Describer>([
  ['text', (value) => (typeof value === 'string' ? quote(value) : null)],
  ['name', (value) => (typeof value === 'string' ? value : null)],
  ['visible', (value) => (value === false ? 'Hidden' : 'Shown')],
  [
    'opacity',
    (value, read, names) =>
      typeof value === 'number'
        ? (boundVariableName(read, names, 'opacity') ?? `${Math.round(value * 100)}%`)
        : null
  ],
  ['effects', (value, read, names) => effectsText(value, read, names)],
  ['boundVariables', (value, _read, names) => bindingsText(value, names)],
  ['componentId', nodeName('A layer')],
  ['parent', nodeName('A layer')],
  ['page', nodeName('A page')],
  ['order', (value) => (typeof value === 'number' ? `${value + 1}` : null)],
  ['rotation', (value) => (typeof value === 'number' ? `${round(value)}°` : null)],
  ['lineHeight', (value) => (value === null ? 'Auto' : lengthText(value))],
  ['letterSpacing', (value) => (value === null ? 'Auto' : lengthText(value))]
])
for (const key of PAINT_FIELDS) {
  DESCRIBERS.set(key, (value, read, names) => paintsText(key, value, read, names))
}
for (const key of STYLE_FIELDS) {
  DESCRIBERS.set(key, (value, _read, names) =>
    typeof value === 'string' && value ? (names.style(value) ?? 'A style') : 'None'
  )
}

/**
 * `value` of the layer field `key` as plain text. `read` gives the same layer's other fields on
 * the same side, for its bindings and styles; `names` names what ids point at.
 */
export function describeLayerValue(
  key: string,
  value: EncodedValue | undefined,
  read: FieldReader,
  names: NameLookup
): string | null {
  if (value === undefined) return null
  const own = DESCRIBERS.get(key)?.(value, read, names, key)
  if (own !== undefined && own !== null) return own
  if (typeof value === 'string' && /^[A-Z][A-Z0-9_]*$/.test(value)) return humanizeEnum(value)
  if (typeof value === 'number' || typeof value === 'string' || typeof value === 'boolean') {
    const bound = boundVariableName(read, names, key)
    if (bound) return bound
    return typeof value === 'number' ? round(value) : genericText(value)
  }
  return genericText(value)
}

/** A variable's value in one mode: a color, a number, an alias to another variable's name. */
export function describeVariableValue(
  value: EncodedValue | undefined,
  names: NameLookup
): string | null {
  if (value === undefined) return null
  if (isEncodedObject(value)) {
    if (typeof value.aliasId === 'string')
      return names.variable(value.aliasId) ?? 'Another variable'
    const hex = colorText(value)
    if (hex) {
      const alpha = numberOf(value.a)
      return alpha !== null && alpha < 1 ? `${hex} ${Math.round(alpha * 100)}%` : hex
    }
    return 'Expression'
  }
  if (typeof value === 'string') return quote(value)
  return genericText(value)
}

/** "Fill Neutral/900 → Sand/500"; one side only when the other does not exist. */
export function sentenceOf(label: string, before: string | null, after: string | null): string {
  if (before === null) return `${label} ${after ?? ''}`.trim()
  if (after === null) return `${label} ${before} removed`
  return `${label} ${before} → ${after}`
}
