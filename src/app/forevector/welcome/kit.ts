import {
  Ellipse,
  Frame,
  Text,
  Vector,
  type BaseProps,
  type TreeNode
} from '@open-pencil/design-jsx'

/**
 * Forevector: the welcome file's look and the pieces every column is made of. One calm type
 * scale in Inter, which every build bundles, and glyphs drawn as paths, so the file needs nothing
 * from the network. Colours are the file's own: it is a design, not the app's interface.
 */

export const FONT = 'Inter'

export const LOOK = {
  page: '#EFECE7',
  column: '#FFFFFF',
  ink: '#1E1D1B',
  muted: '#77736C',
  faint: '#A9A49C',
  line: '#E6E2DC',
  soft: '#F6F4F0',
  accent: '#F15A3B',
  accentHover: '#D9482C',
  onAccent: '#FFFFFF',
  agent: '#6D5BD0',
  agentTint: '#E9E5FA',
  warmTint: '#F3D9C6',
  doneTint: '#E3F2E9',
  teammate: '#1F8A70',
  teammateTwo: '#C2410C',
  done: '#1F8A50',
  dark: '#1E1D1B',
  onDark: '#F6F4F0'
} as const

export const COLUMN = { width: 400, padX: 36, padTop: 36, padBottom: 44, gap: 40 } as const
/** The width inside a column's padding, which every example fills. */
export const INNER = COLUMN.width - 2 * COLUMN.padX

/** Glyphs on a 24 unit grid, drawn as strokes unless noted. */
export const GLYPH = {
  check: 'M5 12.5L9.5 17L19 7.5',
  terminal: 'M5 8L9 12L5 16M12 16H19',
  link: 'M10 14a4 4 0 0 0 5.66 0l3-3a4 4 0 0 0-5.66-5.66l-1 1M14 10a4 4 0 0 0-5.66 0l-3 3a4 4 0 0 0 5.66 5.66l1-1',
  branch:
    'M6 3V15M18 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM6 21a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM18 9a9 9 0 0 1-9 9',
  arrow: 'M4 12H20M14 6L20 12L14 18',
  /** Filled: a pointer, on a 16 by 20 grid. */
  pointer: 'M1.5 1.5V16.5L5.6 12.8L8.4 18.9L11.1 17.7L8.4 11.7H13.9Z',
  /** Filled: a comment pin. */
  comment: 'M3 4.5A1.5 1.5 0 0 1 4.5 3H19.5A1.5 1.5 0 0 1 21 4.5V15.5A1.5 1.5 0 0 1 19.5 17H8L3 21Z'
} as const

export function words(text: string, props: BaseProps = {}): TreeNode {
  return Text({ text, font: FONT, size: 14, lineHeight: 21, color: LOOK.ink, ...props })
}

/** A paragraph that wraps to its frame. */
export function paragraph(text: string, props: BaseProps = {}): TreeNode {
  return words(text, { w: 'fill', ...props })
}

export function caption(text: string, props: BaseProps = {}): TreeNode {
  return words(text, { size: 12, lineHeight: 16, color: LOOK.muted, ...props })
}

/** How many numbers each path command takes; an arc's rotation and flags are not lengths. */
const PATH_ARGUMENTS: Record<string, number> = {
  A: 7,
  C: 6,
  H: 1,
  L: 2,
  M: 2,
  Q: 4,
  S: 4,
  T: 2,
  V: 1
}
const ARC_FIXED = new Set([2, 3, 4])

/**
 * A glyph's path from its 24 unit grid at `size`, since a vector draws its path as written rather
 * than fitting it to its box.
 */
export function glyphPath(d: string, size: number): string {
  const factor = size / 24
  const out: string[] = []
  let command = ''
  let index = 0
  for (const token of d.match(/[a-z]|-?(?:\d+\.?\d*|\.\d+)/giu) ?? []) {
    if (/[a-z]/iu.test(token)) {
      command = token.toUpperCase()
      index = 0
      out.push(token)
      continue
    }
    const count = PATH_ARGUMENTS[command] ?? 2
    const fixed = command === 'A' && ARC_FIXED.has(index % count)
    out.push(fixed ? token : String(Math.round(Number(token) * factor * 100) / 100))
    index++
  }
  return out.join(' ')
}

