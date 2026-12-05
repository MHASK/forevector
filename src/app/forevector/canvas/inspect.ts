/**
 * Reading an artboard's live HTML the way the canvas panel presents it: what kind of layer an
 * element is, the type scale and colors the project already uses (its text styles and theme), and
 * where each of an element's styles comes from (the Code tab).
 */
import { compact } from 'es-toolkit'

export type LayerKind =
  | 'Row'
  | 'Column'
  | 'Grid'
  | 'Text'
  | 'Image'
  | 'Icon'
  | 'Frame'
  | 'Rectangle'
  | 'Ellipse'
  | 'Line'
  | 'Polygon'
  | 'Star'
  | 'Vector'

/** What a shape tool drew, so the layers name it as Figma does: `rectangle`, `star`, … */
export const SHAPE = 'data-fv-shape'

const SHAPE_KINDS: Partial<Record<string, LayerKind>> = {
  frame: 'Frame',
  rectangle: 'Rectangle',
  ellipse: 'Ellipse',
  line: 'Line',
  polygon: 'Polygon',
  star: 'Star',
  vector: 'Vector',
  image: 'Image'
}

const SKIPPED_TAGS = new Set([
  'SCRIPT',
  'STYLE',
  'TEMPLATE',
  'BR',
  'META',
  'LINK',
  'TITLE',
  'HELMET'
])

function view(element: Element): Window {
  return element.ownerDocument.defaultView ?? window
}

export function computed(element: Element): CSSStyleDeclaration {
  return view(element).getComputedStyle(element)
}

/** The element children that are layers of their own: no scripts, styles, or a vector's parts. */
export function layerChildren(element: Element): Element[] {
  if (element.localName === 'svg') return []
  return [...element.children].filter((child) => !SKIPPED_TAGS.has(child.tagName.toUpperCase()))
}

function ownText(element: Element): string {
  let text = ''
  for (const node of element.childNodes) {
    if (node.nodeType === Node.TEXT_NODE) text += node.textContent ?? ''
  }
  return text.replaceAll(/\s+/g, ' ').trim()
}

export function layerKind(element: Element): LayerKind {
  const shape = SHAPE_KINDS[element.getAttribute(SHAPE) ?? '']
  if (shape) return shape
  if (element.localName === 'svg') return 'Icon'
  if (
    element.localName === 'img' ||
    element.localName === 'video' ||
    element.localName === 'canvas'
  )
    return 'Image'
  const empty = layerChildren(element).length === 0
  if (empty && hasText(element)) return 'Text'
  const style = computed(element)
  if (style.display.includes('grid')) return 'Grid'
  if (style.display.includes('flex'))
    return style.flexDirection.startsWith('column') ? 'Column' : 'Row'
  // An empty box draws a rectangle.
  if (empty) return 'Rectangle'
  if (ownText(element)) return 'Text'
  return 'Frame'
}

function quoted(text: string, max = 28): string {
  const clean = text.replaceAll(/\s+/g, ' ').trim()
  return `“${clean.length > max ? `${clean.slice(0, max).trimEnd()}…` : clean}”`
}

/** The second half of a layer's name: its text, its label, or its class, as the panel lists it. */
export function layerDetail(element: Element, kind = layerKind(element)): string {
  const text = element.textContent.trim()
  const label = element.getAttribute('aria-label')
  const firstClass = element.classList[0]
  if (kind === 'Text') {
    if (text) return quoted(text)
    if (label) return label
    return firstClass ? `.${firstClass}` : ''
  }
  if (firstClass) return `.${firstClass}`
  if (label) return label
  return text ? quoted(text) : ''
}

/** Whether an element, or one inside it, shows text, which earns it the Text section. */
export function hasText(element: Element): boolean {
  return element.localName !== 'svg' && element.textContent.trim().length > 0
}

/** `rgb()` and `rgba()` as uppercase hex, with alpha only when it is not opaque. */
export function cssColorToHex(value: string): string | null {
  const match = value.match(/rgba?\(([^)]+)\)/)
  if (!match) return null
  const parts = compact(match[1].split(/[\s,/]+/)).map(Number)
  const [r = 0, g = 0, b = 0] = parts
  const alpha = parts.length > 3 ? parts[3] : 1
  if (alpha === 0) return null
  const hex = (n: number) => Math.round(n).toString(16).padStart(2, '0')
  const rgb = `#${hex(r)}${hex(g)}${hex(b)}`.toUpperCase()
  return alpha < 1 ? `${rgb}${hex(alpha * 255)}`.toUpperCase() : rgb
}

export function walkElements(root: Element, visit: (element: Element) => void): void {
  visit(root)
  for (const child of layerChildren(root)) walkElements(child, visit)
}

export interface TextStyle {
  name: string
  size: number
  family: string
  weight: string
  lineHeight: string
  letterSpacing: string
}

type Role = 'heading' | 'link' | 'button' | 'code' | 'strong' | 'label' | 'body' | 'caption'

const ROLE_NAMES: Record<Role, string> = {
  heading: 'Heading',
  link: 'Link',
  button: 'Button',
  code: 'Code',
  strong: 'Strong',
  label: 'Label',
  body: 'Body',
  caption: 'Caption'
}

