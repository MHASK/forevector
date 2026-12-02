/**
 * Variables as people work with them, over the token sets underneath: collections (Palette,
 * Semantic, Brand…), each with its modes (Light/Dark, Brand A/B) as columns, its variables in
 * groups (`text/primary`, shown as folders), and values that can be a literal, an alias of another
 * variable, arithmetic, or a color adjusted from another.
 *
 * - A collection with modes is one token set per mode, named `collection/mode`, as Tokens Studio
 *   teams lay out light and dark.
 * - A collection without modes is one set.
 * - Collections combine: one mode is picked per collection, so a Brand × Mode matrix needs no
 *   extra sets.
 * - In CSS each mode beyond the first becomes `[data-<collection>="<mode>"]`, so a page switches a
 *   collection by setting one attribute.
 */
import {
  cssDeclarations,
  cssVariable,
  kebab,
  nested,
  tailwindName,
  tailwindNamespace
} from './token/css'
import {
  resolveTokens,
  type ResolvedToken,
  type SetState,
  type Theme,
  type Token,
  type TokenStore,
  type TokenType
} from './token/tokens'

/** The one column of a collection without modes. */
export const SINGLE_MODE = 'Value'

export interface Collection {
  name: string
  modes: string[]
  /** The set holding each mode's values. */
  sets: Record<string, string>
}

export function collections(store: TokenStore): Collection[] {
  const found = new Map<string, Collection>()
  for (const set of store.sets) {
    const slash = set.name.indexOf('/')
    const name = slash === -1 ? set.name : set.name.slice(0, slash)
    const mode = slash === -1 ? SINGLE_MODE : set.name.slice(slash + 1)
    const collection = found.get(name) ?? { name, modes: [], sets: {} }
    collection.modes.push(mode)
    collection.sets[mode] = set.name
    found.set(name, collection)
  }
  return [...found.values()]
}

/** Which mode each collection shows; the first mode where none is picked. */
export type ModeChoice = Record<string, string>

function chosenMode(collection: Collection, choice: ModeChoice): string {
  const picked = choice[collection.name]
  return picked && collection.modes.includes(picked) ? picked : collection.modes[0]
}

/** The sets a choice of modes reads, as a theme: picked modes output, the others only referenced. */
export function choiceTheme(store: TokenStore, choice: ModeChoice): Theme {
  const selected: Record<string, SetState> = {}
  for (const collection of collections(store)) {
    const mode = chosenMode(collection, choice)
    for (const [each, set] of Object.entries(collection.sets)) {
      selected[set] = each === mode ? 'enabled' : 'disabled'
    }
  }
  return { id: 'choice', name: 'choice', selectedTokenSets: selected }
}

export function resolveChoice(store: TokenStore, choice: ModeChoice = {}): ResolvedToken[] {
  return resolveTokens(store, choiceTheme(store, choice))
}

export interface VariableRow {
  name: string
  type: TokenType
  description: string
  /** Each mode's value as written, or undefined where the mode has none yet. */
  values: Record<string, unknown>
  modify: Record<string, Token['modify']>
  /** Per mode, the layer the value comes from where it is inherited, not the project's own. */
  layers: Record<string, string | undefined>
}

export function variables(store: TokenStore, collection: Collection): VariableRow[] {
  const rows = new Map<string, VariableRow>()
  for (const mode of collection.modes) {
    // A layer's set and the project's own can share a name: the project's, later, wins.
    for (const set of store.sets.filter((each) => each.name === collection.sets[mode])) {
      for (const token of set.tokens) {
        const row = rows.get(token.name) ?? {
          name: token.name,
          type: token.type,
          description: token.description,
          values: {},
          modify: {},
          layers: {}
        }
        row.values[mode] = token.value
        row.modify[mode] = token.modify
        row.layers[mode] = set.layer
        if (!set.layer) row.type = token.type
        rows.set(token.name, row)
      }
    }
  }
  return [...rows.values()]
}

/** A variable's group path and its own name: `text/primary` and `color.text.primary` both group. */
export function groupOf(name: string): { group: string; leaf: string } {
  const parts = name.split(/[./]/)
  return { group: parts.slice(0, -1).join(' / '), leaf: parts.at(-1) ?? name }
}

// Edits. Each changes the store in place; the caller saves the sets it touched.

function setNamed(store: TokenStore, name: string) {
  let set = store.sets.find((each) => each.name === name && !each.layer)
  if (!set) {
    set = { name, tokens: [] }
    store.sets.push(set)
  }
  return set
}

export function setValue(
  store: TokenStore,
  collection: Collection,
  mode: string,
  variable: { name: string; type: TokenType },
  value: unknown
): void {
  const set = setNamed(store, collection.sets[mode] ?? collection.name)
  const token = set.tokens.find((each) => each.name === variable.name)
  if (token) token.value = value
  else
    set.tokens.push({
      name: variable.name,
      type: variable.type,
      value,
      description: '',
      set: set.name
    })
}

