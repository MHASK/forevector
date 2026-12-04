/** The fonts, words, shapes, paints and effects the large benchmark document is built from. */
import type { Effect, Fill, SceneNode } from '@open-pencil/scene-graph'

/** The families the text is set in, and where a machine may find each. */
export const LARGE_DOCUMENT_FONTS = [
  { family: 'Inter', source: 'bundled' },
  { family: 'Roboto', source: 'web' },
  { family: 'Open Sans', source: 'web' },
  { family: 'Montserrat', source: 'web' },
  { family: 'Playfair Display', source: 'web' },
  { family: 'JetBrains Mono', source: 'web' },
  { family: 'SF Pro Display', source: 'installed on macOS' },
  { family: 'Circular Std', source: 'nowhere' },
  { family: 'Graphik', source: 'nowhere' }
] as const

export type Family = (typeof LARGE_DOCUMENT_FONTS)[number]['family']

export const WORDS =
  'design system layout motion canvas vector render frame paint stroke shadow blur grid flow token theme brand panel layer group shape path glyph pixel scale zoom pan board review ship build plan team sprint chart metric value ratio signal'.split(
    ' '
  )

export const ICON_PATHS = [
  'M2 12 L12 2 L22 12 L12 22 Z',
  'M4 4 H20 V20 H4 Z M8 8 V16 H16 V8 Z',
  'M12 2 C17.5 2 22 6.5 22 12 C22 17.5 17.5 22 12 22 C6.5 22 2 17.5 2 12 C2 6.5 6.5 2 12 2 Z',
  'M3 20 L9 10 L13 16 L16 12 L21 20 Z',
  'M5 3 H15 L19 7 V21 H5 Z',
  'M12 3 L14.6 9 L21 9.6 L16 13.8 L17.6 20 L12 16.6 L6.4 20 L8 13.8 L3 9.6 L9.4 9 Z'
]

/** A small deterministic generator, so every run builds the same document. */
export function createRandom(seed: number) {
  let state = seed >>> 0
  const next = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 2 ** 32
  }
  return {
    next,
    int: (min: number, max: number) => min + Math.floor(next() * (max - min + 1)),
    pick: <T>(items: readonly T[]): T => items[Math.floor(next() * items.length) % items.length]
  }
}

export type Random = ReturnType<typeof createRandom>

export function solid(r: number, g: number, b: number, a = 1): Fill {
  return { type: 'SOLID', color: { r, g, b, a }, opacity: 1, visible: true, blendMode: 'NORMAL' }
}

export function shadow(y: number, radius: number, alpha: number): Effect {
  return {
    type: 'DROP_SHADOW',
    color: { r: 0.05, g: 0.07, b: 0.12, a: alpha },
    offset: { x: 0, y },
    radius,
    spread: 0,
    visible: true,
    blendMode: 'NORMAL',
    showShadowBehindNode: false
  }
}

export function innerShadow(): Effect {
  return {
    type: 'INNER_SHADOW',
    color: { r: 1, g: 1, b: 1, a: 0.25 },
    offset: { x: 0, y: 1 },
    radius: 0,
    spread: 0,
    visible: true,
    blendMode: 'NORMAL'
  }
}

export function blur(type: 'LAYER_BLUR' | 'BACKGROUND_BLUR', radius: number): Effect {
  return {
    type,
    color: { r: 0, g: 0, b: 0, a: 0 },
    offset: { x: 0, y: 0 },
    radius,
    spread: 0,
    visible: true
  }
}

export function autoLayout(
  direction: 'HORIZONTAL' | 'VERTICAL',
  spacing: number,
  padding: number,
  extra: Partial<SceneNode> = {}
): Partial<SceneNode> {
  return {
    layoutMode: direction,
    itemSpacing: spacing,
    paddingTop: padding,
    paddingRight: padding,
    paddingBottom: padding,
    paddingLeft: padding,
    primaryAxisSizing: 'HUG',
    counterAxisSizing: 'HUG',
    fills: [],
    ...extra
  }
}
