import { focusStyles } from '@open-pencil/theme'

/** A 24px action: Aura's Button with its 12px icon 6 from the word, 12/12 at weight 500. */
const action = [
  'flex h-6 shrink-0 cursor-pointer items-center gap-1.5 rounded-md border-0 px-2 text-xs leading-3 font-medium whitespace-nowrap select-none [&_svg]:size-3',
  focusStyles.ring
]

/** The pill's halves: Aura's outline xs buttons, 24 tall on the input border, overlapping by 1. */
const pillPart = [
  'flex h-6 cursor-pointer items-center border border-input-border bg-transparent text-xs text-gray-1 hover:bg-ghost-hover',
  focusStyles.ring
]

/**
 * Forevector: the right panel's header and review tabs, as RD drew them on Aura's details panel
 * (design-review/panel2.py; Aura `workflow-patterns.css:76-123`, `details-panel.css:8-59`,
 * `pr-document.css`, `details-checks.css`, `interface.css:1000-1012`):
 *
 * - **Header** (`row`): 40 tall over the separator, 8 in, its parts 8 apart: the `#12 ↗` pill, the
 *   title at 12/500 (muted states in gray-2) filling the row, then one 24px action, primary on
 *   the strong fill or outlined as the Share button is.
 * - **Tabs** (`tabCount`): a count 6 after its tab's label, in gray-2.
 * - **Checks** (`checks*`): padded 12 16 16, 8 apart; the title 13/18 semibold; the facts in a
 *   72px term column of 28px rows; the note at 12/1.55 in gray-2; "Status", then 32px rows, 10
 *   between a 14px mark, the state and a 24px ghost action in gray-2.
 * - **Counts** (`add`, `changed`, `removed`): 11px mono figures 4 apart, added in green and removed
 *   in red, each theme's own (Aura's green on dark, the diff green on light), changed in gray-2.
 * - **Changes** (`scope*`, `tree`, `caption`, `frame*`, `layer*`): the scope menu 28 tall at 12/500
 *   with the totals across from it; captions 12px gray-2 padded 8 8 4; 28px rows, a frame's 14px
 *   icon 6 from its name, its counts giving way on hover to Restore and the layers' chevron; layers
 *   in 28 from the start with a 12px icon and a 12px-wide mark.
 * - **Reviews** (`list*`): the page's reviews as 32px rows 2 apart in 4 of padding, an 18px face,
 *   the number in gray-2, the title, and where it stands at 11px; the picked row on the toggle fill.
 * - **Faces** (`face16`, `face18`): the presence face drawn at 16 (Checks) and 18 (Reviews), its
 *   initials and logo scaled with it; `ringed` keeps the panel-coloured ring at 1.5.
 */