export function setModifier(
  store: TokenStore,
  collection: Collection,
  mode: string,
  name: string,
  modify: Token['modify']
): void {
  const set = store.sets.find((each) => each.name === collection.sets[mode])
  const token = set?.tokens.find((each) => each.name === name)
  if (!token) return
  if (modify) token.modify = modify
  else delete token.modify
}

export function addVariable(
  store: TokenStore,
  collection: Collection,
  name: string,
  type: TokenType,
  value: unknown
): void {
  for (const mode of collection.modes) setValue(store, collection, mode, { name, type }, value)
}

export function removeVariable(store: TokenStore, collection: Collection, name: string): void {
  for (const set of Object.values(collection.sets)) {
    const found = store.sets.find((each) => each.name === set)
    if (found) found.tokens = found.tokens.filter((token) => token.name !== name)
  }
}

function renameAll(store: TokenStore, renamed: (name: string) => string): void {
  const rewrite = (value: unknown): unknown => {
    if (typeof value === 'string') {
      return value.replaceAll(/\{([^{}]+)\}/g, (_, ref: string) => `{${renamed(ref)}}`)
    }
    if (Array.isArray(value)) return value.map(rewrite)
    if (value && typeof value === 'object') {
      return Object.fromEntries(Object.entries(value).map(([key, part]) => [key, rewrite(part)]))
    }
    return value
  }
  for (const set of store.sets) {
    if (set.layer) continue
    for (const token of set.tokens) {
      token.name = renamed(token.name)
      token.value = rewrite(token.value)
      if (token.modify?.color) token.modify.color = String(rewrite(token.modify.color))
    }
  }
}

/** Renames one variable and every alias that points at it; a name already taken is refused. */
export function renameVariable(store: TokenStore, from: string, to: string): boolean {
  if (from === to || takenNames(store).has(to)) return false
  renameAll(store, (name) => (name === from ? to : name))
  return true
}

/** Renames a group: every variable under it, and the aliases that point at them. */
export function renameGroup(store: TokenStore, from: string, to: string): void {
  renameAll(store, (name) =>
    name.startsWith(`${from}.`) ? `${to}${name.slice(from.length)}` : name
  )
}

/**
 * Every name in use: variables, and the groups they sit in, since a variable named like a group
 * (`color` beside `color.white`) makes their references ambiguous.
 */
export function takenNames(store: TokenStore): Set<string> {
  const taken = new Set<string>()
  for (const set of store.sets) {
    for (const token of set.tokens) {
      const parts = token.name.split('.')
      for (let depth = 1; depth <= parts.length; depth++) taken.add(parts.slice(0, depth).join('.'))
    }
  }
  return taken
}

export function addCollection(store: TokenStore, name: string): void {
  setNamed(store, name)
}

/** Renames a collection: each of its sets keeps its mode. */
export function renameCollection(store: TokenStore, collection: Collection, to: string): void {
  const name = to.trim().replaceAll('/', '-')
  if (!name || store.sets.some((set) => set.name === name || set.name.startsWith(`${name}/`)))
    return
  for (const set of store.sets) {
    if (set.layer) continue
    if (set.name === collection.name) set.name = name
    else if (set.name.startsWith(`${collection.name}/`))
      set.name = `${name}${set.name.slice(collection.name.length)}`
    else continue
    for (const token of set.tokens) token.set = set.name
  }
}

export function removeCollection(store: TokenStore, collection: Collection): void {
  const sets = new Set(Object.values(collection.sets))
  store.sets = store.sets.filter((set) => set.layer || !sets.has(set.name))
}

/** A name for a new variable or mode that is not taken yet: `name`, `name 2`, `name 3`… */
export function freeName(taken: Iterable<string>, name: string, separator = '-'): string {
  const used = new Set(taken)
  if (!used.has(name)) return name
  for (let n = 2; ; n++) if (!used.has(`${name}${separator}${n}`)) return `${name}${separator}${n}`
}

/**
 * Adds a mode, starting as a copy of another mode's values. A collection's first extra mode moves
 * its single set to `collection/<first mode>`.
 */
export function addMode(
  store: TokenStore,
  collection: Collection,
  mode: string,
  firstMode = 'Mode 1'
): void {
  if (collection.modes.includes(mode)) return
  if (collection.modes.length === 1 && collection.modes[0] === SINGLE_MODE) {
    const set = store.sets.find((each) => each.name === collection.name)
    if (set) {
      set.name = `${collection.name}/${firstMode}`
      for (const token of set.tokens) token.set = set.name
    }
  }
  const source = store.sets.find(
    (each) => each.name.startsWith(`${collection.name}/`) || each.name === collection.name
  )
  const name = `${collection.name}/${mode}`
  store.sets.push({
    name,
    tokens: (source?.tokens ?? []).map((token) => ({ ...structuredClone(token), set: name }))
  })
}

export function removeMode(store: TokenStore, collection: Collection, mode: string): void {
  if (collection.modes.length <= 1) return
  store.sets = store.sets.filter((set) => set.name !== collection.sets[mode])
}

