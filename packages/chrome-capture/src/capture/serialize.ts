/**
 * A page, or one element of it, as Tomadora's capture format (`../format.ts`): the tree as the
 * page shows it, open shadow roots flattened into it, each element with its computed style
 * inline, so it lays out the same without the page's stylesheets. Scripts, frames, hidden
 * elements and event handlers are left out; pictures keep their full addresses, and small ones
 * the page may read become data URLs; fields show what they hold, never a password.
 */
import {
  CAPTURE_FORMAT_VERSION,
  MAX_CAPTURE_BYTES,
  captureDocument,
  escapeHTML,
  type CaptureMeta
} from '../format'
import { UI_TAG } from './picker'
import { pseudoContent } from './pseudo'
import {
  createStyleDefaults,
  hasTransform,
  readStyle,
  styleDeclarations,
  type StyleDefaults,
  type StyleValues
} from './styles'

/** Elements nothing of which is shown, or which run code. */
const SKIPPED = new Set([
  'script',
  'noscript',
  'template',
  'style',
  'link',
  'meta',
  'base',
  'title',
  'head'
])

/** Elements whose content comes from elsewhere, kept as a box of their size. */
const PLACEHOLDERS = new Set(['iframe', 'frame', 'embed', 'object', 'portal', 'fencedframe'])

/** Elements with no closing tag. */
const VOID = new Set(['area', 'br', 'col', 'hr', 'img', 'input', 'source', 'track', 'wbr'])

/** The attributes kept on an HTML element; styles come from its computed style instead. */
const KEPT_ATTRIBUTES = new Set([
  'id',
  'class',
  'alt',
  'colspan',
  'rowspan',
  'type',
  'placeholder',
  'disabled',
  'multiple',
  'dir',
  'lang',
  'role',
  'aria-label',
  'start',
  'reversed',
  'open',
  'width',
  'height'
])

/** The SVG properties a capture writes on shapes inside an `<svg>`, which keep their attributes. */
const SVG_PROPERTIES = [
  'display',
  'visibility',
  'opacity',
  'color',
  'fill',
  'fill-opacity',
  'fill-rule',
  'stroke',
  'stroke-width',
  'stroke-opacity',
  'stroke-linecap',
  'stroke-linejoin',
  'stroke-dasharray',
  'stroke-dashoffset',
  'stop-color',
  'stop-opacity',
  'font-family',
  'font-size',
  'font-weight',
  'font-style',
  'text-anchor',
  'transform'
]

const SVG_NAMESPACE = 'http://www.w3.org/2000/svg'

/** `Node.TEXT_NODE` and `Node.ELEMENT_NODE`, which a page's own `Node` may not be there to name. */
const TEXT_NODE = 3
const ELEMENT_NODE = 1

const HTML_NAMESPACE = 'http://www.w3.org/1999/xhtml'

function isElement(node: Node): node is Element {
  return node.nodeType === ELEMENT_NODE
}

/** Whether `element` is the HTML element `tag`, by its name, which holds in any window. */
function isTag<K extends keyof HTMLElementTagNameMap>(
  element: Element,
  tag: K
): element is HTMLElementTagNameMap[K] {
  return element.localName === tag && element.namespaceURI === HTML_NAMESPACE
}

/** The most picture data a capture inlines in all, and in one picture. */
const INLINE_BUDGET = 4 * 1024 * 1024
const INLINE_IMAGE_MAX = 512 * 1024

/** A capture grew past its limit; it is refused rather than cut short. */
export class CaptureTooLargeError extends Error {
  constructor() {
    super('The capture is too large')
    this.name = 'CaptureTooLargeError'
  }
}

/** What a capture made: its markup and what it says about itself. */
export interface Capture {
  markup: string
  meta: CaptureMeta
}

export interface CaptureOptions {
  /** The most markup the capture may hold. */
  maxBytes?: number
}

/** Markup gathered piece by piece, refused once it grows past `limit`. */
class Output {
  private readonly parts: string[] = []
  private size = 0

  constructor(private readonly limit: number) {}

  push(part: string): void {
    this.size += part.length
    if (this.size > this.limit) throw new CaptureTooLargeError()
    this.parts.push(part)
  }

  text(): string {
    return this.parts.join('')
  }
}

const TEXT_ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;' }

function escapeText(text: string): string {
  return text.replace(/[&<>]/g, (character) => TEXT_ESCAPES[character] ?? character)
}

/** `value` as a full address against the document's base, or null for script addresses. */
function absolute(value: string, base: string): string | null {
  const trimmed = value.trim()
  if (!trimmed || /^javascript:/i.test(trimmed)) return null
  try {
    return new URL(trimmed, base).href
  } catch {
    return null
  }
}

