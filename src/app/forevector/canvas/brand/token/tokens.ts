/**
 * Design tokens, as the W3C Design Tokens format (DTCG) writes them and Tokens Studio keeps them:
 * named values (`$value`, `$type`) in nested groups, split into token sets, with themes that turn
 * sets on and off (light/dark, brand A/B). A value can point at another token (`{color.blue.500}`),
 * do arithmetic (`{space.base} * 2`) and adjust a color (Tokens Studio's alpha, lighten, darken,
 * mix). One set of tokens then feeds every place a team works: the canvas and its checks, agents,
 * and engineering's CSS, SCSS, JS and Tailwind.
 *
 * On disk the tokens use Tokens Studio's multi-file layout, so a team's existing token repository
 * opens as it is: `tokens/<set>.json` per set, `tokens/$themes.json`, `tokens/$metadata.json`
 * (`tokenSetOrder`). A single file with the sets as top-level keys (Tokens Studio's single-file
 * export) reads too.
 *
 * Nothing here touches the DOM, so the CLI (`scripts/fv-tokens.ts`) builds the same output.
 */

export const TOKEN_TYPES = [
  'color',
  'dimension',
  'number',
  'fontFamily',
  'fontWeight',
  'duration',
  'cubicBezier',
  'typography',
  'shadow',
  'border',
  'other'
] as const
export type TokenType = (typeof TOKEN_TYPES)[number]

export interface Token {
  /** Dot path, as references name it: `color.brand.primary`. */
  name: string
  type: TokenType
  /** The value as written: a literal, a reference, an expression or a composite object. */
  value: unknown
  description: string
  /** Tokens Studio's color modifier, kept as written. */
  modify?: ColorModifier
  set: string
}

export interface ColorModifier {
  type: 'alpha' | 'lighten' | 'darken' | 'mix'
  value: number
  color?: string
}

export type SetState = 'enabled' | 'source' | 'disabled'

export interface Theme {
  id: string
  name: string
  group?: string
  selectedTokenSets: Record<string, SetState>
}

export interface TokenSet {
  name: string
  tokens: Token[]
  /** The design system layer the set comes from (an org's, a team's); none for the project's own. */
  layer?: string
}

export interface TokenStore {
  /** Sets in order: a later set's token wins over an earlier one of the same name. */
  sets: TokenSet[]
  themes: Theme[]
}

export interface ResolvedToken {
  name: string
  type: TokenType
  value: unknown
  /** The written value, when it was a reference or expression rather than the value itself. */
  from?: string
  description: string
  set: string
  /** The layer the value comes from, where it is inherited rather than the project's own. */
  layer?: string
  /** Why the value could not be worked out: a missing or circular reference, bad arithmetic. */
  error?: string
}

type JSONObject = Record<string, unknown>

function isObject(value: unknown): value is JSONObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** Tokens Studio's older names for types, as its files still often have. */
const TYPE_ALIASES: Record<string, TokenType> = {
  color: 'color',
  dimension: 'dimension',
  sizing: 'dimension',
  spacing: 'dimension',
  borderRadius: 'dimension',
  borderWidth: 'dimension',
  fontSizes: 'dimension',
  fontSize: 'dimension',
  lineHeights: 'dimension',
  letterSpacing: 'dimension',
  paragraphSpacing: 'dimension',
  number: 'number',
  opacity: 'number',
  fontFamilies: 'fontFamily',
  fontFamily: 'fontFamily',
  fontWeights: 'fontWeight',
  fontWeight: 'fontWeight',
  duration: 'duration',
  cubicBezier: 'cubicBezier',
  typography: 'typography',
  boxShadow: 'shadow',
  shadow: 'shadow',
  border: 'border'
}

function tokenType(written: unknown, inherited: TokenType | undefined): TokenType {
  if (typeof written === 'string') return TYPE_ALIASES[written] ?? 'other'
  return inherited ?? 'other'
}

function modifierOf(node: JSONObject): ColorModifier | undefined {
  const extensions = node.$extensions
  if (!isObject(extensions)) return undefined
  const studio = extensions['studio.tokens']
  const modify = isObject(studio) ? studio.modify : undefined
  if (!isObject(modify)) return undefined
  const type = modify.type
  if (type !== 'alpha' && type !== 'lighten' && type !== 'darken' && type !== 'mix')
    return undefined
  const value = Number(modify.value)
  if (!Number.isFinite(value)) return undefined
  return { type, value, ...(typeof modify.color === 'string' ? { color: modify.color } : {}) }
}

