import { focusStyles } from '@open-pencil/theme'

/**
 * Forevector: the Tasks tab's frame, Aura's embedded `TasksBoard` (aura-shell
 * `components/TasksBoard.tsx:923-1100`) value for value:
 * - `root`: `.ui-tasks-dashboard` (tasks-toolbar.css:3-6), filling the tab (`h-full w-full flex-col`).
 * - `strip`: `.ui-dashboard-projects` + `.ui-tasks-strip` (workflow-patterns.css:286-294,
 *   tasks-toolbar.css:7-10): 44 tall, 24 in, a line under, the view tabs and the count apart.
 * - `tabs`/`tab`: `.ui-tasks-view-tabs` (tasks-toolbar.css:11-45): 24 apart, 14px muted, a 2px
 *   `--ui-link` underline on the one shown, its 14px icon 8 from the word.
 * - `trailing`: `.ui-tasks-strip-trailing` (tasks-toolbar.css:46-54), 12px muted.
 * - `toolbar`, `search`, `searchInput`, `filters`: `.ui-home-toolbar`, `.ui-home-search`,
 *   `.ui-home-filters` (workflow-patterns.css:403-448) with the toolbar's wrap
 *   (tasks-toolbar.css:127-131): 40 tall on `--ui-sheet`, the search a 38px 14px field with a
 *   faint placeholder, the menus 4 apart in 14px muted text, and New task last.
 * - Narrower than 28rem (the right panel is 240 wide) the strip comes in to 16 with its tabs 16
 *   apart, the search takes its own line, the menus the next, and Filter, Sort and New task keep
 *   only their icons (`narrowLabel`): Aura wraps the menus (tasks-toolbar.css:124-131) but its
 *   toolbar never gets this narrow.
 * - `filterButton`: lit in the text colour while it narrows (tasks-toolbar.css:55-57).
 * - `count`: `.ui-tasks-filter-count` (tasks-toolbar.css:58-67).
 * - `applied`, `chip`, `chipValue`, `chipRemove`: `.ui-tasks-applied*` (tasks-toolbar.css:68-104).
 * - `notice`: `.ui-tasks-notice` (tasks-toolbar.css:105-123).
 * - `empty`, `emptyCopy`, `emptyTitle`: `.ui-tasks-empty*` (tasks-list.css:80-108).
 */
export default {
  slots: {
    root: '@container/tasks relative flex h-full min-h-0 w-full flex-col bg-canvas text-surface',
    strip:
      'flex h-11 shrink-0 items-stretch justify-between gap-4 overflow-auto border-b border-border px-6 @max-md/tasks:px-4',
    tabs: 'flex shrink-0 gap-6 self-stretch @max-md/tasks:gap-4',
    tab: [
      'flex cursor-pointer items-center gap-2 border-b-2 border-transparent bg-transparent p-0 text-sm whitespace-nowrap text-muted hover:text-surface aria-selected:border-accent aria-selected:text-surface [&>svg]:size-3.5 [&>svg]:shrink-0',
      focusStyles.ringInset
    ],
    trailing:
      'flex min-w-0 items-center gap-2 text-xs whitespace-nowrap text-muted [&>span]:truncate',
    toolbar:
      'flex min-h-10 shrink-0 items-center gap-3 border-b border-border bg-panel-secondary ps-4 pe-2 @max-md/tasks:flex-wrap @max-md/tasks:gap-y-0 @max-md/tasks:pb-1.5',
    search:
      'flex min-w-25 flex-1 items-center gap-2 text-muted focus-within:text-surface @max-md/tasks:basis-full [&>svg]:size-4 [&>svg]:shrink-0',
    searchInput:
      'h-9.5 w-full border-0 bg-transparent p-0 text-sm text-surface outline-0 placeholder:text-faint',
    filters: 'flex min-w-0 flex-wrap items-center gap-1 @max-md/tasks:flex-1',
    narrowLabel: '@max-md/tasks:sr-only',
    filterButton: 'text-sm text-muted data-[active=true]:text-surface',
    newTask: 'ms-auto text-sm',
    count: 'min-w-4 rounded-lg bg-hover px-1 text-center text-2xs leading-4 text-surface',
    applied:
      'flex shrink-0 flex-wrap items-center gap-1.5 border-b border-border bg-canvas px-4 py-2',
    chip: 'inline-flex h-5.5 items-center gap-1 rounded border border-border ps-2 pe-1 text-xs text-muted',
    chipValue: 'font-medium text-surface',
    chipRemove: [
      'inline-flex cursor-pointer rounded-[0.1875rem] border-0 bg-transparent p-0.5 text-muted hover:bg-hover hover:text-surface [&>svg]:size-3',
      focusStyles.ring
    ],
    notice:
      'flex shrink-0 items-center gap-2 border-b border-border px-4 py-1.5 text-xs text-muted data-[tone=error]:text-error [&>span]:min-w-0 [&>span]:flex-1 [&>span]:truncate',
    body: 'relative flex min-h-0 flex-1',
    views: 'flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden',
    empty: 'grid place-items-center gap-3 px-6 py-20 text-center text-sm text-muted',
    emptyCopy: 'grid max-w-105 gap-1',
    emptyTitle: 'm-0 font-medium text-surface',
    emptyBody: 'm-0'
  }
}