function textRole(element: Element, style: CSSStyleDeclaration, size: number): Role | null {
  const tag = element.localName
  if (/^h[1-6]$/.test(tag)) return 'heading'
  if (tag === 'a') return 'link'
  if (tag === 'button' || /\bbtn|button\b/.test(element.className.toString())) return 'button'
  if (tag === 'code' || tag === 'pre' || tag === 'kbd') return 'code'
  if (tag === 'strong' || tag === 'b') return 'strong'
  if (tag === 'label' || (style.textTransform === 'uppercase' && size <= 12)) return 'label'
  if (tag === 'p') return 'body'
  if (tag === 'small' || tag === 'figcaption' || tag === 'caption') return 'caption'
  return null
}

export function familyName(family: string): string {
  return (family.split(',')[0] ?? family).replaceAll(/["']/g, '').trim()
}

/**
 * The project's type scale: one style per text size its artboards use, named by what most text
 * of that size is (headings numbered from the largest), as the panel's Text style list shows it.
 */
export function textStyles(roots: Element[]): TextStyle[] {
  interface Group {
    size: number
    roles: Map<Role, number>
    samples: Map<string, { count: number; style: Omit<TextStyle, 'name'> }>
  }
  const groups = new Map<number, Group>()
  for (const root of roots) {
    walkElements(root, (element) => {
      if (!ownText(element)) return
      const style = computed(element)
      const size = Number.parseFloat(style.fontSize)
      if (!Number.isFinite(size)) return
      let group = groups.get(size)
      if (!group) {
        group = { size, roles: new Map(), samples: new Map() }
        groups.set(size, group)
      }
      const role = textRole(element, style, size)
      if (role) group.roles.set(role, (group.roles.get(role) ?? 0) + 1)
      const sample = {
        size,
        family: style.fontFamily,
        weight: style.fontWeight,
        lineHeight: style.lineHeight,
        letterSpacing: style.letterSpacing
      }
      const key = JSON.stringify(sample)
      const known = group.samples.get(key)
      if (known) known.count++
      else group.samples.set(key, { count: 1, style: sample })
    })
  }
  const sorted = [...groups.values()].sort((a, b) => b.size - a.size)
  let heading = 0
  return sorted.map((group) => {
    const role = [...group.roles.entries()].sort((a, b) => b[1] - a[1]).at(0)?.[0] ?? null
    const sample = [...group.samples.values()].sort((a, b) => b.count - a.count)[0].style
    let name: string
    if (role === 'heading' || (!role && group.size >= 16)) name = `Heading ${++heading}`
    else if (role) name = ROLE_NAMES[role]
    else name = familyName(sample.family)
    return { name, ...sample }
  })
}

/** The text style an element's size belongs to. */
export function textStyleOf(element: Element, styles: TextStyle[]): TextStyle | null {
  const size = Number.parseFloat(computed(element).fontSize)
  return styles.find((style) => style.size === size) ?? null
}

/** The colors the project uses, most used first: its theme, as the color picker offers it. */
export function themeColors(roots: Element[], limit = 40): string[] {
  const counts = new Map<string, number>()
  const add = (value: string) => {
    const hex = cssColorToHex(value)
    if (hex) counts.set(hex, (counts.get(hex) ?? 0) + 1)
  }
  for (const root of roots) {
    walkElements(root, (element) => {
      const style = computed(element)
      if (ownText(element)) add(style.color)
      add(style.backgroundColor)
      if (Number.parseFloat(style.borderTopWidth) > 0) add(style.borderTopColor)
    })
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([hex]) => hex)
}

export interface Declaration {
  property: string
  value: string
}

function declarations(style: CSSStyleDeclaration): Declaration[] {
  const list: Declaration[] = []
  for (let i = 0; i < style.length; i++) {
    const property = style.item(i)
    list.push({ property, value: style.getPropertyValue(property) })
  }
  return list
}

/** Shorthands the browser expands, folded back so the Code tab reads as it was written. */
function asWritten(list: Declaration[], cssText: string): Declaration[] {
  const written = compact(cssText.split(';').map((part) => part.trim())).map((part) => {
    const at = part.indexOf(':')
    return { property: part.slice(0, at).trim(), value: part.slice(at + 1).trim() }
  })
  return written.length > 0 ? written : list
}

function readRules(sheet: CSSStyleSheet): CSSRuleList | null {
  try {
    return sheet.cssRules
  } catch (error) {
    if (error instanceof DOMException && error.name === 'SecurityError') return null
    throw error
  }
}

/** Whether a selector matches; a selector this browser cannot parse matches nothing. */
function matchesSelector(element: Element, selector: string): boolean {
  try {
    return element.matches(selector)
  } catch (error) {
    if (error instanceof DOMException && error.name === 'SyntaxError') return false
    throw error
  }
}

function styleRules(doc: Document): CSSStyleRule[] {
  const rules: CSSStyleRule[] = []
  const collect = (list: CSSRuleList) => {
    for (const rule of list) {
      if (rule instanceof (doc.defaultView ?? window).CSSStyleRule) rules.push(rule)
      else if ('cssRules' in rule) collect((rule as CSSGroupingRule).cssRules)
    }
  }
  for (const sheet of doc.styleSheets) {
    // An `xml-stylesheet` instruction owns a sheet too, and is no element.
    const owner = sheet.ownerNode
    if (owner && 'hasAttribute' in owner && owner.hasAttribute('data-fv-editor')) continue
    // A stylesheet from another origin keeps its rules to itself, and reading them throws.
    const rules = readRules(sheet)
    if (rules) collect(rules)
  }
  return rules
}

export interface RuleBlock {
  selector: string
  declarations: Declaration[]
}

/** The rules that style an element itself: its own `style` first, then matching rules. */
export function ownRules(element: Element): RuleBlock[] {
  const blocks: RuleBlock[] = []
  // An element of no HTML or SVG kind has no inline style.
  const inline = (element as Element & Partial<ElementCSSInlineStyle>).style
  if (inline?.length) {
    blocks.push({ selector: '', declarations: asWritten(declarations(inline), inline.cssText) })
  }
  for (const rule of styleRules(element.ownerDocument)) {
    if (matchesSelector(element, rule.selectorText)) {
      blocks.push({
        selector: rule.selectorText,
        declarations: asWritten(declarations(rule.style), rule.style.cssText)
      })
    }
  }
  return blocks
}

const INHERITED = [
  'color',
  'font-family',
  'font-size',
  'font-weight',
  'font-style',
  'line-height',
  'letter-spacing',
  'text-align',
  'text-transform',
  'white-space'
]

export interface InheritedBlock {
  from: Element
  declarations: Declaration[]
}

function declares(element: Element, property: string): string | null {
  for (const block of ownRules(element)) {
    const hit = block.declarations.find(
      (declaration) =>
        declaration.property === property ||
        (property.startsWith('font-') && declaration.property === 'font')
    )
    if (hit) return hit.value
  }
  return null
}

/** The inherited styles an element takes from its ancestors, grouped by the one that sets them. */
export function inheritedRules(element: Element): InheritedBlock[] {
  const blocks = new Map<Element, Declaration[]>()
  for (const property of INHERITED) {
    if (declares(element, property)) continue
    for (let ancestor = element.parentElement; ancestor; ancestor = ancestor.parentElement) {
      const value = declares(ancestor, property)
      if (value === null) continue
      const list = blocks.get(ancestor) ?? []
      list.push({ property, value })
      blocks.set(ancestor, list)
      break
    }
  }
  return [...blocks.entries()].map(([from, list]) => ({ from, declarations: list }))
}

export type SizeMode = 'hug' | 'fixed' | 'fill'

/** As the canvas panel reads it: a set length is Fixed, a full one Fill, anything else Hug. */
export function sizeMode(element: HTMLElement, axis: 'width' | 'height'): SizeMode {
  const value = element.style.getPropertyValue(axis)
  if (value === '100%') return 'fill'
  if (value && value !== 'auto') return 'fixed'
  return 'hug'
}

export function setSizeMode(element: HTMLElement, axis: 'width' | 'height', mode: SizeMode): void {
  const box = element.getBoundingClientRect()
  if (mode === 'fixed') element.style.setProperty(axis, `${Math.round(box[axis])}px`)
  else if (mode === 'fill') element.style.setProperty(axis, '100%')
  else element.style.removeProperty(axis)
}

export type PositionMode = 'inline' | 'absolute' | 'fixed' | 'sticky'

export function positionMode(element: Element): PositionMode {
  const position = computed(element).position
  if (position === 'absolute' || position === 'fixed' || position === 'sticky') return position
  return 'inline'
}

export function setPositionMode(element: HTMLElement, mode: PositionMode): void {
  if (mode === 'inline') {
    for (const property of ['position', 'left', 'top']) element.style.removeProperty(property)
    return
  }
  const left = element.offsetLeft
  const top = element.offsetTop
  element.style.setProperty('position', mode)
  if (mode === 'absolute') {
    element.style.setProperty('left', `${left}px`)
    element.style.setProperty('top', `${top}px`)
  }
}

export const WEIGHT_NAMES: Record<string, string> = {
  '100': 'Thin',
  '200': 'Extra Light',
  '300': 'Light',
  '400': 'Regular',
  '500': 'Medium',
  '600': 'Semi Bold',
  '700': 'Bold',
  '800': 'Extra Bold',
  '900': 'Black'
}

/** The font families the project's artboards use, first families only. */
export function projectFonts(roots: Element[]): string[] {
  const families = new Set<string>()
  for (const root of roots) {
    walkElements(root, (element) => {
      if (ownText(element)) families.add(familyName(computed(element).fontFamily))
    })
  }
  return [...families]
}

/** A px value without its unit, or the keyword as it is (`normal`). */
export function pxValue(value: string): string {
  if (!value.endsWith('px')) return value
  const number = Number.parseFloat(value)
  return String(Math.round(number * 100) / 100)
}
