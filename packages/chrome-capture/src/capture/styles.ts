/**
 * Computed styles as a capture writes them: only what differs from what the element would have
 * anyway. A property that inherits is left out when it equals the parent's, since the capture
 * keeps the tree; any other property when it equals the browser's own default for that tag, read
 * once per tag from a blank frame that no page style reaches.
 */

/** A computed style, read once into plain values. */
export type StyleValues = ReadonlyMap<string, string>

/** Properties that inherit: a child equal to its parent needs no copy of its own. */
const INHERITED = new Set([
  'border-collapse',
  'border-spacing',
  'caption-side',
  'color',
  'direction',
  'empty-cells',
  'font-family',
  'font-feature-settings',
  'font-kerning',
  'font-optical-sizing',
  'font-size',
  'font-size-adjust',
  'font-stretch',
  'font-style',
  'font-synthesis-small-caps',
  'font-synthesis-style',
  'font-synthesis-weight',
  'font-variant',
  'font-variant-alternates',
  'font-variant-caps',
  'font-variant-east-asian',
  'font-variant-ligatures',
  'font-variant-numeric',
  'font-variant-position',
  'font-variation-settings',
  'font-weight',
  'hyphens',
  'letter-spacing',
  'line-break',
  'line-height',
  'list-style-image',
  'list-style-position',
  'list-style-type',
  'orphans',
  'overflow-wrap',
  'paint-order',
  'quotes',
  'tab-size',
  'text-align',
  'text-align-last',
  'text-anchor',
  'text-decoration-skip-ink',
  'text-indent',
  'text-orientation',
  'text-rendering',
  'text-shadow',
  'text-size-adjust',
  'text-transform',
  'text-underline-offset',
  'text-underline-position',
  'text-wrap',
  'text-wrap-mode',
  'text-wrap-style',
  'visibility',
  'white-space',
  'white-space-collapse',
  'widows',
  'word-break',
  'word-spacing',
  'writing-mode',
  '-webkit-text-fill-color',
  '-webkit-text-stroke-color',
  '-webkit-text-stroke-width',
  'fill',
  'fill-opacity',
  'fill-rule',
  'stroke',
  'stroke-dasharray',
  'stroke-dashoffset',
  'stroke-linecap',
  'stroke-linejoin',
  'stroke-miterlimit',
  'stroke-opacity',
  'stroke-width'
])

/**
 * Properties a design never shows: motion, interaction, scrolling, and the browser's bookkeeping,
 * plus logical properties, which repeat the physical ones a capture already writes.
 */
const NEVER =
  /^(transition|animation|cursor|pointer-events|user-select|will-change|scroll-|overscroll|touch-action|caret|view-transition|anchor|position-anchor|position-try|position-visibility|interpolate-size|resize|speak|content-visibility|contain|container|counter-|page|break-|orphans|widows|timeline|scroll-timeline|view-timeline|field-sizing|math-|ruby-|app-region|interactivity|reading-flow|reading-order|dynamic-range-limit|hyphenate-|inline-size|block-size|min-inline-size|min-block-size|max-inline-size|max-block-size|margin-inline|margin-block|padding-inline|padding-block|inset-inline|inset-block|border-inline|border-block|border-start|border-end|overflow-inline|overflow-block|contain-intrinsic|scrollbar-|forced-color|print-color|color-scheme|accent-color|buffered-rendering|shape-rendering|color-interpolation|color-rendering|image-rendering|text-emphasis|object-view-box|offset-|perspective-origin|transform-origin|transform-box|transform-style|backface-visibility|outline-offset)/

/** The few prefixed properties that still draw something. */
const KEPT_PREFIXED =
  /^-webkit-(text-fill-color|text-stroke|line-clamp|box-orient|box-align|box-pack|box-direction|box-flex|background-clip|mask)/

/** Whether a property is worth writing at all. */
export function isCapturedProperty(name: string): boolean {
  if (name.startsWith('-webkit-')) return KEPT_PREFIXED.test(name)
  return !name.startsWith('--') && !NEVER.test(name)
}

/** Reads `style`'s values for `names`. */
export function readStyle(style: CSSStyleDeclaration, names: readonly string[]): StyleValues {
  const values = new Map<string, string>()
  for (const name of names) values.set(name, style.getPropertyValue(name))
  return values
}

/** The properties a transform's origin matters to, written only when there is a transform. */
const TRANSFORMS = ['transform', 'rotate', 'scale', 'translate'] as const

/**
 * Whether the element is transformed, so its `transform-origin` matters. `NEVER` leaves the origin
 * out otherwise, as the browser writes it in pixels for every element.
 */
export function hasTransform(values: StyleValues): boolean {
  return TRANSFORMS.some((name) => {
    const value = values.get(name)
    return value !== undefined && value !== 'none' && value !== ''
  })
}

/** Properties whose default is the element's own `color`, as `currentcolor`. */
const CURRENT_COLOR = new Set([
  'border-top-color',
  'border-right-color',
  'border-bottom-color',
  'border-left-color',
  'outline-color',
  'column-rule-color',
  'row-rule-color',
  'text-decoration-color',
  'text-emphasis-color',
  'caret-color',
  '-webkit-text-fill-color',
  '-webkit-text-stroke-color'
])

/** Properties whose initial value is `auto`, which a browser may report as `0px` instead. */
const AUTO_INITIAL = new Set(['min-width', 'min-height'])

/** The browser's defaults a capture's styles are compared with. */
export interface Baseline {
  /** The element's tag's own defaults. */
  tag: StyleValues
  /**
   * What an element inherits in the blank frame: a tag whose default differs from it sets that
   * property itself, as `<cite>` sets italics, so its value is always written.
   */
  inherited: StyleValues
}