/** The tokens of one set's JSON: DTCG (`$value`) or Tokens Studio's older `value`/`type`. */
export function parseTokenSet(name: string, data: unknown): Token[] {
  const tokens: Token[] = []
  const walk = (node: JSONObject, path: string[], inherited: TokenType | undefined) => {
    const groupType = node.$type === undefined ? inherited : tokenType(node.$type, inherited)
    for (const [key, child] of Object.entries(node)) {
      if (key.startsWith('$') || !isObject(child)) continue
      const childPath = [...path, key]
      const isToken = '$value' in child || ('value' in child && !isObject(child.value))
      const composite = 'value' in child && isObject(child.value) && 'type' in child
      if (isToken || composite) {
        const written = child.$type ?? child.type
        const description = child.$description ?? child.description
        const modify = modifierOf(child)
        tokens.push({
          name: childPath.join('.'),
          type: tokenType(written, groupType),
          value: '$value' in child ? child.$value : child.value,
          description: typeof description === 'string' ? description : '',
          set: name,
          ...(modify ? { modify } : {})
        })
      } else walk(child, childPath, groupType)
    }
  }
  if (isObject(data)) walk(data, [], undefined)
  return tokens
}

function parseThemes(data: unknown): Theme[] {
  if (!Array.isArray(data)) return []
  return data.flatMap((entry, index) => {
    if (!isObject(entry) || typeof entry.name !== 'string') return []
    const selected: Record<string, SetState> = {}
    if (isObject(entry.selectedTokenSets)) {
      for (const [set, state] of Object.entries(entry.selectedTokenSets)) {
        if (state === 'enabled' || state === 'source' || state === 'disabled') selected[set] = state
      }
    }
    return [
      {
        id: typeof entry.id === 'string' ? entry.id : `theme-${index}`,
        name: entry.name,
        ...(typeof entry.group === 'string' ? { group: entry.group } : {}),
        selectedTokenSets: selected
      }
    ]
  })
}

/** Set names in order, from Tokens Studio's `$metadata.json`, or as found. */
export function setOrder(metadata: unknown, found: string[]): string[] {
  const listed =
    isObject(metadata) && Array.isArray(metadata.tokenSetOrder)
      ? metadata.tokenSetOrder.filter((name): name is string => typeof name === 'string')
      : []
  return [
    ...listed.filter((name) => found.includes(name)),
    ...found.filter((n) => !listed.includes(n))
  ]
}

/** A store from sets read separately (the multi-file layout) plus its themes and metadata. */
export function storeFromFiles(
  files: Record<string, unknown>,
  themes: unknown,
  metadata: unknown
): TokenStore {
  const order = setOrder(metadata, Object.keys(files))
  return {
    sets: order.map((name) => ({ name, tokens: parseTokenSet(name, files[name]) })),
    themes: parseThemes(themes)
  }
}

/** A store from one file holding every set as a top-level key, as Tokens Studio exports. */
export function storeFromSingleFile(data: unknown): TokenStore {
  if (!isObject(data)) return { sets: [], themes: [] }
  const files: Record<string, unknown> = {}
  const tokensAtTop = parseTokenSet('global', data).some((token) => !token.name.includes('.'))
  if (tokensAtTop)
    return { sets: [{ name: 'global', tokens: parseTokenSet('global', data) }], themes: [] }
  for (const [key, value] of Object.entries(data)) if (!key.startsWith('$')) files[key] = value
  return storeFromFiles(files, data.$themes, data.$metadata)
}

// Resolution.

/** Which sets a theme reads from: `enabled` ones are output, `source` ones only referenced. */
export function activeSets(
  store: TokenStore,
  theme: Theme | Theme[] | null
): { name: string; output: boolean }[] {
  const themes = theme === null ? [] : [theme].flat()
  if (themes.length === 0) return store.sets.map((set) => ({ name: set.name, output: true }))
  return store.sets.flatMap((set): { name: string; output: boolean }[] => {
    const states = new Set(themes.map((each) => each.selectedTokenSets[set.name]))
    if (states.has('enabled')) return [{ name: set.name, output: true }]
    if (states.has('source')) return [{ name: set.name, output: false }]
    return []
  })
}

const REFERENCE = /\{([^{}]+)\}/g
const MAX_DEPTH = 32

class Resolver {
  private written = new Map<string, Token>()
  private done = new Map<string, { value: unknown; error?: string }>()

  constructor(tokens: Token[]) {
    for (const token of tokens) this.written.set(token.name, token)
  }

