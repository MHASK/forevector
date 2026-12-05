/**
 * Design tokens as CSS: custom property names, declarations per token type (typography splits
 * into its parts, shadows and borders join theirs), Tailwind v4 theme namespaces, and the nested
 * objects JS and JSON output use.
 */
import { colorTokenCSS } from '@onnich/core/io/formats/design-tokens'

import { type ResolvedToken } from './tokens'

type JSONObject = Record<string, unknown>

function isObject(value: unknown): value is JSONObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function kebab(name: string): string {
  return name
    .replaceAll(/([a-z\d])([A-Z])/g, '$1-$2')
    .replaceAll(/[^\w-]+/g, '-')
    .replaceAll(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .toLowerCase()
}

export function cssVariable(name: string, prefix = ''): string {
  return `--${prefix ? `${prefix}-` : ''}${kebab(name)}`
}

/** A color as CSS: a string as written, a DTCG color object as the token import reads it. */
function colorCSS(value: unknown): string {
  return typeof value === 'string' ? value : (colorTokenCSS(value) ?? String(value))
}

function shadowText(value: unknown): string {
  const one = (shadow: unknown) => {
    if (!isObject(shadow)) return String(shadow)
    const inset = shadow.type === 'innerShadow' || shadow.inset === true ? 'inset ' : ''
    const parts = [
      shadow.offsetX ?? shadow.x ?? 0,
      shadow.offsetY ?? shadow.y ?? 0,
      shadow.blur ?? 0
    ]
    const spread = shadow.spread ?? 0
    return `${inset}${parts.map(px).join(' ')} ${px(spread)} ${colorCSS(shadow.color ?? '#000')}`
  }
  return Array.isArray(value) ? value.map(one).join(', ') : one(value)
}

function px(value: unknown): string {
  return typeof value === 'number' ? (value === 0 ? '0' : `${value}px`) : String(value)
}

const TYPOGRAPHY_PARTS: [string, string][] = [
  ['fontFamily', 'font-family'],
  ['fontWeight', 'font-weight'],
  ['fontSize', 'font-size'],
  ['lineHeight', 'line-height'],
  ['letterSpacing', 'letter-spacing']
]

/** A token as CSS: one declaration, or one per part for typography. */
export function cssDeclarations(token: ResolvedToken, prefix = ''): [string, string][] {
  const name = cssVariable(token.name, prefix)
  const { value } = token
  if (value === undefined) return []
  if (token.type === 'typography' && isObject(value)) {
    return TYPOGRAPHY_PARTS.flatMap(([key, css]) =>
      value[key] === undefined ? [] : [[`${name}-${css}`, cssValue(key, value[key])]]
    )
  }
  if (token.type === 'shadow') return [[name, shadowText(value)]]
  if (token.type === 'border' && isObject(value)) {
    const style: unknown = value.style ?? 'solid'
    return [
      [name, `${px(value.width ?? 1)} ${String(style)} ${colorCSS(value.color ?? 'currentColor')}`]
    ]
  }
  if (token.type === 'cubicBezier' && Array.isArray(value))
    return [[name, `cubic-bezier(${value.join(', ')})`]]
  return [[name, cssValue(token.type, value)]]
}

function cssValue(type: string, value: unknown): string {
  if (Array.isArray(value)) return value.map(String).join(', ')
  if (type === 'color') return colorCSS(value)
  if (
    typeof value === 'number' &&
    (type === 'dimension' || type === 'fontSize' || type === 'letterSpacing')
  ) {
    return px(value)
  }
  if (
    type === 'fontFamily' &&
    typeof value === 'string' &&
    /\s/.test(value) &&
    !/^["']/.test(value)
  ) {
    return `"${value}"`
  }
  return String(value)
}

/** Tailwind v4's theme namespace for a token, so `bg-brand-primary` and `p-4` come from it. */
export function tailwindNamespace(token: ResolvedToken): string | null {
  const name = token.name.toLowerCase()
  if (token.type === 'color') return 'color'
  if (token.type === 'fontFamily') return 'font'
  if (token.type === 'fontWeight') return 'font-weight'
  if (token.type === 'shadow') return 'shadow'
  if (token.type === 'duration' || token.type === 'cubicBezier') return 'ease'
  if (token.type !== 'dimension') return null
  if (/radius|radii|rounded/.test(name)) return 'radius'
  if (/font-?size|text|type/.test(name)) return 'text'
  if (/leading|line-?height/.test(name)) return 'leading'
  if (/tracking|letter/.test(name)) return 'tracking'
  if (/breakpoint|screen/.test(name)) return 'breakpoint'
  return 'spacing'
}

/** The token's name without its first group when that only repeats the namespace (`color.`). */
export function tailwindName(token: ResolvedToken, namespace: string): string {
  const parts = token.name.split('.')
  const first = kebab(parts[0])
  const plural = new Set([
    namespace,
    `${namespace}s`,
    'colors',
    'spacing',
    'space',
    'radius',
    'radii'
  ])
  return kebab((parts.length > 1 && plural.has(first) ? parts.slice(1) : parts).join('-'))
}

export function nested(tokens: ResolvedToken[], typed: boolean): Record<string, unknown> {
  const root: JSONObject = {}
  for (const token of tokens) {
    const parts = token.name.split('.')
    let node = root
    for (const part of parts.slice(0, -1)) {
      if (!isObject(node[part])) node[part] = {}
      node = node[part] as JSONObject
    }
    node[parts.at(-1) ?? token.name] = typed
      ? { $type: token.type, $value: token.value }
      : token.value
  }
  return root
}
