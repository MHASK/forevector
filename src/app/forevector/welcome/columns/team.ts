import { Frame, Rectangle, Vector, type TreeNode } from '@open-pencil/design-jsx'

import { TEAMMATES, type WelcomeCopy } from '../copy'
import { caption, GLYPH, glyphPath, LOOK, pointer, ring, row, words, type ColumnSpec } from '../kit'

const [MAYA, LEO, SAM] = TEAMMATES

/** Forevector: the welcome file's column F, working together on files that stay yours. */
export function teamColumn(copy: WelcomeCopy): ColumnSpec {
  const { t } = copy
  return {
    short: t.teamShort,
    letter: 'F',
    heading: t.teamHeading,
    intro: t.teamIntro,
    steps: [
      { text: t.teamLive, examples: [together(copy)] },
      { text: t.teamRoles, examples: [roles(copy)] },
      { text: t.teamOwn, examples: [devices()] }
    ],
    after: [Rectangle({ w: 'fill', h: 1, bg: LOOK.line }), comingNext(copy)]
  }
}

/** A teammate at work on a card, and another one leaving a comment on it. */
function together({ t }: WelcomeCopy): TreeNode {
  return Frame(
    { name: MAYA, w: 'fill', h: 176, rounded: 12, bg: LOOK.soft, overflow: 'hidden' },
    Frame(
      { x: 24, y: 32, w: 140, h: 112, flex: 'col', gap: 8, p: 14, rounded: 10, bg: LOOK.column },
      Rectangle({ w: 'fill', h: 40, rounded: 6, bg: LOOK.warmTint }),
      Rectangle({ w: 84, h: 8, rounded: 4, bg: LOOK.line }),
      Rectangle({ w: 56, h: 8, rounded: 4, bg: LOOK.line })
    ),
    pointer(MAYA, LOOK.teammate, { x: 120, y: 112 }),
    Frame(
      { name: t.teamComment, x: 178, y: 20, w: 136, flex: 'row', items: 'start', gap: 6 },
      Vector({ d: glyphPath(GLYPH.comment, 20), w: 20, h: 20, bg: LOOK.teammateTwo }),
      Frame(
        {
          flex: 'col',
          gap: 2,
          w: 'fill',
          p: 8,
          rounded: 8,
          bg: LOOK.column,
          stroke: LOOK.line
        },
        caption(LEO, { color: LOOK.ink, weight: 600 }),
        caption(t.teamComment, { w: 'fill', color: LOOK.ink })
      )
    )
  )
}

function person(name: string, color: string, role: string): TreeNode {
  return row(
    { name, w: 'fill', gap: 10 },
    Frame(
      { w: 24, h: 24, rounded: 12, bg: color, flex: 'row', items: 'center', justify: 'center' },
      words(name.slice(0, 1), { size: 11, lineHeight: 14, weight: 600, color: LOOK.onAccent })
    ),
    words(name, { w: 'fill', size: 13, lineHeight: 18 }),
    caption(role)
  )
}

function roles({ t }: WelcomeCopy): TreeNode {
  return Frame(
    { flex: 'col', gap: 12, w: 'fill', px: 16, py: 14, rounded: 10, stroke: LOOK.line },
    person(MAYA, LOOK.teammate, t.teamCanEdit),
    person(LEO, LOOK.teammateTwo, t.teamCanComment),
    person(SAM, LOOK.agent, t.teamCanView)
  )
}

/** Two devices with the file going straight between them. */
function devices(): TreeNode {
  const screen = (w: number, h: number) =>
    Frame(
      { w, h, flex: 'col', p: 5, rounded: 8, bg: LOOK.column, stroke: LOOK.line },
      Rectangle({ w: 'fill', h: 'fill', rounded: 4, bg: LOOK.warmTint })
    )
  return row(
    { w: 'fill', gap: 12, px: 20, py: 16, rounded: 12, bg: LOOK.soft },
    screen(84, 56),
    Rectangle({ w: 'fill', h: 2, rounded: 1, bg: LOOK.faint }),
    screen(34, 56)
  )
}

function comingNext({ t }: WelcomeCopy): TreeNode {
  const item = (text: string) =>
    row(
      { name: text, gap: 10, w: 'fill' },
      ring(LOOK.faint, 10),
      words(text, { w: 'fill', size: 13, lineHeight: 18, color: LOOK.muted })
    )
  return Frame(
    { name: t.teamNext, flex: 'col', gap: 10, w: 'fill' },
    words(t.teamNext, { size: 13, lineHeight: 18, weight: 600, color: LOOK.muted }),
    item(t.teamNextActivity),
    item(t.teamNextImport),
    item(t.teamNextSignIn)
  )
}