export function renameMode(
  store: TokenStore,
  collection: Collection,
  from: string,
  to: string
): void {
  const set = store.sets.find((each) => each.name === collection.sets[from])
  if (!set || !to.trim() || collection.modes.includes(to)) return
  set.name = `${collection.name}/${to.trim()}`
  for (const token of set.tokens) token.set = set.name
}

/** Themes for Tokens Studio, one group per collection with modes, one theme per mode. */
export function themesFor(store: TokenStore): Theme[] {
  const all = collections(store)
  return all.flatMap((collection) => {
    if (collection.modes.length <= 1) return []
    return collection.modes.map((mode) => {
      const selected: Record<string, SetState> = {}
      for (const other of all) {
        const otherMode = other === collection ? mode : other.modes[0]
        for (const [each, set] of Object.entries(other.sets)) {
          if (each === otherMode) selected[set] = other === collection ? 'enabled' : 'source'
        }
      }
      return {
        id: `${kebab(collection.name)}-${kebab(mode)}`,
        name: mode,
        group: collection.name,
        selectedTokenSets: selected
      }
    })
  })
}

// Code, for engineering.

export type CodeFormat = 'css' | 'scss' | 'tailwind' | 'js' | 'json'

export const CODE_FORMATS: { id: CodeFormat; label: string; file: string }[] = [
  { id: 'css', label: 'CSS variables', file: 'tokens.css' },
  { id: 'tailwind', label: 'Tailwind v4 theme', file: 'tokens.tailwind.css' },
  { id: 'scss', label: 'SCSS', file: '_tokens.scss' },
  { id: 'js', label: 'TypeScript', file: 'tokens.ts' },
  { id: 'json', label: 'JSON (DTCG)', file: 'tokens.json' }
]

const HEADER =
  '/* Design tokens, written by Forevector from tokens/. Change the tokens, not this file. */\n'

/**
 * Declarations for a block. A variable that is an alias of another one in the output refers to its
 * custom property, `var(--color-line)`, so changing a palette color or a mode at runtime flows
 * through every variable built on it.
 */
function declarations(tokens: ResolvedToken[], prefix: string, output: Set<string>): string[] {
  return tokens.flatMap((token) => {
    const alias = token.from ? /^\{([^{}]+)\}$/.exec(token.from.trim())?.[1] : undefined
    if (alias && output.has(alias) && typeof token.value !== 'object') {
      return [`  ${cssVariable(token.name, prefix)}: var(${cssVariable(alias, prefix)});`]
    }
    return cssDeclarations(token, prefix).map(([name, value]) => `  ${name}: ${value};`)
  })
}

function css(store: TokenStore, prefix: string): string {
  const base = resolveChoice(store).filter((token) => !token.error)
  const output = new Set(base.map((token) => token.name))
  const blocks = [`:root {\n${declarations(base, prefix, output).join('\n')}\n}`]
  for (const collection of collections(store)) {
    const owned = new Set(variables(store, collection).map((row) => row.name))
    for (const mode of collection.modes.slice(1)) {
      const tokens = resolveChoice(store, { [collection.name]: mode }).filter(
        (token) => owned.has(token.name) && !token.error
      )
      const selector = `[data-${kebab(collection.name)}="${kebab(mode)}"]`
      blocks.push(`${selector} {\n${declarations(tokens, prefix, output).join('\n')}\n}`)
    }
  }
  return `${HEADER}${blocks.join('\n\n')}\n`
}

/** The tokens as code, ready to drop into a project. */
export function exportCode(store: TokenStore, format: CodeFormat, prefix = ''): string {
  const base = resolveChoice(store).filter((token) => !token.error)
  if (format === 'css') return css(store, prefix)
  if (format === 'scss') {
    const lines = base.flatMap((token) =>
      cssDeclarations(token, prefix).map(([name, value]) => `$${name.slice(2)}: ${value};`)
    )
    return `${HEADER}${lines.join('\n')}\n`
  }
  if (format === 'tailwind') {
    const lines = base.flatMap((token) => {
      const namespace = tailwindNamespace(token)
      if (!namespace) return []
      const name = `--${namespace}-${tailwindName(token, namespace)}`
      return cssDeclarations(token).map(([, value]) => `  ${name}: ${value};`)
    })
    return `${HEADER}@theme {\n${lines.join('\n')}\n}\n`
  }
  if (format === 'js') {
    const modes: Record<string, unknown> = {}
    for (const collection of collections(store)) {
      if (collection.modes.length <= 1) continue
      modes[collection.name] = Object.fromEntries(
        collection.modes.map((mode) => [
          mode,
          nested(
            resolveChoice(store, { [collection.name]: mode }).filter((t) => !t.error),
            false
          )
        ])
      )
    }
    return `${HEADER}export const tokens = ${JSON.stringify(nested(base, false), null, 2)} as const\n\nexport const modes = ${JSON.stringify(modes, null, 2)} as const\n\nexport default tokens\n`
  }
  return `${JSON.stringify(nested(base, true), null, 2)}\n`
}
