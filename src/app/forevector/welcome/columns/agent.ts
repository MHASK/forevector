import { Frame, Rectangle, type TreeNode } from '@open-pencil/design-jsx'

import type { WelcomeCopy } from '../copy'
import {
  caption,
  card,
  GLYPH,
  LOOK,
  paragraph,
  pointer,
  row,
  strokeGlyph,
  words,
  type ColumnSpec
} from '../kit'

/** Forevector: the welcome file's column A, designing with a terminal agent. */
export function agentColumn(copy: WelcomeCopy): ColumnSpec {
  const { t } = copy
  return {
    short: t.agentShort,
    letter: 'A',
    heading: t.agentHeading,
    intro: t.agentIntro({ claude: copy.claude, codex: copy.codex }),
    steps: [
      { text: t.agentConnect({ path: copy.connectPath }), examples: [agents(copy)] },
      { text: t.agentPrompt, examples: [prompt(copy)] },
      { text: t.agentCursor, examples: [agentAtWork(copy)] }
    ]
  }
}

function agentRow(name: string, status: TreeNode): TreeNode {
  return row(
    { name, w: 'fill', gap: 12 },
    Frame(
      { w: 28, h: 28, rounded: 7, bg: LOOK.dark, flex: 'row', items: 'center', justify: 'center' },
      strokeGlyph(GLYPH.terminal, LOOK.onDark, 16)
    ),
    words(name, { w: 'fill', weight: 500 }),
    status
  )
}

/** The two agents as Settings lists them: one connected, one to connect. */
function agents({ t, claude, codex }: WelcomeCopy): TreeNode {
  return card(
    { name: t.agentConnectAction, gap: 14 },
    agentRow(
      claude,
      row(
        { gap: 6 },
        strokeGlyph(GLYPH.check, LOOK.done, 14),
        caption(t.agentConnected, { color: LOOK.done, weight: 500 })
      )
    ),
    Rectangle({ w: 'fill', h: 1, bg: LOOK.line }),
    agentRow(
      codex,
      Frame(
        { flex: 'row', px: 10, py: 4, rounded: 7, bg: LOOK.column, stroke: LOOK.line },
        caption(t.agentConnectAction, { color: LOOK.ink, weight: 500 })
      )
    )
  )
}

function prompt({ t }: WelcomeCopy): TreeNode {
  return Frame(
    {
      name: t.agentPromptLabel,
      flex: 'col',
      gap: 10,
      w: 'fill',
      p: 18,
      rounded: 12,
      bg: LOOK.dark
    },
    caption(t.agentPromptLabel, { color: LOOK.faint }),
    paragraph(t.agentPromptText, { lineHeight: 22, color: LOOK.onDark })
  )
}

/** A card being made, selected by the agent, whose pointer carries its name. */
function agentAtWork({ claude }: WelcomeCopy): TreeNode {
  return Frame(
    { name: claude, w: 'fill', h: 176, rounded: 12, bg: LOOK.soft, overflow: 'hidden' },
    Frame(
      {
        x: 32,
        y: 28,
        w: 168,
        h: 108,
        flex: 'col',
        gap: 8,
        p: 14,
        rounded: 10,
        bg: LOOK.column
      },
      Rectangle({ w: 'fill', h: 44, rounded: 6, bg: LOOK.agentTint }),
      Rectangle({ w: 104, h: 8, rounded: 4, bg: LOOK.line }),
      Rectangle({ w: 68, h: 8, rounded: 4, bg: LOOK.line })
    ),
    Rectangle({
      x: 31,
      y: 27,
      w: 170,
      h: 110,
      fills: [],
      stroke: LOOK.agent,
      strokeWidth: 1.5
    }),
    pointer(claude, LOOK.agent, { x: 188, y: 118 })
  )
}
