/**
 * Components as a state tester lists them: each component with its states, each state drawn on
 * the canvas. A state is either an element inside an artboard, marked
 * `data-fv-component="Button" data-fv-state="hover"` (no state attribute means "default"), or a
 * whole artboard marked with `component` + `state` in canvas.json. A state the kit lists that
 * nothing draws is still to draw; a state drawn but missing from the kit still shows, so nothing
 * drawn goes unlisted.
 */
import { type BoardSpec } from '../project'
import { type BrandComponent } from './schema'

export interface Story {
  state: string
  /** The artboard that draws it, or null where none does yet. */
  board: string | null
  /** The element inside the artboard that is the component, or null for the whole artboard. */
  selector: string | null
  /** Listed in the kit's states (as opposed to only found on the canvas). */
  listed: boolean
}

export interface ComponentEntry {
  name: string
  description: string
  code: string
  story: string
  stories: Story[]
  /** In the kit (the project's own or a layer's), not only found on the canvas. */
  inKit: boolean
}

export const DEFAULT_STATE = 'default'

interface Drawn {
  board: string
  selector: string | null
}

const MARKED_TAG = /<[a-z][\w-]*\s[^>]*\bdata-fv-component\s*=\s*(?:"([^"]*)"|'([^']*)')[^>]*>/gi
const STATE_ATTRIBUTE = /\bdata-fv-state\s*=\s*(?:"([^"]*)"|'([^']*)')/i

function quoted(value: string): string {
  return `"${value.replaceAll('\\', '\\\\').replaceAll('"', '\\"')}"`
}

/** The CSS selector that finds a marked element: its component and state attributes. */
export function storySelector(component: string, state: string | null): string {
  const base = `[data-fv-component=${quoted(component)}]`
  return state === null ? `${base}:not([data-fv-state])` : `${base}[data-fv-state=${quoted(state)}]`
}

/** The components and states marked on elements in an artboard's source, first of each kept. */
export function markedElements(
  source: string
): { component: string; state: string; selector: string }[] {
  const found: { component: string; state: string; selector: string }[] = []
  for (const match of source.matchAll(MARKED_TAG)) {
    const component = (match.at(1) ?? match.at(2) ?? '').trim()
    if (!component) continue
    const stateMatch = STATE_ATTRIBUTE.exec(match[0])
    const written = stateMatch ? (stateMatch.at(1) ?? stateMatch.at(2) ?? '').trim() : null
    found.push({
      component,
      state: written || DEFAULT_STATE,
      selector: storySelector(
        component,
        stateMatch ? (stateMatch.at(1) ?? stateMatch.at(2) ?? '') : null
      )
    })
  }
  return found
}

export function componentIndex(
  components: BrandComponent[],
  boards: Record<string, BoardSpec>,
  sources: Record<string, string> = {}
): ComponentEntry[] {
  const drawn = new Map<string, Map<string, Drawn>>()
  const add = (component: string, state: string, at: Drawn) => {
    const states = drawn.get(component) ?? new Map<string, Drawn>()
    if (!states.has(state)) states.set(state, at)
    drawn.set(component, states)
  }
  // Marked elements first: an element is the component itself, an artboard only shows it.
  for (const name of Object.keys(boards)) {
    for (const mark of markedElements(sources[name] ?? '')) {
      add(mark.component, mark.state, { board: name, selector: mark.selector })
    }
  }
  for (const [name, spec] of Object.entries(boards)) {
    if (spec.component && spec.state)
      add(spec.component, spec.state, { board: name, selector: null })
  }
  const entries: ComponentEntry[] = components.map((component) => {
    const found = drawn.get(component.name) ?? new Map<string, Drawn>()
    const stories: Story[] = component.states.map((state) => ({
      state,
      board: found.get(state)?.board ?? null,
      selector: found.get(state)?.selector ?? null,
      listed: true
    }))
    for (const [state, at] of found) {
      if (!component.states.includes(state)) stories.push({ state, ...at, listed: false })
    }
    return { ...component, stories, inKit: true }
  })
  for (const [name, states] of drawn) {
    if (components.some((component) => component.name === name)) continue
    entries.push({
      name,
      description: '',
      code: '',
      story: '',
      inKit: false,
      // Default first, then in the order the canvas draws them, as a stories file lists them.
      stories: [...states]
        .toSorted(([a], [b]) => Number(b === DEFAULT_STATE) - Number(a === DEFAULT_STATE))
        .map(([state, at]) => ({ state, ...at, listed: false }))
    })
  }
  return entries.toSorted((a, b) => a.name.localeCompare(b.name))
}

const VARIABLE_USE = /var\(\s*(--[\w-]+)/g

/** The CSS custom properties an artboard uses, in the order it first uses them. */
export function variablesUsed(source: string): string[] {
  const found = new Set<string>()
  for (const match of source.matchAll(VARIABLE_USE)) found.add(match[1])
  return [...found]
}

/** Widths a state can be shown at; the artboard's own first. */
export const VIEWPORTS = [
  { id: 'board', label: 'Artboard', width: 0 },
  { id: 'mobile', label: 'Mobile', width: 375 },
  { id: 'tablet', label: 'Tablet', width: 768 },
  { id: 'desktop', label: 'Desktop', width: 1440 }
] as const
export type ViewportID = (typeof VIEWPORTS)[number]['id']

const PSEUDO =
  /::?(?:before|after|marker|placeholder|selection|hover|focus-visible|focus-within|focus|active|visited)\b/g
const VARIABLE = /var\(\s*(--[\w-]+)/g

/** A sheet's rules, or null for one from another origin, which can't be read. */
function readableRules(sheet: CSSStyleSheet): CSSRuleList | null {
  try {
    return sheet.cssRules
  } catch {
    return null
  }
}

/**
 * The CSS variables a story's element reads, with their values in the modes shown: from its own
 * and its children's inline styles and from the page's rules that match them (hover and focus
 * rules counted as matching).
 */
export function variablesOf(element: Element): { name: string; value: string }[] {
  const doc = element.ownerDocument
  const nodes = [element, ...element.querySelectorAll('*')]
  const found = new Set<string>()
  const scan = (text: string) => {
    for (const match of text.matchAll(VARIABLE)) found.add(match[1])
  }
  for (const node of nodes) scan(node.getAttribute('style') ?? '')
  const matches = (selector: string) => {
    try {
      const plain = selector.replaceAll(PSEUDO, '') || '*'
      return nodes.some((node) => node.matches(plain))
    } catch {
      return false
    }
  }
  const walk = (rules: CSSRuleList) => {
    for (const rule of Array.from(rules)) {
      if ('selectorText' in rule && typeof rule.selectorText === 'string') {
        if (matches(rule.selectorText)) scan(rule.cssText)
      } else if ('cssRules' in rule) walk(rule.cssRules as CSSRuleList)
    }
  }
  for (const sheet of Array.from(doc.styleSheets)) {
    const rules = readableRules(sheet)
    if (rules) walk(rules)
  }
  const style = doc.defaultView?.getComputedStyle(element)
  return [...found]
    .sort((a, b) => a.localeCompare(b))
    .map((name) => ({ name, value: style?.getPropertyValue(name).trim() ?? '' }))
}

/** An element's markup as it sits in its artboard, its indentation taken off. */
export function markupOf(element: Element): string {
  const lines = element.outerHTML.split('\n')
  const pad = /^\s*/.exec(lines.at(-1) ?? '')?.[0].length ?? 0
  return lines
    .map((line, index) =>
      index === 0 ? line : line.slice(Math.min(pad, /^\s*/.exec(line)?.[0].length ?? 0))
    )
    .join('\n')
}
