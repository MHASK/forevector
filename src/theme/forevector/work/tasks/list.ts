import { focusStyles } from '@open-pencil/theme'

/**
 * Forevector: the Tasks tab's list, Aura's `TasksListView` (aura-shell
 * `components/tasks/TasksListView.tsx`, `components/ui/tasks-list.tsx`) value for value:
 * - `list`: `.ui-tasks-list` (tasks-list.css:2-7).
 * - `groupHeader`: `.ui-tasks-group-header` (tasks-list.css:8-19), sticky, 36 tall, padded 10 and
 *   12, on `--ui-sheet` over a line.
 * - `groupToggle`, `groupChevron`, `groupTitle`, `groupCount`: `.ui-tasks-group-toggle`
 *   (tasks-list.css:20-51): the 14px chevron and glyph 8 apart, the status 14/500 in the text
 *   colour, its count 12px muted.
 * - `row`: `.ui-home-row` + `.ui-tasks-row` (workflow-patterns.css:453-474, tasks-list.css:52-58),
 *   44 tall, padded 16, 12 between parts, 14px muted, lifted on hover, focus and selection.
 * - `title`: `.ui-home-title` in the text colour (workflow-patterns.css:475-481, tasks-list.css:59-61).
 * - `trailing`: `.ui-tasks-row-trailing` (tasks-list.css:62-69).
 * - `handle`: `.ui-tasks-handle` (tasks-list.css:70-79), 76 wide, 12px figures.
 * - `time`: `.ui-home-row time` (workflow-patterns.css:489-493), 40 wide at the end, 12px.
 * - Narrower than 28rem (the right panel) a row drops its handle and trailing facts so the title
 *   keeps room; the board's cards and the detail still show them.
 */
export default {
  slots: {
    list: 'min-h-0 flex-1 overflow-auto bg-canvas',
    groupHeader:
      'sticky top-0 z-1 flex h-9 items-center gap-2 border-b border-border bg-panel-secondary ps-2.5 pe-3',
    groupToggle: [
      'flex h-full min-w-0 flex-1 cursor-pointer items-center gap-2 border-0 bg-transparent p-0 text-start text-muted',
      focusStyles.ringInset
    ],
    groupChevron: 'size-3.5 shrink-0',
    groupTitle: 'm-0 truncate text-sm font-medium text-surface',
    groupCount: 'text-xs text-muted',
    row: 'flex h-11 w-full cursor-pointer items-center gap-3 border-b border-border bg-transparent px-4 text-start text-sm text-muted outline-none hover:bg-hover focus-visible:bg-hover focus-visible:text-surface data-[active=true]:bg-hover data-[active=true]:text-surface',
    title: 'min-w-0 flex-1 truncate text-surface',
    trailing: 'flex min-w-0 shrink items-center gap-3 overflow-hidden @max-md/tasks:hidden',
    handle: 'w-19 shrink-0 truncate text-xs text-muted tabular-nums @max-md/tasks:hidden',
    churn: 'shrink-0',
    time: 'w-10 shrink-0 text-end text-xs whitespace-nowrap'
  }
}
