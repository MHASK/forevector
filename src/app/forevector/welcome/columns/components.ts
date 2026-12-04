import {
  Component,
  ComponentSet,
  defineVars,
  Frame,
  Instance,
  Rectangle,
  Text,
  type TreeNode
} from '@open-pencil/design-jsx'

import type { WelcomeCopy } from '../copy'
import { caption, FONT, LOOK, row, words, type ColumnSpec } from '../kit'

/** Variable names are written as design tokens are, the same in every language. */
export const TOKENS = {
  accent: 'color/accent',
  accentHover: 'color/accent-hover',
  onAccent: 'color/on-accent',
  radius: 'radius/control',
  inset: 'space/inset'
} as const

/** The room a variant leaves above it for its name on the canvas, in canvas pixels. */
const VARIANT_LABEL_ROOM = 64

type Size = 'small' | 'large'
type State = 'default' | 'hover'

/** Forevector: the welcome file's column C, a component with variants bound to variables. */
export function componentsColumn(copy: WelcomeCopy): ColumnSpec {
  const { t } = copy
  const tokens = defineVars(t.componentsCollection, {
    [TOKENS.accent]: LOOK.accent,
    [TOKENS.accentHover]: LOOK.accentHover,
    [TOKENS.onAccent]: LOOK.onAccent,
    [TOKENS.radius]: 10,
    [TOKENS.inset]: 16
  })
  const sizeName = (size: Size) => (size === 'small' ? t.componentsSmall : t.componentsLarge)
  const stateName = (state: State) =>
    state === 'default' ? t.componentsDefault : t.componentsHover

  const variant = (size: Size, state: State) =>
    Component(
      {
        name: `${t.componentsSize}=${sizeName(size)}, ${t.componentsState}=${stateName(state)}`,
        flex: 'row',
        items: 'center',
        justify: 'center',
        px: tokens[TOKENS.inset],
        py: size === 'small' ? 8 : 12,
        rounded: tokens[TOKENS.radius],
        bg: state === 'default' ? tokens[TOKENS.accent] : tokens[TOKENS.accentHover]
      },
      Text({
        text: t.componentsButton,
        font: FONT,
        size: size === 'small' ? 13 : 15,
        lineHeight: size === 'small' ? 18 : 20,
        weight: 600,
        color: tokens[TOKENS.onAccent]
      })
    )
  const instance = (size: Size, state: State) =>
    Instance({
      of: t.componentsSetName,
      [t.componentsSize]: sizeName(size),
      [t.componentsState]: stateName(state)
    })

  // Two variants a row, small then large. The canvas writes each name 17 screen pixels above its
  // variant, so 64 between rows, and above the first, keeps the names apart down to about 27%.
  const set = ComponentSet(
    {
      name: t.componentsSetName,
      flex: 'row',
      wrap: true,
      items: 'start',
      gap: 24,
      rowGap: VARIANT_LABEL_ROOM,
      px: 24,
      pt: VARIANT_LABEL_ROOM,
      pb: 24,
      w: 'fill',
      rounded: 12
    },
    variant('small', 'default'),
    variant('small', 'hover'),
    variant('large', 'default'),
    variant('large', 'hover')
  )
  const variableRow = (name: string, value: TreeNode) =>
    row(
      { name, w: 'fill', gap: 10, px: 14, py: 10 },
      words(name, { w: 'fill', size: 13, lineHeight: 18 }),
      value
    )
  const variables = Frame(
    {
      name: t.componentsCollection,
      flex: 'col',
      w: 'fill',
      rounded: 10,
      stroke: LOOK.line,
      bg: LOOK.column
    },
    variableRow(
      TOKENS.accent,
      row(
        { gap: 8 },
        Rectangle({ w: 16, h: 16, rounded: 4, bg: tokens[TOKENS.accent] }),
        caption(LOOK.accent)
      )
    ),
    variableRow(TOKENS.radius, caption('10')),
    variableRow(TOKENS.inset, caption('16'))
  )

  return {
    short: t.componentsShort,
    letter: 'C',
    heading: t.componentsHeading,
    intro: t.componentsIntro,
    steps: [
      { text: t.componentsVariants, examples: [set] },
      { text: t.componentsBound, examples: [variables] },
      {
        text: t.componentsChange({ variable: TOKENS.accent, brand: copy.brand }),
        examples: [
          row(
            { gap: 10, w: 'fill' },
            instance('large', 'default'),
            instance('small', 'default'),
            instance('small', 'hover')
          )
        ]
      }
    ]
  }
}