export default {
  slots: {
    row: 'flex h-10 min-w-0 shrink-0 items-center gap-2 border-b border-separator px-2',
    pill: 'flex shrink-0',
    pillNumber: [pillPart, 'rounded-s-sm rounded-e-none px-2'],
    pillOpen: [
      pillPart,
      '-ms-px w-6 justify-center rounded-s-none rounded-e-sm p-0 [&_svg]:size-3.5'
    ],
    title: [
      'flex h-6 min-w-0 flex-1 items-center gap-1 border-0 bg-transparent p-0 text-start',
      focusStyles.ring
    ],
    titleText: 'min-w-0 truncate text-xs font-medium text-gray-1',
    titleMuted: 'min-w-0 truncate text-xs font-medium text-gray-2',
    titleChevron: 'size-3 shrink-0 text-gray-2',
    primary: [action, 'bg-button-strong text-on-button-strong'],
    outline: [action, 'bg-control text-gray-1 shadow-(--fv-shadow-control)'],
    choice: 'justify-start gap-1.5',
    choiceNumber: 'text-gray-2',

    tabCount: 'ms-1.5 text-gray-2',

    checks: 'flex min-h-0 flex-1 flex-col gap-2 overflow-auto px-4 pt-3 pb-4',
    checksTitle: 'm-0 text-[0.8125rem] leading-[1.125rem] font-semibold text-gray-1',
    facts: 'm-0 grid grid-cols-[4.5rem_minmax(0,1fr)] gap-x-2',
    term: 'flex min-h-7 items-center text-xs text-gray-2',
    fact: 'm-0 flex min-h-7 min-w-0 items-center gap-1.5',
    factText: 'min-w-0 truncate text-xs text-gray-1',
    faces: 'flex',
    stacked: '-ms-[0.1875rem] flex',
    note: 'm-0 -mx-1 rounded-sm px-1 py-0.5 text-xs leading-[1.55] whitespace-pre-wrap text-gray-2',
    status: 'mt-2',
    statusTitle: 'm-0 pb-1 text-xs font-normal text-gray-2',
    check: '-mx-1.5 flex min-h-8 items-center gap-2.5 rounded-md px-1.5',
    checkMark: 'size-3.5 shrink-0 text-gray-2',
    checkText: 'min-w-0 flex-1 truncate text-xs text-gray-1',
    checkAction: [
      '-me-1 h-6 flex-none cursor-pointer rounded-md border-0 bg-transparent px-1 text-xs whitespace-nowrap text-gray-2 hover:bg-ghost-hover hover:text-gray-1',
      focusStyles.ring
    ],

    counts:
      'inline-flex shrink-0 items-center gap-1 font-mono text-[0.6875rem] leading-[0.875rem] tabular-nums',
    add: 'text-success [html[data-theme=light]_&]:text-diff-add-fg',
    changed: 'text-gray-2',
    removed: 'text-error [html[data-theme=light]_&]:text-diff-del-fg',

    scope: 'flex items-center justify-between gap-2 px-2 pt-1.5 pb-0.5',
    scopeButton: [
      '-ms-0.5 flex h-7 cursor-pointer items-center gap-1 rounded-md border-0 bg-transparent px-1.5 text-xs font-medium text-gray-1 hover:bg-ghost-hover',
      focusStyles.ring
    ],
    scopeText: 'flex h-7 items-center text-xs font-medium text-gray-1',
    scroll: 'min-h-0 flex-1 overflow-auto',
    tree: 'px-1 pb-1',
    caption: 'px-2 pt-2 pb-1 text-xs text-gray-2',
    captionCount: 'ms-1.5',
    frame:
      'group relative flex h-7 items-center gap-1.5 rounded-sm ps-2 pe-2 hover:bg-toggle hover:pe-0.5 focus-within:bg-toggle focus-within:pe-0.5',
    frameToggle: [
      'flex min-w-0 flex-1 cursor-pointer items-center gap-1.5 self-stretch border-0 bg-transparent p-0 text-start',
      focusStyles.ring
    ],
    frameIcon: 'size-3.5 shrink-0 text-gray-2',
    rowName: 'min-w-0 flex-1 truncate text-xs text-gray-1',
    frameEnd: 'flex shrink-0 items-center group-focus-within:hidden group-hover:hidden',
    frameChevron: 'ms-0.5 size-3 text-gray-2',
    frameActions:
      'hidden shrink-0 items-center text-gray-1 group-focus-within:flex group-hover:flex [&_svg]:size-3.5',
    layer: 'flex h-7 items-center gap-1.5 ps-7 pe-2',
    layerIcon: 'size-3 shrink-0 text-gray-2',
    mark: 'w-3 shrink-0 text-center font-mono text-[0.6875rem] leading-[0.875rem]',
    empty: 'm-0 px-4 py-3 text-xs text-gray-2',

    list: 'flex flex-col gap-0.5 border-b border-separator p-1',
    listRow: [
      'flex min-h-8 w-full cursor-pointer items-center gap-2 rounded-md border-0 bg-transparent px-2 py-1 text-start hover:bg-ghost-hover aria-[current=true]:bg-toggle',
      focusStyles.ring
    ],
    listNumber: 'shrink-0 text-xs text-gray-2',
    listTitle: 'min-w-0 flex-1 truncate text-xs text-gray-1',
    listStatus: 'text-[0.6875rem] whitespace-nowrap text-gray-2',

    face16:
      'flex [&>span>span:first-child]:size-4! [&>span>span:first-child]:text-[0.5rem]! [&>span>span:first-child]:outline-0! [&_svg]:size-[0.5625rem]!',
    face18:
      'flex [&>span>span:first-child]:size-[1.125rem]! [&>span>span:first-child]:text-[0.5625rem]! [&>span>span:first-child]:outline-0! [&_svg]:size-2.5!',
    ringed: '[&>span>span:first-child]:outline-[0.09375rem]!'
  }
} as const