function attribute(name: string, value: string): string {
  return ` ${name}="${escapeHTML(value)}"`
}

function styleAttribute(declarations: readonly string[]): string {
  return declarations.length > 0 ? attribute('style', declarations.join('; ')) : ''
}

/** One capture's walk over the page. */
class Walker {
  private inlined = 0

  constructor(
    private readonly document: Document,
    private readonly defaults: StyleDefaults,
    private readonly output: Output
  ) {}

  private get view(): Window {
    const view = this.document.defaultView
    if (!view) throw new Error('The page has no window')
    return view
  }

  private computed(element: Element, pseudo?: string): StyleValues {
    return readStyle(this.view.getComputedStyle(element, pseudo), this.defaults.names)
  }

  /** An element's declarations: what differs from its tag's default and from its parent. */
  private declarations(
    element: Element,
    values: StyleValues,
    parent: StyleValues | null,
    tag = element.localName
  ): string[] {
    const declarations = styleDeclarations(
      values,
      this.defaults.forTag(tag, element.namespaceURI),
      parent
    )
    if (hasTransform(values)) {
      const origin = this.view.getComputedStyle(element).getPropertyValue('transform-origin')
      if (origin) declarations.push(`transform-origin: ${origin}`)
    }
    return declarations
  }

  /** A small picture the page may read, as a data URL; null when it is too large or not ours. */
  private inlinedImage(image: HTMLImageElement): string | null {
    if (!image.complete || image.naturalWidth === 0) return null
    const source = image.currentSrc || image.src
    if (source.startsWith('data:')) return source
    if (this.inlined >= INLINE_BUDGET) return null
    if (!URL.canParse(source) || new URL(source).origin !== this.view.location.origin) return null
    if (image.naturalWidth * image.naturalHeight > 2_000_000) return null
    const canvas = this.document.createElement('canvas')
    canvas.width = image.naturalWidth
    canvas.height = image.naturalHeight
    const context = canvas.getContext('2d')
    if (!context) return null
    try {
      context.drawImage(image, 0, 0)
      const type = /\.jpe?g(?:$|[?#])/i.test(source) ? 'image/jpeg' : 'image/png'
      const data = canvas.toDataURL(type, 0.92)
      if (data.length > INLINE_IMAGE_MAX) return null
      this.inlined += data.length
      return data
    } catch {
      // A picture the page drew from elsewhere cannot be read back.
      return null
    }
  }

  private canvasImage(canvas: HTMLCanvasElement): string | null {
    if (canvas.width === 0 || canvas.height === 0 || this.inlined >= INLINE_BUDGET) return null
    try {
      const data = canvas.toDataURL('image/png')
      if (data.length > INLINE_IMAGE_MAX) return null
      this.inlined += data.length
      return data
    } catch {
      return null
    }
  }

  /** The HTML attributes kept on `element`, its addresses made full. */
  private htmlAttributes(element: Element): string {
    const base = this.document.baseURI
    let attributes = ''
    for (const { name, value } of Array.from(element.attributes)) {
      if (!KEPT_ATTRIBUTES.has(name)) continue
      if ((name === 'width' || name === 'height') && element.localName !== 'img') continue
      if (name === 'type' && element.localName !== 'input' && element.localName !== 'button') {
        continue
      }
      attributes += attribute(name, value)
    }
    if (isTag(element, 'a')) {
      const href = absolute(element.getAttribute('href') ?? '', base)
      if (href) attributes += attribute('href', href)
    }
    return attributes
  }

  /** What a field shows, written where markup shows it; a password stays empty. */
  private fieldAttributes(element: Element): string {
    if (isTag(element, 'input')) {
      if (element.type === 'checkbox' || element.type === 'radio') {
        return element.checked ? ' checked' : ''
      }
      if (element.type === 'password' || element.type === 'file') return ''
      return element.value ? attribute('value', element.value) : ''
    }
    if (isTag(element, 'option')) return element.selected ? ' selected' : ''
    return ''
  }

  /** The SVG attributes kept, every one but event handlers, styles and script addresses. */
  private svgAttributes(element: Element): string {
    const base = this.document.baseURI
    let attributes = ''
    for (const { name, value } of Array.from(element.attributes)) {
      const lower = name.toLowerCase()
      if (lower.startsWith('on') || lower === 'style') continue
      if (lower === 'href' || lower === 'xlink:href') {
        // A reference into the same picture stays as it is; a file comes from its full address.
        const target = value.startsWith('#') ? value : absolute(value, base)
        if (target) attributes += attribute(name, target)
        continue
      }
      attributes += attribute(name, value)
    }
    return attributes
  }

  /** Walks one node of the shown tree; `parent` is its parent's computed style. */
  walk(node: Node, parent: StyleValues | null): void {
    if (node.nodeType === TEXT_NODE) {
      this.output.push(escapeText(node.textContent ?? ''))
      return
    }
    if (!isElement(node)) return
    if (node.localName === UI_TAG) return
    if (node.namespaceURI === SVG_NAMESPACE) {
      this.svg(node, parent)
      return
    }
    this.html(node, parent)
  }

  /** The nodes an element shows: an open shadow root's, its slots filled, or its own. */
  private shownChildren(element: Element): Node[] {
    const root = element.shadowRoot
    const nodes = Array.from(root ? root.childNodes : element.childNodes)
    return nodes.flatMap((child) => {
      if (!isElement(child) || !isTag(child, 'slot')) return [child]
      const assigned = child.assignedNodes({ flatten: true })
      return assigned.length > 0 ? assigned : Array.from(child.childNodes)
    })
  }

  private html(element: Element, parent: StyleValues | null, rootDeclarations?: string[]): void {
    const tag = element.localName
    if (SKIPPED.has(tag)) return
    if (isTag(element, 'input') && element.type === 'hidden') return
    const values = this.computed(element)
    if (values.get('display') === 'none') return
    const declarations = [
      ...this.declarations(element, values, parent),
      ...(rootDeclarations ?? [])
    ]

    if (PLACEHOLDERS.has(tag)) {
      // A frame's page is another page; its place stays, as a plain box.
      this.output.push(`<div${styleAttribute([...declarations, 'background: #f2f2f2'])}></div>`)
      return
    }
    if (isTag(element, 'canvas') || isTag(element, 'video')) {
      const source = isTag(element, 'canvas')
        ? this.canvasImage(element)
        : absolute(element.getAttribute('poster') ?? '', this.document.baseURI)
      this.output.push(
        source
          ? `<img${attribute('src', source)}${styleAttribute(declarations)}>`
          : `<div${styleAttribute([...declarations, 'background: #f2f2f2'])}></div>`
      )
      return
    }

    let attributes = this.htmlAttributes(element) + this.fieldAttributes(element)
    if (isTag(element, 'img')) {
      const source =
        this.inlinedImage(element) ??
        absolute(element.currentSrc || element.getAttribute('src') || '', this.document.baseURI)
      if (source) attributes += attribute('src', source)
    }
    this.output.push(`<${tag}${attributes}${styleAttribute(declarations)}>`)
    if (VOID.has(tag)) return

    if (isTag(element, 'textarea')) {
      this.output.push(`${escapeText(element.value)}</${tag}>`)
      return
    }
    this.pseudo(element, '::before', values)
    for (const child of this.shownChildren(element)) this.walk(child, values)
    this.pseudo(element, '::after', values)
    this.output.push(`</${tag}>`)
  }

  /** A `::before` or `::after` with content, as a span, or a picture for `url()` content. */
  private pseudo(element: Element, which: '::before' | '::after', parent: StyleValues): void {
    const values = this.computed(element, which)
    const content = values.get('content') ?? 'none'
    if (content === 'none' || content === 'normal' || values.get('display') === 'none') return
    const parsed = pseudoContent(content, element, this.document.baseURI)
    const declarations = styleDeclarations(
      new Map([...values].filter(([name]) => name !== 'content')),
      this.defaults.forTag('span', null),
      parent
    )
    const marker = attribute('data-tomadora-pseudo', which.slice(2))
    if (parsed.image) {
      this.output.push(
        `<img${marker}${attribute('src', parsed.image)}${styleAttribute(declarations)}>`
      )
      return
    }
    this.output.push(
      `<span${marker}${styleAttribute(declarations)}>${escapeText(parsed.text)}</span>`
    )
  }

  /** An SVG element: its attributes as written, and the properties CSS gave it. */
  private svg(element: Element, parent: StyleValues | null): void {
    const tag = element.localName
    if (tag === 'script' || tag === 'foreignObject') return
    const style = this.view.getComputedStyle(element)
    const parentNode = element.parentNode
    const isRoot =
      tag === 'svg' &&
      !(parentNode && isElement(parentNode) && parentNode.namespaceURI === SVG_NAMESPACE)
    let values: StyleValues
    let declarations: string[]
    if (isRoot) {
      // The outermost `<svg>` sits in the page like any box.
      values = this.computed(element)
      if (values.get('display') === 'none') return
      declarations = this.declarations(element, values, parent)
    } else {
      values = readStyle(style, SVG_PROPERTIES)
      declarations = SVG_PROPERTIES.flatMap((name) => {
        const value = values.get(name)
        if (!value || value === parent?.get(name)) return []
        if (name === 'transform' && value === 'none') return []
        return [`${name}: ${value}`]
      })
    }
    this.output.push(`<${tag}${this.svgAttributes(element)}${styleAttribute(declarations)}>`)
    for (const child of Array.from(element.childNodes)) {
      if (child.nodeType === TEXT_NODE) this.output.push(escapeText(child.textContent ?? ''))
      else if (isElement(child)) this.svg(child, values)
    }
    this.output.push(`</${tag}>`)
  }

  /**
   * The capture's root. A page's body becomes one box named after the page, so it pastes as one
   * frame rather than as its sections loose; a picked element is set loose in an empty body.
   */
  root(element: Element, meta: CaptureMeta): void {
    if (meta.scope === 'page') {
      const html = this.computed(this.document.documentElement)
      const values = this.computed(element)
      // Compared with a box's defaults, since it is written as one: a body's margin is its own.
      const declarations = this.declarations(element, values, null, 'div')
      // A page whose body draws no background shows its root's, as browsers do.
      const background = values.get('background-color')
      const rootBackground = html.get('background-color')
      if (
        (!background || background === 'rgba(0, 0, 0, 0)') &&
        rootBackground &&
        rootBackground !== 'rgba(0, 0, 0, 0)'
      ) {
        declarations.push(`background-color: ${rootBackground}`)
      }
      const name = meta.title ?? (new URL(meta.url).hostname || 'Page')
      this.output.push(
        `<body style="margin: 0px"><div${attribute('id', name)}${styleAttribute(declarations)}>`
      )
      this.pseudo(element, '::before', values)
      for (const child of this.shownChildren(element)) this.walk(child, values)
      this.pseudo(element, '::after', values)
      this.output.push('</div></body>')
      return
    }
    // Where it sat in the page no longer applies: it starts at the top left of its own page.
    const loose = [
      'margin: 0px',
      'position: relative',
      'inset: auto',
      'top: auto',
      'left: auto',
      'right: auto',
      'bottom: auto'
    ]
    this.output.push('<body style="margin: 0px">')
    if (element.namespaceURI === SVG_NAMESPACE) this.svg(element, null)
    else this.html(element, null, loose)
    this.output.push('</body>')
  }
}

/** The page's `@font-face` rules it may read, their files at full addresses, for its text. */
function fontFaces(document: Document, limit: number): string {
  const rules: string[] = []
  let size = 0
  const sheets = [...Array.from(document.styleSheets), ...document.adoptedStyleSheets]
  for (const sheet of sheets) {
    let list: CSSRuleList
    try {
      list = sheet.cssRules
    } catch {
      // Another site's sheet keeps its rules to itself.
      continue
    }
    const base = sheet.href ?? document.baseURI
    for (const rule of Array.from(list)) {
      if (!rule.cssText.startsWith('@font-face')) continue
      const text = rule.cssText.replace(
        /url\((['"]?)([^'")]+)\1\)/g,
        (whole, _quote: string, address: string) => {
          if (address.startsWith('data:')) return whole
          const full = absolute(address, base)
          return full ? `url("${full}")` : whole
        }
      )
      if (size + text.length > limit) return rules.join('\n')
      size += text.length
      rules.push(text)
    }
  }
  return rules.join('\n')
}

function capture(
  document: Document,
  element: Element,
  scope: CaptureMeta['scope'],
  { maxBytes = MAX_CAPTURE_BYTES }: CaptureOptions
): Capture {
  const view = document.defaultView
  if (!view) throw new Error('The page has no window')
  const box = element.getBoundingClientRect()
  const root = document.documentElement
  const meta: CaptureMeta = {
    v: CAPTURE_FORMAT_VERSION,
    url: view.location.href,
    title: document.title || undefined,
    scope,
    width: Math.max(1, Math.round(scope === 'page' ? root.clientWidth : box.width)),
    height: Math.max(1, Math.round(scope === 'page' ? root.scrollHeight : box.height))
  }
  const defaults = createStyleDefaults(document)
  try {
    const output = new Output(maxBytes)
    new Walker(document, defaults, output).root(element, meta)
    const faces = fontFaces(document, 256 * 1024)
    const head = faces ? `<style>${faces.replace(/<\/style/gi, '<\\/style')}</style>` : ''
    const markup = captureDocument({ meta, head, body: output.text() })
    if (markup.length > maxBytes) throw new CaptureTooLargeError()
    return { markup, meta }
  } finally {
    defaults.dispose()
  }
}

/** The whole page as a capture. Throws `CaptureTooLargeError` past the limit. */
export function capturePage(document: Document, options: CaptureOptions = {}): Capture {
  return capture(document, document.body, 'page', options)
}

/** One element and what it holds as a capture. Throws `CaptureTooLargeError` past the limit. */
export function captureElement(element: Element, options: CaptureOptions = {}): Capture {
  return capture(element.ownerDocument, element, 'element', options)
}
