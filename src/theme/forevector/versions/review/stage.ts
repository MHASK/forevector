import { focusStyles } from '@open-pencil/theme'

/**
 * Forevector: the Review screen's centre, the screen before and after (plans: `diff.md`,
 * Simplified for design), in Aura's diff surface (aura-shell `trace/changes/changes.css`,
 * `ui/changes-tab.css`, `ui/diff-review.css`; colours from `washTokens.ts`):
 * - `column`, `bar`, `name`, `tools`: the column, its 40px bar (`.ui-changes-bar`: padded 4 8 4 12,
 *   8 apart, over a line), the screen's page and name 12/16, the view switch and Zoom to fit.
 * - `canvas`, `side`, `divider`, `label`, `stage`, `image`: the stage on the panel ground, side by
 *   side with a line between, each side's label 11px muted on the canvas ground at its corner; the
 *   images laid in the screen's own coordinates.
 * - `outline` + `tone`: a changed layer outlined, added in the diff's green, changed in yellow; a
 *   deleted one a red dashed ghost washed `delLine`, on the before side.
 * - `slider`, `handle`, `grip`: the slider's divider, 2 wide in the text colour, its 24px round grip
 *   on the canvas ground with a line, dragged sideways.
 * - `pin` + `active`: a comment's pin as canvas comments draw one, 24 round but its start-bottom
 *   corner, on the canvas ground with a line, the author's initial 10px/600; the open one on
 *   `--ui-primary`.
 * - `popover`, `popHead`, `popName`, `popLines`, `popLine`, `popLabel`, `popValue`, `popArrow`,
 *   `popActions`: a changed layer's popover: its name 13px/500, its plain lines 12px, each label
 *   muted in a 6rem column, before → after in mono, the arrow faint; Comment at the end.
 * - `hint`, `tools`, `state`: the slider's hint, the canvas's corner tools, and its states.
 */
export default {
  slots: {
    column: 'flex min-w-0 flex-1 flex-col',
    bar: 'flex h-10 shrink-0 items-center gap-2 border-b border-border py-1 ps-3 pe-2',
    name: 'min-w-0 flex-1 truncate text-xs leading-4',
    page: 'text-muted',
    tools: 'flex shrink-0 items-center gap-1',
    canvas: 'relative flex min-h-0 flex-1 overflow-hidden bg-panel',
    side: 'relative min-w-0 flex-1 touch-none overflow-hidden select-none [direction:ltr]',
    divider: 'w-px shrink-0 bg-border',
    label:
      'pointer-events-none absolute inset-s-2 top-2 z-10 rounded bg-canvas px-1.5 py-0.5 text-[0.6875rem] text-muted',
    stage: 'absolute inset-s-0 top-0 origin-top-left [direction:ltr]',
    image: 'absolute block',
    outline: [
      'absolute cursor-pointer rounded-xs border-0 bg-transparent p-0 outline-1 hover:outline-2',
      focusStyles.ring
    ],
    slider:
      'absolute inset-y-0 z-10 flex w-0.5 -translate-x-1/2 cursor-ew-resize items-center justify-center bg-surface',
    grip: [
      'grid size-6 shrink-0 cursor-ew-resize place-items-center rounded-full border border-border bg-canvas text-muted [&_svg]:size-3.5',
      focusStyles.ring
    ],
    pin: [
      'absolute z-20 grid size-6 -translate-y-full cursor-pointer place-items-center rounded-full rounded-es-none border border-border bg-canvas p-0 text-[0.625rem] font-semibold text-surface uppercase shadow-sm',
      focusStyles.ring
    ],
    popover: 'w-80 p-3 text-xs',
    popHead: 'mb-2 flex min-w-0 items-center gap-2',
    popName: 'min-w-0 flex-1 truncate text-[0.8125rem] font-medium',
    popStatus: 'shrink-0 text-[0.6875rem] text-muted',
    popLines: 'm-0 grid list-none grid-cols-[6rem_minmax(0,1fr)] gap-x-2 gap-y-1 p-0',
    popLabel: 'truncate text-muted',
    popValue: 'min-w-0 font-mono [overflow-wrap:anywhere]',
    popArrow: 'mx-1 text-faint',
    popGone: 'text-faint line-through',
    popActions: 'mt-3 flex items-center justify-end gap-2',
    hint: 'pointer-events-none absolute inset-e-2 bottom-2 z-10 rounded bg-canvas px-1.5 py-0.5 text-[0.6875rem] text-muted',
    corner: 'absolute inset-e-2 top-2 z-30 flex items-center gap-1',
    state:
      'absolute inset-0 flex flex-col items-center justify-center gap-2 p-6 text-center text-[0.8125rem] text-muted'
  },
  variants: {
    tone: {
      added: { outline: 'outline-diff-add-fg' },
      modified: { outline: 'outline-warning' },
      deleted: {
        outline:
          'border border-dashed border-diff-del-fg bg-diff-del-line outline-0 hover:outline-0'
      }
    },
    active: {
      true: { pin: 'border-primary bg-primary text-on-primary' },
      false: {}
    }
  },
  defaultVariants: {
    tone: 'modified' as const,
    active: false
  }
}