  resolve(name: string, depth = 0, seen = new Set<string>()): { value: unknown; error?: string } {
    const cached = this.done.get(name)
    if (cached) return cached
    const token = this.written.get(name)
    if (!token) return { value: undefined, error: `No token named ${name}` }
    if (seen.has(name) || depth > MAX_DEPTH)
      return { value: undefined, error: `${name} refers to itself` }
    seen.add(name)
    const result = this.value(token, token.value, depth, seen)
    seen.delete(name)
    const final =
      result.error || !token.modify ? result : applyModifier(result.value, token.modify, this)
    this.done.set(name, final)
    return final
  }

  value(
    token: Token,
    value: unknown,
    depth: number,
    seen: Set<string>
  ): { value: unknown; error?: string } {
    if (Array.isArray(value)) {
      const parts = value.map((part) => this.value(token, part, depth, seen))
      const error = parts.find((part) => part.error)?.error
      return { value: parts.map((part) => part.value), ...(error ? { error } : {}) }
    }
    if (isObject(value)) {
      const out: JSONObject = {}
      for (const [key, part] of Object.entries(value)) {
        const resolved = this.value(token, part, depth, seen)
        if (resolved.error) return resolved
        out[key] = resolved.value
      }
      return { value: out }
    }
    if (typeof value !== 'string') return { value }
    const whole = /^\{([^{}]+)\}$/.exec(value.trim())
    if (whole) return this.resolve(whole[1], depth + 1, seen)
    let error: string | undefined
    const substituted = value.replaceAll(REFERENCE, (_, ref: string) => {
      const found = this.resolve(ref, depth + 1, seen)
      if (found.error) error ??= found.error
      return typeof found.value === 'string' || typeof found.value === 'number'
        ? String(found.value)
        : ''
    })
    if (error) return { value: undefined, error }
    return { value: computes(token.type) ? evaluate(substituted) : substituted }
  }
}

function computes(type: TokenType): boolean {
  return type === 'dimension' || type === 'number' || type === 'fontWeight' || type === 'duration'
}

/**
 * Arithmetic in a value, as `16px * 1.5` or `(4 + 2) * 2`: + − × ÷ and brackets over numbers that
 * may carry one unit, which the result keeps. Anything else is left as written.
 */
export function evaluate(text: string): string | number {
  const source = text.trim()
  if (!/[+\-*/()]/.test(source.replace(/^-/, '')) || /[a-z]\s*\(/i.test(source)) {
    return /^-?\d+(\.\d+)?$/.test(source) ? Number(source) : source
  }
  let unit = ''
  let at = 0
  const skip = () => {
    while (source[at] === ' ') at++
  }
  const number = (): number => {
    skip()
    if (source[at] === '(') {
      at++
      const inner = sum()
      skip()
      if (source[at] !== ')') throw new Error('Unclosed bracket')
      at++
      return inner
    }
    if (source[at] === '-') {
      at++
      return -number()
    }
    const match = /^(\d+(?:\.\d+)?|\.\d+)([a-z%]*)/i.exec(source.slice(at))
    if (!match) throw new Error('Not a number')
    at += match[0].length
    if (match[2]) unit ||= match[2]
    return Number(match[1])
  }
  const product = (): number => {
    let value = number()
    for (skip(); source[at] === '*' || source[at] === '/'; skip()) {
      const op = source[at++]
      const right = number()
      value = op === '*' ? value * right : value / right
    }
    return value
  }
  const sum = (): number => {
    let value = product()
    for (skip(); source[at] === '+' || source[at] === '-'; skip()) {
      const op = source[at++]
      const right = product()
      value = op === '+' ? value + right : value - right
    }
    return value
  }
  try {
    const value = sum()
    skip()
    if (at !== source.length || !Number.isFinite(value)) return source
    const rounded = Math.round(value * 1000) / 1000
    return unit ? `${rounded}${unit}` : rounded
  } catch {
    return source
  }
}

// Colors, for modifiers.

type RGBA = [number, number, number, number]

export function colorChannels(value: string): RGBA | null {
  const text = value.trim().toLowerCase()
  const hex = /^#([\da-f]{3,8})$/.exec(text)?.[1]
  if (hex && [3, 4, 6, 8].includes(hex.length)) {
    const full = hex.length <= 4 ? [...hex].map((c) => c + c).join('') : hex
    const channel = (index: number) => Number.parseInt(full.slice(index, index + 2), 16)
    return [channel(0), channel(2), channel(4), full.length === 8 ? channel(6) / 255 : 1]
  }
  const rgb = /^rgba?\(([^)]+)\)$/.exec(text)?.[1]
  if (!rgb) return null
  const parts = rgb.split(/[\s,/]+/).filter((part) => part !== '')
  const numbers = parts.map((part) =>
    part.endsWith('%') ? Number.parseFloat(part) / 100 : Number.parseFloat(part)
  )
  if (numbers.length < 3 || numbers.some(Number.isNaN)) return null
  return [numbers[0], numbers[1], numbers[2], numbers[3] ?? 1]
}

