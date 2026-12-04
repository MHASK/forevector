/**
 * Forevector: the Tasks tab's board, Aura's `TasksBoardView` on the dashboard's lanes (aura-shell
 * `components/tasks/TasksBoardView.tsx`, `components/ui/tasks-board.tsx`) value for value:
 * - `board`, `scroll`, `lanes`: `.ui-dashboard` + `.ui-tasks-board`, `.ui-dashboard-scroll`,
 *   `.ui-dashboard-board` (workflow-patterns.css:279-285, 316-330; tasks-board.css:2-5): lanes 300
 *   wide, 24 apart and 24 in, scrolling sideways. In the 240-wide right panel a lane narrows to the
 *   panel less its insets and the lanes snap, so one whole lane shows at a time.
 * - `column`, `columnHeader`, `columnTitle`, `columnCount`, `columnContent`: `.ui-dashboard-column*`
 *   (workflow-patterns.css:331-363): the glyph, 14/500 name and 12px muted count over cards 8 apart.
 * - `card`: `.ui-dashboard-card` + `.ui-tasks-card` (workflow-patterns.css:364-373,
 *   tasks-board.css:6-16): padded 12, radius 8, on `--ui-card`; the input line on hover, the link
 *   colour when focused, and a 6% link wash when selected.
 * - `content`, `meta`, `metaHandle`, `title`, `summary`, `footer`, `time`: `.ui-workspace-card-*`
 *   (workflow-patterns.css:186-236, tasks-board.css:17-23).
 * - `drop`, `dropLabel`: `.ui-dashboard-drop` (workflow-patterns.css:374-389).
 * - `columnEmpty`: `.ui-tasks-column-empty` (tasks-board.css:44-49).
 * - `quickAdd`: `.ui-tasks-quick-add` (tasks-board.css:50-53).
 * - `fact`, `factLabel`: `.ui-tasks-fact` (tasks-board.css:24-43), 11px muted with a 12px icon.
 */
export default {
  slots: {
    board: 'flex h-full min-h-0 min-w-0 flex-1 flex-col bg-canvas',
    scroll:
      '@container/lanes min-h-0 flex-1 overflow-x-auto overflow-y-hidden @max-md/tasks:snap-x @max-md/tasks:snap-mandatory @max-md/tasks:scroll-ps-6',
    lanes: 'box-border flex h-full w-max min-w-full gap-6 p-6',
    column:
      'relative flex min-h-0 w-[min(18.75rem,calc(100cqi_-_3rem))] shrink-0 snap-start flex-col',
    columnHeader: 'flex shrink-0 items-center gap-2 px-2 pb-2',
    columnTitle: 'm-0 text-sm font-medium',
    columnCount: 'ms-auto text-xs text-muted',
    columnContent: 'flex min-h-0 flex-col gap-2 overflow-y-auto p-px',
    card: 'cursor-pointer rounded-lg border border-border bg-card p-3 outline-none hover:border-input-border focus-visible:border-accent data-focused:border-accent data-selected:border-accent data-selected:bg-[color-mix(in_srgb,var(--color-accent)_6%,var(--color-card))]',
    content: 'flex min-w-0 flex-col gap-1.5 text-start',
    meta: 'flex items-center gap-2 text-xs text-muted',
    metaHandle: 'flex-1 truncate tabular-nums',
    title: 'truncate text-sm font-medium',
    summary: 'm-0 truncate text-xs leading-4 text-muted',
    footer: 'mt-5 flex flex-wrap items-center gap-x-2 gap-y-1',
    time: 'ms-auto text-2xs whitespace-nowrap text-muted',
    drop: 'pointer-events-none absolute inset-x-0 top-6 bottom-0 grid place-items-center rounded-lg border border-dashed border-accent bg-[color-mix(in_srgb,var(--color-accent)_8%,transparent)]',
    dropLabel: 'rounded bg-card p-2 text-xs',
    columnEmpty: 'm-0 px-2 py-3 text-xs text-faint',
    quickAdd: 'self-start text-muted',
    fact: 'inline-flex max-w-35 min-w-0 items-center gap-[0.1875rem] overflow-hidden text-2xs whitespace-nowrap text-muted data-[tone=alert]:text-error [&>svg]:size-3 [&>svg]:shrink-0',
    factLabel: 'truncate'
  }
}