/**
 * The declarations `values` needs beyond the browser's defaults and `parent` (its parent's
 * computed style, or null for the capture's root, whose inherited properties come from no parent
 * and are compared with the defaults instead). An inherited property is left out when it equals
 * the parent's, unless the browser sets it for this tag; any other when it equals the tag's
 * default, or follows the element's color as its default does.
 */
export function styleDeclarations(
  values: StyleValues,
  { tag, inherited }: Baseline,
  parent: StyleValues | null
): string[] {
  const declarations: string[] = []
  const color = values.get('color')
  for (const [name, value] of values) {
    if (value === '') continue
    if (AUTO_INITIAL.has(name) && value === 'auto') continue
    const fallback = tag.get(name)
    if (CURRENT_COLOR.has(name) && value === color && fallback === tag.get('color')) continue
    if (INHERITED.has(name)) {
      const setByTag = fallback !== inherited.get(name)
      if (!setByTag && value === (parent ? parent.get(name) : fallback)) continue
      if (setByTag && parent === null && value === fallback) continue
    } else {
      if (value === fallback) continue
    }
    declarations.push(`${name}: ${value}`)
  }
  return declarations
}

/** The browser's own computed style for each tag, with no page style applied. */
export interface StyleDefaults {
  /** The names of every property worth writing, in the browser's order. */
  readonly names: readonly string[]
  /** The defaults for an element `tag` in `namespace`, and what it inherits there. */
  forTag(tag: string, namespace: string | null): Baseline
  /** Removes what the defaults were read from. */
  dispose(): void
}

const HTML_NAMESPACE = 'http://www.w3.org/1999/xhtml'

/** The properties most layouts are drawn with, for an engine that does not list its own. */
const COMMON_PROPERTIES = [
  'display',
  'position',
  'top',
  'right',
  'bottom',
  'left',
  'z-index',
  'float',
  'clear',
  'box-sizing',
  'width',
  'height',
  'min-width',
  'min-height',
  'max-width',
  'max-height',
  'margin-top',
  'margin-right',
  'margin-bottom',
  'margin-left',
  'padding-top',
  'padding-right',
  'padding-bottom',
  'padding-left',
  'border-top-width',
  'border-right-width',
  'border-bottom-width',
  'border-left-width',
  'border-top-style',
  'border-right-style',
  'border-bottom-style',
  'border-left-style',
  'border-top-color',
  'border-right-color',
  'border-bottom-color',
  'border-left-color',
  'border-top-left-radius',
  'border-top-right-radius',
  'border-bottom-right-radius',
  'border-bottom-left-radius',
  'overflow-x',
  'overflow-y',
  'flex-direction',
  'flex-wrap',
  'flex-grow',
  'flex-shrink',
  'flex-basis',
  'justify-content',
  'align-items',
  'align-self',
  'align-content',
  'order',
  'row-gap',
  'column-gap',
  'grid-template-columns',
  'grid-template-rows',
  'grid-column-start',
  'grid-column-end',
  'grid-row-start',
  'grid-row-end',
  'background-color',
  'background-image',
  'background-size',
  'background-position',
  'background-repeat',
  'opacity',
  'box-shadow',
  'filter',
  'transform',
  'visibility',
  'color',
  'font-family',
  'font-size',
  'font-style',
  'font-weight',
  'line-height',
  'letter-spacing',
  'text-align',
  'text-decoration-line',
  'text-decoration-color',
  'text-transform',
  'white-space',
  'object-fit',
  'vertical-align',
  'list-style-type'
]

/**
 * Reads defaults in a blank frame added to `document` out of sight, or, when the page refuses
 * frames, in a shadow root whose host resets every property, which inherits from nothing of the
 * page.
 */
export function createStyleDefaults(document: Document): StyleDefaults {
  const view = document.defaultView
  if (!view) throw new Error('The page has no window')
  const frame = document.createElement('iframe')
  frame.setAttribute('aria-hidden', 'true')
  frame.style.cssText =
    'position:fixed!important;left:-10000px!important;top:0!important;width:0!important;height:0!important;border:0!important;visibility:hidden!important'
  document.documentElement.append(frame)
  let host: HTMLElement | null = null
  let container: Element
  let blankView: Window
  if (frame.contentDocument?.body && frame.contentWindow) {
    container = frame.contentDocument.body
    blankView = frame.contentWindow
  } else {
    frame.remove()
    host = document.createElement('div')
    host.style.cssText = 'all:initial!important;position:fixed!important;left:-10000px!important'
    container = host.attachShadow({ mode: 'open' }).appendChild(document.createElement('div'))
    document.documentElement.append(host)
    blankView = view
  }
  const owner = container.ownerDocument
  const listed = Array.from(blankView.getComputedStyle(container)).filter(isCapturedProperty)
  // A browser lists every property it computes; an engine that lists few gets the common ones.
  const names = listed.length >= COMMON_PROPERTIES.length ? listed : COMMON_PROPERTIES
  const cache = new Map<string, Baseline>()
  const inherited = readStyle(blankView.getComputedStyle(container), names)
  return {
    names,
    forTag(tag, namespace) {
      const key = `${namespace ?? ''} ${tag}`
      const cached = cache.get(key)
      if (cached) return cached
      const element = owner.createElementNS(namespace ?? HTML_NAMESPACE, tag)
      // A link's defaults are a link's: an `<a>` without an address is plain text.
      if (tag === 'a' || tag === 'area') element.setAttribute('href', '#')
      container.append(element)
      const values = readStyle(blankView.getComputedStyle(element), names)
      element.remove()
      const baseline = { tag: values, inherited }
      cache.set(key, baseline)
      return baseline
    },
    dispose() {
      frame.remove()
      host?.remove()
    }
  }
}
