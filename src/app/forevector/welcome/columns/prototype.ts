import { Frame, Rectangle, Section, type TreeNode } from '@open-pencil/design-jsx'

import type { WelcomeCopy } from '../copy'
import {
  caption,
  GLYPH,
  LOOK,
  paragraph,
  pill,
  row,
  strokeGlyph,
  words,
  type ColumnSpec
} from '../kit'

/** The two screens' size, side by side in a section of their own beside the last column. */
const SCREEN = { width: 240, height: 420, gap: 96 } as const
/**
 * The section's padding. The canvas writes each screen's name 20 screen pixels above it, so the
 * room above keeps the names inside the section down to about a fifth of full size.
 */
const AREA = { side: 56, top: 96, bottom: 56 } as const
/** The letter of the column the screens sit beside, which column D points to. */
export const SCREENS_BESIDE = 'F'

/**
 * Forevector: the welcome file's column D, a prototype and its hand off. A prototype plays the
 * frames at the top of a page or section, so the two screens it wires sit in a titled section of
 * their own beside the last column, and the column shows the flow they make.
 */
export interface PrototypeParts {
  screens: TreeNode
  signIn: TreeNode
  signedIn: TreeNode
  signInButton: TreeNode
  back: TreeNode
}

export function prototypeParts({ t }: WelcomeCopy, x: number, y: number): PrototypeParts {
  const screen = (name: string, left: number, ...children: TreeNode[]) =>
    Frame(
      {
        name,
        x: left,
        y: AREA.top,
        w: SCREEN.width,
        h: SCREEN.height,
        flex: 'col',
        gap: 12,
        p: 20,
        pt: 32,
        rounded: 20,
        bg: LOOK.column,
        stroke: LOOK.line
      },
      ...children
    )
  const signInButton = pill(t.prototypeSignIn, { w: 'fill', py: 12, rounded: 10 }, { size: 14 })
  const back = row(
    { name: t.prototypeBack, gap: 4 },
    words(t.prototypeBack, { size: 14, lineHeight: 20, weight: 500 })
  )
  const signIn = screen(
    t.prototypeSignIn,
    AREA.side,
    words(t.prototypeSignIn, { size: 22, lineHeight: 28, weight: 600 }),
    Frame({ w: 'fill', h: 8 }),
    caption(t.prototypeEmail, { size: 13, lineHeight: 18 }),
    Rectangle({ w: 'fill', h: 40, rounded: 10, bg: LOOK.column, stroke: LOOK.line }),
    Frame({ w: 'fill', h: 'fill' }),
    signInButton
  )
  const signedIn = screen(
    t.prototypeSignedIn,
    AREA.side + SCREEN.width + SCREEN.gap,
    Frame(
      {
        w: 44,
        h: 44,
        rounded: 22,
        bg: LOOK.doneTint,
        flex: 'row',
        items: 'center',
        justify: 'center'
      },
      strokeGlyph(GLYPH.check, LOOK.done, 24)
    ),
    words(t.prototypeSignedIn, { size: 22, lineHeight: 28, weight: 600 }),
    paragraph(t.prototypeSignedInBody, { size: 14, lineHeight: 20, color: LOOK.muted }),
    Frame({ w: 'fill', h: 'fill' }),
    back
  )
  const screens = Section(
    {
      name: `D · ${t.prototypeScreens}`,
      x,
      y,
      w: AREA.side * 2 + SCREEN.width * 2 + SCREEN.gap,
      h: AREA.top + SCREEN.height + AREA.bottom,
      bg: LOOK.soft
    },
    signIn,
    signedIn
  )
  return { screens, signIn, signedIn, signInButton, back }
}

export function prototypeColumn(copy: WelcomeCopy): ColumnSpec {
  const { t } = copy
  return {
    letter: 'D',
    short: t.prototypeShort,
    heading: t.prototypeHeading,
    intro: t.prototypeIntro,
    steps: [
      { text: t.prototypeFlow({ column: SCREENS_BESIDE }), examples: [flow(copy)] },
      { text: t.prototypeShare({ share: copy.share }), examples: [link(copy)] },
      { text: t.prototypeReady({ status: copy.readyForDev }), examples: [ready(copy)] },
      { text: t.prototypeCopy({ png: 'PNG', svg: 'SVG' }), examples: [copyMenu(copy)] }
    ]
  }
}

/** The flow the two screens make, drawn small: Sign in, a click, You are in. */
function flow({ t }: WelcomeCopy): TreeNode {
  const thumbnail = (name: string, mark: TreeNode) =>
    Frame(
      {
        name,
        flex: 'col',
        gap: 6,
        w: 96,
        h: 128,
        p: 10,
        rounded: 10,
        bg: LOOK.column,
        stroke: LOOK.line
      },
      paragraph(name, { size: 12, lineHeight: 16, weight: 600 }),
      Frame({ w: 'fill', h: 'fill' }),
      mark
    )
  return row(
    {
      name: t.prototypeFlowName,
      w: 'fill',
      justify: 'center',
      gap: 20,
      p: 20,
      rounded: 12,
      bg: LOOK.soft
    },
    thumbnail(t.prototypeSignIn, Rectangle({ w: 'fill', h: 16, rounded: 5, bg: LOOK.accent })),
    strokeGlyph(GLYPH.arrow, LOOK.muted, 24),
    thumbnail(t.prototypeSignedIn, Rectangle({ w: 44, h: 6, rounded: 3, bg: LOOK.line }))
  )
}

function link({ t }: WelcomeCopy): TreeNode {
  return row(
    {
      name: t.prototypeCopyLink,
      w: 'fill',
      gap: 10,
      px: 14,
      py: 12,
      rounded: 10,
      stroke: LOOK.line
    },
    strokeGlyph(GLYPH.link, LOOK.muted, 16),
    words(t.prototypeFlowName, { w: 'fill', size: 13, lineHeight: 18 }),
    caption(t.prototypeCopyLink, { color: LOOK.ink, weight: 500 })
  )
}

/** A frame marked ready, as its title on the canvas shows it. */
function ready({ t, readyForDev }: WelcomeCopy): TreeNode {
  return row(
    { name: readyForDev, gap: 10 },
    words(t.prototypeSignIn, { size: 13, lineHeight: 18, weight: 500 }),
    row(
      { gap: 4, px: 8, py: 3, rounded: 6, bg: LOOK.doneTint },
      strokeGlyph(GLYPH.check, LOOK.done, 12),
      caption(readyForDev, { color: LOOK.done, weight: 500 })
    )
  )
}

function copyMenu({ copyAsPNG, copyAsSVG, copyAsCode }: WelcomeCopy): TreeNode {
  const item = (text: string, hovered = false) =>
    Frame(
      {
        name: text,
        flex: 'row',
        w: 'fill',
        px: 10,
        py: 6,
        rounded: 6,
        ...(hovered ? { bg: LOOK.soft } : {})
      },
      words(text, { size: 13, lineHeight: 18 })
    )
  return Frame(
    {
      flex: 'col',
      w: 208,
      p: 6,
      rounded: 10,
      bg: LOOK.column,
      stroke: LOOK.line,
      shadow: '0 8 24 #1E1D1B1A'
    },
    item(copyAsPNG, true),
    item(copyAsSVG),
    item(copyAsCode)
  )
}