export function colorHex([r, g, b, a]: RGBA): string {
  const byte = (n: number) =>
    Math.round(Math.min(255, Math.max(0, n)))
      .toString(16)
      .padStart(2, '0')
  const alpha = a < 1 ? byte(a * 255) : ''
  return `#${byte(r)}${byte(g)}${byte(b)}${alpha}`.toUpperCase()
}

function applyModifier(
  value: unknown,
  modify: ColorModifier,
  resolver: Resolver
): { value: unknown; error?: string } {
  const color = typeof value === 'string' ? colorChannels(value) : null
  if (!color) return { value, error: 'A color modifier needs a color value' }
  const [r, g, b, a] = color
  const amount = Math.min(1, Math.max(0, modify.value))
  if (modify.type === 'alpha') return { value: colorHex([r, g, b, amount]) }
  if (modify.type === 'lighten') {
    return {
      value: colorHex([r + (255 - r) * amount, g + (255 - g) * amount, b + (255 - b) * amount, a])
    }
  }
  if (modify.type === 'darken') {
    return { value: colorHex([r * (1 - amount), g * (1 - amount), b * (1 - amount), a]) }
  }
  const referenced = /^\{([^{}]+)\}$/.exec(modify.color ?? '')
  const other = referenced ? resolver.resolve(referenced[1]).value : modify.color
  const mixWith = typeof other === 'string' ? colorChannels(other) : null
  if (!mixWith) return { value, error: 'Mix needs a second color' }
  const blend = (from: number, to: number) => from + (to - from) * amount
  return {
    value: colorHex([
      blend(r, mixWith[0]),
      blend(g, mixWith[1]),
      blend(b, mixWith[2]),
      blend(a, mixWith[3])
    ])
  }
}

/** Every token a theme outputs, with its value worked out. */
export function resolveTokens(
  store: TokenStore,
  theme: Theme | Theme[] | null = null
): ResolvedToken[] {
  const active = new Map(activeSets(store, theme).map((set) => [set.name, set.output]))
  const all: Token[] = []
  const output = new Map<string, Token>()
  const layerOf = new Map<Token, string>()
  // Layers come first in the store, so a project's own value wins over a team's or an org's.
  for (const set of store.sets) {
    const shown = active.get(set.name)
    if (shown === undefined) continue
    for (const token of set.tokens) {
      all.push(token)
      if (set.layer) layerOf.set(token, set.layer)
      if (shown) output.set(token.name, token)
    }
  }
  const resolver = new Resolver(all)
  return [...output.values()].map((token) => {
    const { value, error } = resolver.resolve(token.name)
    const written =
      typeof token.value === 'string' && token.value !== value ? token.value : undefined
    const out: ResolvedToken = {
      name: token.name,
      type: token.type,
      value,
      description: token.description,
      set: token.set
    }
    const layer = layerOf.get(token)
    if (layer) out.layer = layer
    if (written) out.from = written
    if (error) out.error = error
    return out
  })
}

// Writing tokens back.

/** One set as DTCG JSON, for its file. */
export function setJSON(tokens: Token[]): string {
  return `${JSON.stringify(setObject(tokens), null, 2)}\n`
}

/** Every set in one file, as Tokens Studio's single-file sync reads it (`$themes`, `$metadata`). */
export function singleFileJSON(store: TokenStore, themes: Theme[] = store.themes): string {
  const out: JSONObject = {}
  for (const set of store.sets) if (!set.layer) out[set.name] = setObject(set.tokens)
  out.$themes = themes
  out.$metadata = { tokenSetOrder: store.sets.filter((set) => !set.layer).map((set) => set.name) }
  return `${JSON.stringify(out, null, 2)}\n`
}

function setObject(tokens: Token[]): JSONObject {
  const root: JSONObject = {}
  for (const token of tokens) {
    const parts = token.name.split('.')
    let node = root
    for (const part of parts.slice(0, -1)) {
      if (!isObject(node[part])) node[part] = {}
      node = node[part] as JSONObject
    }
    const written: JSONObject = { $type: token.type, $value: token.value }
    node[parts.at(-1) ?? token.name] = written
    if (token.description) written.$description = token.description
    if (token.modify) written.$extensions = { 'studio.tokens': { modify: token.modify } }
  }
  return root
}

export function themesJSON(themes: Theme[]): string {
  return `${JSON.stringify(themes, null, 2)}\n`
}

export function metadataJSON(store: TokenStore): string {
  return `${JSON.stringify({ tokenSetOrder: store.sets.map((set) => set.name) }, null, 2)}\n`
}
