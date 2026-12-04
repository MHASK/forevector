import { Frame, Rectangle, type TreeNode } from '@open-pencil/design-jsx'

import type { WelcomeCopy } from '../copy'
import {
  caption,
  GLYPH,
  LOOK,
  paragraph,
  pill,
  ring,
  row,
  strokeGlyph,
  words,
  type ColumnSpec
} from '../kit'

/** A branch name reads the same in every language, as branch names are written. */
const BRANCH_NAME = 'tighten-card-spacing'
const MAIN_BRANCH = 'main'

/** Forevector: the welcome file's column B, branching, review and merge. */
export function branchColumn(copy: WelcomeCopy): ColumnSpec {
  const { t } = copy
  return {
    short: t.branchShort,
    letter: 'B',
    heading: t.branchHeading,
    intro: t.branchIntro,
    steps: [
      { text: t.branchStart({ board: copy.boardPath }), examples: [task(copy)] },
      { text: t.branchReview, examples: [beforeAfter(copy)] },
      { text: t.branchMerge, examples: [history(copy)] }
    ]
  }
}

/** A task with the branch started from it. */
function task({ t }: WelcomeCopy): TreeNode {
  return row(
    {
      name: t.branchTask,
      w: 'fill',
      items: 'start',
      gap: 12,
      px: 16,
      py: 14,
      rounded: 10,
      stroke: LOOK.line
    },
    Frame({ flex: 'row', pt: 4 }, ring(LOOK.faint)),
    Frame(
      { flex: 'col', gap: 6, w: 'fill' },
      paragraph(t.branchTask, { weight: 500 }),
      row(
        { gap: 6 },
        strokeGlyph(GLYPH.branch, LOOK.muted, 12),
        caption(BRANCH_NAME, { color: LOOK.muted })
      )
    )
  )
}

/** The same card twice: cramped on main, given room on the branch. */
function productCard({ t }: WelcomeCopy, roomy: boolean): TreeNode {
  return Frame(
    {
      name: t.branchCardTitle,
      flex: 'col',
      w: 'fill',
      gap: roomy ? 12 : 4,
      p: roomy ? 14 : 7,
      rounded: 10,
      bg: LOOK.column,
      stroke: LOOK.line
    },
    Rectangle({ w: 'fill', h: 56, rounded: 6, bg: LOOK.warmTint }),
    Frame(
      { flex: 'col', gap: roomy ? 4 : 0, w: 'fill' },
      words(t.branchCardTitle, { size: 13, lineHeight: 18, weight: 600 }),
      caption(t.branchCardBody, { w: 'fill' })
    ),
    pill(t.branchCardAction, roomy ? {} : { px: 8, py: 3 })
  )
}

function beforeAfter(copy: WelcomeCopy): TreeNode {
  const { t } = copy
  const side = (label: string, roomy: boolean) =>
    Frame(
      { name: label, flex: 'col', gap: 8, w: 'fill' },
      caption(label, { color: LOOK.faint }),
      productCard(copy, roomy)
    )
  return Frame(
    { flex: 'row', items: 'start', gap: 12, w: 'fill' },
    side(t.branchBefore, false),
    side(t.branchAfter, true)
  )
}

function historyRow(glyph: TreeNode, text: string): TreeNode {
  return row(
    { name: text, gap: 12 },
    Frame({ w: 16, h: 16, flex: 'row', items: 'center', justify: 'center' }, glyph),
    words(text, { size: 13, lineHeight: 18 })
  )
}

/** The review as History keeps it, oldest first. */
function history({ t }: WelcomeCopy): TreeNode {
  return Frame(
    { flex: 'col', gap: 12, w: 'fill', px: 16, py: 14, rounded: 10, bg: LOOK.soft },
    historyRow(ring(LOOK.faint, 12), t.branchRequested),
    historyRow(strokeGlyph(GLYPH.check, LOOK.done, 16), t.branchApproved),
    historyRow(strokeGlyph(GLYPH.branch, LOOK.accent, 16), t.branchMerged({ main: MAIN_BRANCH }))
  )
}
