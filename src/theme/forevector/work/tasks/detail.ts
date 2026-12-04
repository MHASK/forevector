import { focusStyles } from '@open-pencil/theme'

/**
 * Forevector: a task's detail in the Tasks tab, Aura's `TaskDetailPane` drawn `embedded` (aura-shell
 * `components/tasks/TaskDetailPane.tsx`, `components/FullscreenOverlay.tsx`) value for value:
 * - `frame`: `.ui-focus-embedded` (focus-overlay.css:28-36), laid over the tab's body.
 * - `header`, `leading`, `spacer`, `actions`: `SurfaceHeader` (ui/SurfaceHeader.tsx:61-85): at
 *   least 44 tall (`--surface-header-h`, styles.css:412) over a line, its ends padded 12.
 * - `close`, `kbd`: `.ui-focus-close` (focus-overlay.css:54-61) naming its key on `.ui-kbd`
 *   (kbd.css:6-22).
 * - `toolbarActions`: `.ui-tasks-detail-actions` (tasks-detail.css:224-228).
 * - `body`, `layout`, `scroll`, `main`, `aside`: `.ui-focus-body`, `.ui-tasks-detail*`
 *   (focus-overlay.css:37-42; tasks-detail.css:2-22, 127-141, 176-183): the reading column at most
 *   820 wide, padded 28 40 60, and the 300 properties column on `--ui-sheet`, its parts 16 apart
 *   over lines; under 900 wide padded 20 20 48 beside a 240 column.
 * - `mainHeader`, `title`: `.ui-task-details > header` (patterns.css:1248-1255,
 *   tasks-detail.css:23-30) and `.ui-tasks-detail-title` (142-161), a 22px/550 field lit with
 *   `--ui-accent` under the pointer and while typed in.
 * - `meta`, `metaPart`, `handle`: `.ui-tasks-detail-meta` (31-44), `.ui-tasks-detail-handle`
 *   (229-240).
 * - `section`, `sectionHead`, `sectionTitle`, `count`, `note`: `.ui-tasks-detail-section*`,
 *   `.ui-tasks-detail-count`, `.ui-tasks-detail-note` (45-71, 120-126); `branchActions`, the
 *   branch section's buttons.
 * - `description`, `descriptionEditor`, `addDescription`: `.ui-task-details p`
 *   (patterns.css:1294-1298), `.ui-tasks-description-editor` and `.ui-tasks-detail-add`
 *   (tasks-detail.css:264-273).
 * - `link`, `linkLabel`, `linkEnd`, `linkHint`: `.ui-task-dependency` (patterns.css:1267-1283) and
 *   `.ui-tasks-dependency-*` (tasks-detail.css:84-119).
 * - `timeline`, `event`, `marker`, `eventTitle`, `eventDetail`: `.ui-timeline` (patterns.css:1474-1524).
 * - `properties`, `term`, `value`, `trigger`, `empty`: `.ui-tasks-properties`,
 *   `.ui-tasks-property-trigger`, `.ui-tasks-property-empty` (tasks-properties.css:2-39).
 * - `badge`: `.ui-badge` + `.ui-badge-highlight` (interface.css:728-738, patterns.css:24-35).
 * - `missing`: `.ui-tasks-detail-empty` (tasks-detail.css:167-175).
 *
 * The tab is far narrower than Aura's window, so under 600 wide the properties column follows the
 * reading column in one scroll, over a line, rather than beside it.
 */
