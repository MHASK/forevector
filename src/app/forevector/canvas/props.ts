/**
 * What the properties panel's sections share: lengths as the fields write them, each field's
 * variables (those it can take and the one it has), and a drop shadow as its fields edit it.
 */
import { compact } from 'es-toolkit'

import {
  bindVariable,
  bindVariables,
  boundVariable,
  variablesOf,
  type VariableKind,
  type VariableOption
} from './bind'
import { cssColorToHex } from './inspect'
import { selectedElement } from './state'

/** A field's text as CSS: a bare number is px, `auto` and `normal` stay words, empty clears. */
export function px(value: string): string | null {
  if (!value) return null
  if (value === 'normal' || value === 'auto') return value
  return /^-?\d*\.?\d+$/.test(value) ? `${value}px` : value
}

/** A font family as CSS, quoted when its name has a space, falling back to the system's. */
export function fontStack(family: string): string {
  return family.includes(' ')
    ? `'${family}', system-ui, sans-serif`
    : `${family}, system-ui, sans-serif`
}

export interface FieldVariables {
  variables: VariableOption[]
  bound: VariableOption | null
  onBind: (option: VariableOption | null) => void
}

/** What a field needs to offer variables for a property of the selected element. */
export function variableField(
  property: string,
  kind: VariableKind = 'number',
  length = kind === 'number'
): FieldVariables {
  return {
    variables: variablesOf(kind),
    bound: boundVariable(selectedElement.value, property),
    onBind: (option) => bindVariable(property, option, length)
  }
}

/** Two properties a field sets together (left and right padding): bound where both are. */
export function pairField(first: string, second: string): FieldVariables {
  const element = selectedElement.value
  const a = boundVariable(element, first)
  const b = boundVariable(element, second)
  return {
    variables: variablesOf('number'),
    bound: a && b && a.css === b.css ? a : null,
    onBind: (option) => bindVariables([first, second], option)
  }
}

export interface Shadow {
  inset: boolean
  x: number
  y: number
  blur: number
  spread: number
  /** As hex, with its alpha where it has one. */
  color: string
}

/** The first shadow of a `box-shadow` value, in either order browsers write its parts. */
export function parseShadow(text: string): Shadow | null {
  if (!text || text === 'none') return null
  let depth = 0
  let end = text.length
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '(') depth++
    else if (text[i] === ')') depth--
    else if (text[i] === ',' && depth === 0) {
      end = i
      break
    }
  }
  const first = text.slice(0, end)
  const colorText = /(rgba?\([^)]*\)|hsla?\([^)]*\)|#[\da-f]{3,8})/i.exec(first)?.[1] ?? ''
  const parts = first.replace(colorText, '').replace('inset', '').trim().split(/\s+/)
  const lengths = compact(parts).map((part) => Number.parseFloat(part))
  const [x = 0, y = 0, blur = 0, spread = 0] = lengths
  const hex = colorText.startsWith('#')
    ? colorText.toUpperCase()
    : (cssColorToHex(colorText) ?? '#00000000')
  return { inset: /\binset\b/.test(first), x, y, blur, spread, color: hex }
}

export function shadowCSS(shadow: Shadow): string {
  const { x, y, blur, spread, color } = shadow
  return `${shadow.inset ? 'inset ' : ''}${x}px ${y}px ${blur}px ${spread}px ${color}`
}

export const DEFAULT_SHADOW: Shadow = {
  inset: false,
  x: 0,
  y: 4,
  blur: 4,
  spread: 0,
  color: '#00000040'
}
