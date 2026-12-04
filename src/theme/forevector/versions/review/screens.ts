import { focusStyles } from '@open-pencil/theme'

/**
 * Forevector: the Review screen's left column, Changed screens, as Aura's sidebar (aura-shell
 * `ui/interface.css:860-960`, `.ui-sidebar-group*`, `.ui-sidebar-item*`; letters from
 * `changes-tab.css` `.ui-changes-status`):
 * - `column`: 260 wide, over a line at its end.
 * - `head`, `title`, `count`, `since`: a 40px bar, padded 12 then 8, naming the column in 12px/600
 *   with its count faint; "Since my last review" under it, 12px muted with its switch.
 * - `list`: padded 8, scrolling.
 * - `group`, `groupHead`, `chevron` + `collapsed`: `.ui-sidebar-group-header > button`, padded 6,
 *   12px/600 muted; the section chevron turned a quarter while folded.
 * - `row` + `selected`, `target`, `thumb`, `name`, `via`, `status` + `tone`, `viewed`:
 *   `.ui-sidebar-item`: radius 6, 2 apart, on `--ui-hover` under the pointer and while open; its
 *   target 8 apart, padded 6 8, at least 40 tall for its 40×28 thumbnail, in the sidebar's muted
 *   text (its own text once open); the name ellipsed, the "via" line 11px faint under it; the
 *   letter 11px in its colour; the Viewed tick at the end.
 * - `empty`: nothing changed, muted.
 */
export default {
  slots: {
    column: 'flex w-65 shrink-0 flex-col border-e border-border',
    head: 'flex shrink-0 flex-col gap-1 border-b border-border py-2 ps-3 pe-2',
    headRow: 'flex h-6 items-center gap-2',
    title: 'm-0 min-w-0 flex-1 truncate text-xs font-semibold',
    count: 'font-mono text-[0.6875rem] text-faint tabular-nums',
    since: 'flex items-center justify-between gap-2 text-xs text-muted',
    list: 'min-h-0 flex-1 overflow-y-auto p-2',
    group: 'mb-2',
    groupHead: [
      'flex w-full min-w-0 cursor-pointer items-center gap-2 rounded-md border-0 bg-transparent p-1.5 text-start text-xs font-semibold text-muted hover:bg-hover',
      focusStyles.ringInset
    ],
    groupName: 'min-w-0 flex-1 truncate',
    page: 'm-0 truncate p-1.5 text-xs font-semibold text-muted',
    chevron: 'size-3 shrink-0',
    row: 'relative my-0.5 flex items-center rounded-md hover:bg-hover',
    target: [
      'flex min-h-10 w-full min-w-0 cursor-pointer items-center gap-2 rounded-md border-0 bg-transparent px-2 py-1.5 text-start text-sm text-sidebar-muted',
      focusStyles.ringInset
    ],
    thumb:
      'relative grid h-7 w-10 shrink-0 place-items-center overflow-hidden rounded-sm border border-border bg-panel [&_canvas]:max-h-full [&_canvas]:max-w-full',
    text: 'flex min-w-0 flex-1 flex-col',
    name: 'min-w-0 truncate',
    via: 'min-w-0 truncate text-[0.6875rem] text-faint',
    status: 'w-3 shrink-0 text-center font-mono text-[0.6875rem]',
    viewed: 'me-2 flex shrink-0',
    empty: 'p-3 text-xs text-muted'
  },
  variants: {
    selected: {
      true: { row: 'bg-hover', target: 'text-sidebar-fg' },
      false: {}
    },
    collapsed: {
      true: { chevron: '-rotate-90 rtl:rotate-90' },
      false: {}
    },
    tone: {
      added: { status: 'text-success' },
      modified: { status: 'text-warning' },
      deleted: { status: 'text-error' },
      none: {}
    }
  },
  defaultVariants: {
    selected: false,
    collapsed: false,
    tone: 'none' as const
  }
}
