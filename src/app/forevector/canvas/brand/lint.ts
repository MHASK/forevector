/**
 * Checks the artboards against the brand kit, as a linter checks code: words the brand never uses
 * and the terms it prefers, spelling for its locale, reading level, pictures without alt text or
 * from places the brand does not allow, colors and type off the system, and component states no
 * artboard shows yet. Each finding points at the element, so a click selects it.
 */
import { compact } from 'es-toolkit'

import { type BrandKit } from './schema'

export type FindingKind = 'language' | 'imagery' | 'color' | 'type' | 'component'
export type Severity = 'error' | 'warning' | 'info'

export interface Finding {
  id: string
  kind: FindingKind
  severity: Severity
  message: string
  board: string | null
  element: HTMLElement | null
  /** What to write or use instead, where the brand says. */
  suggestion?: string
}

export interface LintBoard {
  name: string
  title: string
  body: HTMLElement
}

/** An artboard that shows one state of a component, as a story does. */
export interface Story {
  component: string
  state: string
}

/** A page of findings is enough to act on; more of the same rule says nothing new. */
const MAX_PER_RULE = 25
/** Colors this close (out of 255 per channel) count as the same swatch. */
const COLOR_TOLERANCE = 6
/** Pictures within 2% of a ratio count as that ratio. */
const RATIO_TOLERANCE = 0.02
/** Text shorter than this has no meaningful reading level. */
const MIN_WORDS_FOR_GRADE = 25
/** Elements a board's color and type checks look at, so a huge page stays quick. */
const MAX_ELEMENTS = 4000

// US and British spellings; the locale decides which side is wrong.
const SPELLINGS: [us: string, gb: string][] = [
  ['color', 'colour'],
  ['colors', 'colours'],
  ['colorful', 'colourful'],
  ['favorite', 'favourite'],
  ['favorites', 'favourites'],
  ['behavior', 'behaviour'],
  ['center', 'centre'],
  ['centered', 'centred'],
  ['organize', 'organise'],
  ['organized', 'organised'],
  ['organization', 'organisation'],
  ['analyze', 'analyse'],
  ['realize', 'realise'],
  ['optimize', 'optimise'],
  ['customize', 'customise'],
  ['personalized', 'personalised'],
  ['prioritize', 'prioritise'],
  ['practicing', 'practising'],
  ['catalog', 'catalogue'],
  ['gray', 'grey'],
  ['canceled', 'cancelled'],
  ['traveling', 'travelling'],
  ['labeled', 'labelled'],
  ['modeling', 'modelling'],
  ['defense', 'defence'],
  ['theater', 'theatre'],
  ['enrollment', 'enrolment'],
  ['fulfill', 'fulfil'],
  ['aluminum', 'aluminium']
]

const BRITISH_LOCALES = new Set(['en-gb', 'en-au', 'en-nz', 'en-ie', 'en-za', 'en-in'])

function spellingMap(locale: string): Map<string, string> | null {
  const lower = locale.toLowerCase()
  if (lower === 'en-us') return new Map(SPELLINGS.map(([us, gb]) => [gb, us]))
  if (BRITISH_LOCALES.has(lower)) return new Map(SPELLINGS)
  return null
}

function escapeRegExp(text: string): string {
  return text.replaceAll(/[.*+?^${}()|[\]\\]/g, String.raw`\$&`)
}

/** A whole word or phrase, in any case, not part of a longer word. */
function wordPattern(word: string): RegExp {
  return new RegExp(String.raw`(?<![\p{L}\p{N}])${escapeRegExp(word)}(?![\p{L}\p{N}])`, 'giu')
}

const SKIPPED_TAGS = new Set(['script', 'style', 'noscript', 'template', 'svg'])
/** `NodeFilter.SHOW_TEXT` and `Node.TEXT_NODE`, which every document (each artboard's frame too) shares. */
const SHOW_TEXT = 0x4
const TEXT_NODE = 3

/** The board's visible text, one entry per text node with the element holding it. */
function textNodes(body: HTMLElement): { element: HTMLElement; text: string }[] {
  const found: { element: HTMLElement; text: string }[] = []
  const walker = body.ownerDocument.createTreeWalker(body, SHOW_TEXT)
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const parent = node.parentElement
    const text = node.textContent?.trim()
    if (!parent || !text || SKIPPED_TAGS.has(parent.localName)) continue
    if (parent.closest('script, style, template')) continue
    found.push({ element: parent, text })
  }
  return found
}