export default {
  slots: {
    frame: 'absolute inset-0 z-10 flex min-h-0 flex-col overflow-hidden bg-canvas text-surface',
    header: 'flex min-h-11 shrink-0 items-stretch border-b border-border bg-canvas',
    leading: 'flex items-center gap-2 px-3',
    spacer: 'min-w-0 flex-1',
    actions: 'flex items-center gap-2 px-3',
    close: 'gap-1.5 ps-1.5 text-muted hover:text-surface',
    kbd: 'inline-flex h-5 w-fit min-w-5 items-center justify-center rounded-lg border border-kbd-border bg-kbd px-1 font-mono text-[0.625rem] leading-none tracking-[0.04em] text-on-kbd',
    toolbarActions: 'flex items-center gap-1',
    body: '@container/detail flex min-h-0 flex-1 flex-col',
    layout:
      'flex min-h-0 flex-1 flex-col overflow-y-auto bg-canvas text-surface @[37.5rem]/detail:flex-row @[37.5rem]/detail:overflow-hidden',
    scroll:
      'min-w-0 shrink-0 px-5 pt-5 pb-12 @[37.5rem]/detail:flex-1 @[37.5rem]/detail:shrink @[37.5rem]/detail:overflow-y-auto @[56.25rem]/detail:px-10 @[56.25rem]/detail:pt-7 @[56.25rem]/detail:pb-15',
    main: 'mx-auto max-w-205',
    mainHeader:
      'flex items-start justify-between gap-2 text-[0.8125rem] [&>:first-child]:min-w-0 [&>:first-child]:flex-1',
    title:
      '-mx-2 w-full resize-none rounded-md border-0 bg-transparent px-2 py-0.5 text-[1.375rem] leading-[1.3] font-[550] text-surface outline-none [field-sizing:content] hover:bg-accent-surface focus:bg-accent-surface',
    meta: 'mt-1 flex flex-wrap items-center text-xs text-muted',
    metaPart: 'inline-flex items-center gap-1 whitespace-pre',
    handle: [
      '-ms-1 cursor-pointer rounded border-0 bg-transparent px-1 font-mono text-xs text-muted hover:bg-accent-surface hover:text-surface',
      focusStyles.ring
    ],
    section: 'mt-7',
    sectionHead: 'mb-1 flex min-h-6 items-center justify-between gap-2',
    sectionTitle: 'm-0 inline-flex items-center gap-1.5 text-2xs font-medium text-muted',
    count: 'text-faint tabular-nums',
    note: 'mt-1 mb-0 text-xs leading-[1.125rem] text-muted',
    // The branch's buttons, as `.ui-tasks-detail-actions` sets its own (tasks-detail.css:224-228).
    branchActions: 'mt-2 flex flex-wrap items-center gap-2',
    description:
      'my-3 cursor-text text-[0.8125rem] leading-5 whitespace-pre-wrap [overflow-wrap:anywhere]',
    descriptionEditor: 'min-h-45',
    addDescription: '-ms-2 text-muted',
    link: [
      'flex w-full cursor-pointer items-center justify-between gap-2 rounded border-0 bg-transparent px-2 py-1.5 text-start text-xs text-surface hover:bg-accent-surface disabled:cursor-default disabled:hover:bg-transparent',
      focusStyles.ringInset
    ],
    linkLabel: 'inline-flex min-w-0 items-center gap-2 [&>span]:truncate',
    linkEnd: 'inline-flex shrink-0 items-center gap-2 text-muted [&>svg]:size-3.5',
    linkHint: 'font-mono text-2xs',
    timeline: 'm-0 flex list-none flex-col py-3 ps-0',
    event:
      'group/event relative flex gap-3 pb-5 text-[0.8125rem] last:pb-0 not-last:before:absolute not-last:before:inset-s-[0.3125rem] not-last:before:top-3 not-last:before:bottom-0 not-last:before:w-px not-last:before:bg-border not-last:before:content-[""]',
    marker:
      'z-1 mt-1 size-[0.6875rem] shrink-0 rounded-full border border-border bg-canvas group-data-[tone=active]/event:border-surface group-data-[tone=active]/event:bg-surface',
    eventTitle: 'font-medium',
    eventDetail: 'mt-1 text-xs text-muted',
    aside:
      'shrink-0 border-t border-border bg-panel-secondary px-5 pt-2 pb-6 text-[0.8125rem] *:py-4 [&>*+*]:border-t [&>*+*]:border-border @[37.5rem]/detail:w-60 @[37.5rem]/detail:overflow-y-auto @[37.5rem]/detail:border-s @[37.5rem]/detail:border-t-0 @[56.25rem]/detail:w-75',
    asideSection: 'mt-0',
    properties: 'm-0 grid grid-cols-[4.5rem_minmax(0,1fr)] items-center gap-x-2 gap-y-0.5 text-xs',
    term: 'leading-7 text-muted',
    value: 'm-0 flex min-h-7 min-w-0 items-center gap-1',
    trigger:
      '-ms-2 max-w-full justify-start font-normal [&>span]:truncate [&>svg:last-child]:text-muted',
    empty: 'text-muted',
    badge:
      'inline-flex min-w-0 items-center gap-1 rounded-md border border-[color-mix(in_srgb,var(--color-on-highlight)_25%,transparent)] bg-highlight px-2 py-0.5 font-mono text-xs leading-4 font-[450] tracking-[0.05em] text-on-highlight uppercase [&>svg]:size-3 [&>svg]:shrink-0',
    badgeLabel: 'truncate',
    missing: 'flex flex-1 items-center justify-center gap-2 text-[0.8125rem] text-muted'
  }
}