export function strokeGlyph(d: string, color: string, size = 16, props: BaseProps = {}): TreeNode {
  return Vector({
    d: glyphPath(d, size),
    w: size,
    h: size,
    fills: [],
    stroke: color,
    strokeWidth: 1.75,
    ...props
  })
}

export function ring(color: string, size = 14, props: BaseProps = {}): TreeNode {
  return Ellipse({ w: size, h: size, fills: [], stroke: color, strokeWidth: 1.5, ...props })
}

/** A row that centres its children, as list rows do. */
export function row(props: BaseProps, ...children: TreeNode[]): TreeNode {
  return Frame({ flex: 'row', items: 'center', gap: 10, ...props }, ...children)
}

/** A quiet card that holds an example. */
export function card(props: BaseProps, ...children: TreeNode[]): TreeNode {
  return Frame(
    { flex: 'col', gap: 12, w: 'fill', p: 16, bg: LOOK.soft, rounded: 12, ...props },
    ...children
  )
}

/** A filled button as drawn in the examples, not a component. */
export function pill(text: string, props: BaseProps = {}, textProps: BaseProps = {}): TreeNode {
  return Frame(
    {
      name: text,
      flex: 'row',
      items: 'center',
      justify: 'center',
      px: 12,
      py: 6,
      rounded: 8,
      bg: LOOK.accent,
      ...props
    },
    words(text, { size: 12, lineHeight: 16, weight: 600, color: LOOK.onAccent, ...textProps })
  )
}

/** A teammate or agent pointer with its name beside it, as the canvas shows other people. */
export function pointer(name: string, color: string, props: BaseProps = {}): TreeNode {
  return Frame(
    { name, flex: 'row', items: 'start', ...props },
    Vector({ d: GLYPH.pointer, w: 16, h: 20, bg: color, stroke: LOOK.column, strokeWidth: 1 }),
    Frame(
      { flex: 'row', pt: 16 },
      Frame(
        { flex: 'row', px: 8, py: 3, rounded: 6, bg: color },
        words(name, { size: 12, lineHeight: 16, weight: 500, color: LOOK.onAccent })
      )
    )
  )
}

export interface Step {
  text: string
  examples?: TreeNode[]
}

/** A numbered step and the examples under it, to select and look at. */
export function step(label: string, index: number, { text, examples = [] }: Step): TreeNode {
  return Frame(
    { name: `${label}${index}`, flex: 'col', gap: 16, w: 'fill' },
    Frame(
      { flex: 'row', gap: 12, w: 'fill' },
      words(String(index), { w: 14, size: 13, weight: 500, color: LOOK.faint }),
      paragraph(text)
    ),
    ...examples
  )
}

export interface ColumnSpec {
  letter: string
  /** One word the column's frame is named by on the canvas after its letter, as `A · agent`. */
  short: string
  /** Two lines, broken with `\n`. */
  heading: string
  intro: string
  steps: Step[]
  /** Anything after the steps, such as a list of what comes next. */
  after?: TreeNode[]
}

/** One tall white column: its letter, heading and intro, then its numbered steps. */
export function column(spec: ColumnSpec, x: number, y: number): TreeNode {
  const title = spec.heading.replaceAll('\n', ' ')
  return Frame(
    {
      name: `${spec.letter} · ${spec.short}`,
      x,
      y,
      w: COLUMN.width,
      h: 'hug',
      flex: 'col',
      gap: 40,
      px: COLUMN.padX,
      pt: COLUMN.padTop,
      pb: COLUMN.padBottom,
      bg: LOOK.column,
      rounded: 16
    },
    Frame(
      { name: title, flex: 'col', gap: 16, w: 'fill' },
      words(spec.letter, { size: 13, lineHeight: 16, weight: 600, color: LOOK.muted }),
      paragraph(spec.heading, {
        size: 28,
        lineHeight: 32,
        weight: 600,
        letterSpacing: -0.4
      }),
      paragraph(spec.intro, { size: 15, lineHeight: 22, color: LOOK.muted })
    ),
    ...spec.steps.map((entry, index) => step(spec.letter, index + 1, entry)),
    ...(spec.after ?? [])
  )
}