function syllables(word: string): number {
  const lower = word.toLowerCase().replaceAll(/[^a-z]/g, '')
  if (lower.length <= 3) return 1
  const groups = lower.replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, '').match(/[aeiouy]{1,2}/g)
  return Math.max(1, groups?.length ?? 1)
}

/** Flesch–Kincaid grade level of a passage, or null if it is too short to tell. */
export function readingGrade(text: string): number | null {
  const words = text.match(/[\p{L}'’-]+/gu) ?? []
  if (words.length < MIN_WORDS_FOR_GRADE) return null
  const sentences = Math.max(1, text.split(/[.!?]+(?:\s|$)/).filter((s) => s.trim()).length)
  const syllableCount = words.reduce((sum, word) => sum + syllables(word), 0)
  return 0.39 * (words.length / sentences) + 11.8 * (syllableCount / words.length) - 15.59
}

class Findings {
  list: Finding[] = []
  private counts = new Map<string, number>()
  /** Repeats of one rule on one artboard, which show as one finding with a count. */
  private repeats = new Map<string, { finding: Finding; message: string; times: number }>()

  /** `repeat` names what counts as the same finding again; by default, the rule on one artboard. */
  add(
    rule: string,
    finding: Omit<Finding, 'id'>,
    repeat = finding.board && `${rule}|${finding.board}`
  ): void {
    const seen = repeat ? this.repeats.get(repeat) : undefined
    if (seen) {
      seen.times++
      seen.finding.message = `${seen.message} (${seen.times}×)`
      return
    }
    const count = this.counts.get(rule) ?? 0
    if (count >= MAX_PER_RULE) return
    this.counts.set(rule, count + 1)
    const added = { ...finding, id: `${rule}:${this.list.length}` }
    this.list.push(added)
    if (repeat) this.repeats.set(repeat, { finding: added, message: finding.message, times: 1 })
  }
}

function checkLanguage(kit: BrandKit, board: LintBoard, out: Findings): void {
  const { voice } = kit
  const spelling = spellingMap(voice.locale)
  const banned = compact(voice.banned).map((word) => ({ word, pattern: wordPattern(word) }))
  const terms = voice.terms.flatMap((term) =>
    compact(term.avoid).map((avoid) => ({ avoid, use: term.use, pattern: wordPattern(avoid) }))
  )
  for (const { element, text } of textNodes(board.body)) {
    for (const { word, pattern } of banned) {
      if (!pattern.test(text)) continue
      pattern.lastIndex = 0
      out.add(`banned:${word}`, {
        kind: 'language',
        severity: 'error',
        message: `“${word}” is on the brand’s never-write list`,
        board: board.name,
        element
      })
    }
    for (const { avoid, use, pattern } of terms) {
      if (!pattern.test(text)) continue
      pattern.lastIndex = 0
      out.add(`term:${avoid}`, {
        kind: 'language',
        severity: 'warning',
        message: `Say “${use}”, not “${avoid}”`,
        board: board.name,
        element,
        suggestion: use
      })
    }
    if (spelling) {
      for (const word of text.match(/\p{L}+/gu) ?? []) {
        const right = spelling.get(word.toLowerCase())
        if (!right) continue
        out.add(`spelling:${word.toLowerCase()}`, {
          kind: 'language',
          severity: 'warning',
          message: `“${word}” is not ${voice.locale} spelling`,
          board: board.name,
          element,
          suggestion: right
        })
      }
    }
    const grade = voice.readingGrade > 0 ? readingGrade(text) : null
    if (grade !== null && grade > voice.readingGrade + 0.5) {
      out.add('grade', {
        kind: 'language',
        severity: 'info',
        message: `Reads at grade ${Math.round(grade)}; the brand aims for ${voice.readingGrade}`,
        board: board.name,
        element
      })
    }
  }
}

/** Whether a picture's address is one the brand allows: a project folder or an address prefix. */
function allowedSource(src: string, resolved: string, sources: string[]): boolean {
  if (sources.length === 0) return true
  return sources.some((source) => {
    if (source.includes(':')) return resolved.startsWith(source) || src.startsWith(source)
    const folder = source.replace(/^\.?\//, '').replace(/\/?$/, '/')
    return (
      src.replace(/^\.?\//, '').startsWith(folder) ||
      new URL(resolved).pathname.includes(`/${folder}`)
    )
  })
}

function ratioOf(text: string): number | null {
  const [w, h] = text.split(':').map(Number)
  return w > 0 && h > 0 ? w / h : null
}

function checkImage(kit: BrandKit, board: LintBoard, image: HTMLImageElement, out: Findings) {
  const { imagery } = kit
  if (imagery.requireAlt && !image.hasAttribute('alt')) {
    out.add('alt', {
      kind: 'imagery',
      severity: 'error',
      message: 'Picture has no alt text',
      board: board.name,
      element: image
    })
  }
  const src = image.getAttribute('src') ?? ''
  if (src && !allowedSource(src, image.currentSrc || image.src, imagery.sources)) {
    out.add('source', {
      kind: 'imagery',
      severity: 'warning',
      message: `Picture comes from outside the brand’s sources: ${src.slice(0, 60)}`,
      board: board.name,
      element: image
    })
  }
  const ratios = imagery.ratios.map(ratioOf).filter((ratio): ratio is number => ratio !== null)
  if (ratios.length > 0 && image.naturalWidth > 0 && image.naturalHeight > 0) {
    const ratio = image.naturalWidth / image.naturalHeight
    if (!ratios.some((allowed) => Math.abs(ratio / allowed - 1) <= RATIO_TOLERANCE)) {
      out.add('ratio', {
        kind: 'imagery',
        severity: 'warning',
        message: `Picture is ${image.naturalWidth}×${image.naturalHeight}; allowed ratios are ${imagery.ratios.join(', ')}`,
        board: board.name,
        element: image
      })
    }
  }
}

function checkImagery(kit: BrandKit, board: LintBoard, out: Findings): void {
  for (const image of board.body.querySelectorAll('img')) checkImage(kit, board, image, out)
}

type RGB = [number, number, number]

/** `#rgb`, `#rrggbb(aa)` or `rgb(a)(…)` as red, green, blue; null for anything else. */
export function parseColor(value: string): RGB | null {
  const text = value.trim().toLowerCase()
  const hex = /^#([\da-f]{3,8})$/.exec(text)?.[1]
  if (hex) {
    const full = hex.length <= 4 ? [...hex].map((c) => c + c).join('') : hex
    return [0, 2, 4].map((at) => Number.parseInt(full.slice(at, at + 2), 16)) as RGB
  }
  const rgb = /^rgba?\(([^)]+)\)$/.exec(text)?.[1]
  if (!rgb) return null
  const parts = compact(rgb.split(/[\s,/]+/)).map(Number.parseFloat)
  if (parts.length < 3 || parts.slice(0, 3).some(Number.isNaN)) return null
  if (parts.length > 3 && parts[3] === 0) return null
  return [parts[0], parts[1], parts[2]]
}

function toHex([r, g, b]: RGB): string {
  return `#${[r, g, b].map((c) => Math.round(c).toString(16).padStart(2, '0')).join('')}`.toUpperCase()
}

function near(a: RGB, b: RGB): boolean {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) <= COLOR_TOLERANCE
}

const GENERIC_FAMILIES = new Set([
  'serif',
  'sans-serif',
  'monospace',
  'system-ui',
  'ui-sans-serif',
  'ui-serif',
  'ui-monospace',
  'cursive',
  'fantasy',
  'emoji',
  '-apple-system',
  'blinkmacsystemfont'
])

function firstFamily(value: string): string {
  return (value.split(',')[0] ?? '').trim().replaceAll(/^["']|["']$/g, '')
}

function hasOwnText(element: Element): boolean {
  return [...element.childNodes].some(
    (node) => node.nodeType === TEXT_NODE && node.textContent?.trim()
  )
}

/** Where a value off the system was first seen on the page, and how often it appears. */
interface Seen {
  board: string
  element: HTMLElement
  count: number
  boards: Set<string>
}

function tally(map: Map<string, Seen>, key: string, board: string, element: HTMLElement): void {
  const seen = map.get(key)
  if (seen) {
    seen.count++
    seen.boards.add(board)
  } else map.set(key, { board, element, count: 1, boards: new Set([board]) })
}

function where(seen: Seen): string {
  const others = seen.boards.size - 1
  return others > 0 ? `${seen.count}× on ${seen.boards.size} artboards` : `${seen.count}×`
}

interface SystemRules {
  palette: RGB[]
  families: Set<string>
  sizes: Set<number>
}

function systemRules(kit: BrandKit): SystemRules {
  const palette = compact(kit.colors.map((color) => parseColor(color.value)))
  const families = new Set(
    [...kit.fonts.map((font) => font.family), ...kit.textStyles.map((style) => style.family)].map(
      (family) => family.toLowerCase()
    )
  )
  return { palette, families, sizes: new Set(kit.textStyles.map((style) => style.size)) }
}

interface SystemTallies {
  colors: Map<string, Seen>
  fonts: Map<string, Seen>
  sizes: Map<string, Seen>
}

function tallyColors(rules: SystemRules, style: CSSStyleDeclaration, text: boolean): string[] {
  if (rules.palette.length === 0) return []
  const painted = [style.backgroundColor]
  if (text) painted.push(style.color)
  if (Number.parseFloat(style.borderTopWidth) > 0) painted.push(style.borderTopColor)
  const off: string[] = []
  for (const value of painted) {
    const rgb = parseColor(value)
    if (rgb && !rules.palette.some((swatch) => near(rgb, swatch))) off.push(toHex(rgb))
  }
  return off
}

function tallyType(
  rules: SystemRules,
  style: CSSStyleDeclaration,
  at: { board: string; element: HTMLElement },
  tallies: SystemTallies
): void {
  const { board, element } = at
  const family = firstFamily(style.fontFamily)
  const lower = family.toLowerCase()
  if (
    rules.families.size > 0 &&
    family &&
    !GENERIC_FAMILIES.has(lower) &&
    !rules.families.has(lower)
  ) {
    tally(tallies.fonts, family, board, element)
  }
  const size = Math.round(Number.parseFloat(style.fontSize) * 10) / 10
  if (rules.sizes.size > 0 && !rules.sizes.has(size)) {
    tally(tallies.sizes, String(size), board, element)
  }
}

/** One finding per value off the system across the page, most used first. */
function reportSystem(tallies: SystemTallies, out: Findings): void {
  const byCount = (map: Map<string, Seen>) => [...map].sort((a, b) => b[1].count - a[1].count)
  for (const [hex, seen] of byCount(tallies.colors)) {
    out.add(
      'color',
      {
        kind: 'color',
        severity: 'info',
        message: `${hex} is not in the palette (${where(seen)})`,
        board: seen.board,
        element: seen.element
      },
      `color:${hex}`
    )
  }
  for (const [family, seen] of byCount(tallies.fonts)) {
    out.add(
      'font',
      {
        kind: 'type',
        severity: 'warning',
        message: `Font ${family} is not one of the brand’s (${where(seen)})`,
        board: seen.board,
        element: seen.element
      },
      `font:${family}`
    )
  }
  for (const [size, seen] of byCount(tallies.sizes)) {
    out.add(
      'size',
      {
        kind: 'type',
        severity: 'info',
        message: `${size}px text matches no text style (${where(seen)})`,
        board: seen.board,
        element: seen.element
      },
      `size:${size}`
    )
  }
}

/** Colors, fonts and text sizes an artboard uses that the design system does not have. */
function checkSystem(rules: SystemRules, board: LintBoard, tallies: SystemTallies): void {
  const view = board.body.ownerDocument.defaultView
  if (!view) return
  const elements = [...board.body.querySelectorAll<HTMLElement>('*')].slice(0, MAX_ELEMENTS)
  for (const element of elements) {
    if (SKIPPED_TAGS.has(element.localName) || element.closest('svg')) continue
    const style = view.getComputedStyle(element)
    const text = hasOwnText(element)
    for (const hex of tallyColors(rules, style, text)) {
      tally(tallies.colors, hex, board.name, element)
    }
    if (text) tallyType(rules, style, { board: board.name, element }, tallies)
  }
}

/** Component states no artboard shows yet: the stories still to draw. */
function checkComponents(kit: BrandKit, stories: Story[], out: Findings): void {
  for (const component of kit.components) {
    const shown = new Set(
      stories.filter((story) => story.component === component.name).map((story) => story.state)
    )
    for (const state of component.states) {
      if (shown.has(state)) continue
      out.add(`state:${component.name}`, {
        kind: 'component',
        severity: 'info',
        message: `${component.name} · ${state} has no artboard yet`,
        board: null,
        element: null
      })
    }
  }
}

export function lintBrand(kit: BrandKit, boards: LintBoard[], stories: Story[]): Finding[] {
  const out = new Findings()
  const rules = systemRules(kit)
  const system = rules.palette.length > 0 || rules.families.size > 0 || rules.sizes.size > 0
  const tallies: SystemTallies = { colors: new Map(), fonts: new Map(), sizes: new Map() }
  for (const board of boards) {
    checkLanguage(kit, board, out)
    checkImagery(kit, board, out)
    if (system) checkSystem(rules, board, tallies)
  }
  reportSystem(tallies, out)
  checkComponents(kit, stories, out)
  const order: Record<Severity, number> = { error: 0, warning: 1, info: 2 }
  return out.list.sort((a, b) => order[a.severity] - order[b.severity])
}
