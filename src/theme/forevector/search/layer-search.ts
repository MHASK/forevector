import { focusStyles } from '@open-pencil/theme'

/**
 * Forevector: the layers panel's search, in the pane's own parts (theme/forevector/left-pane.ts):
 * the field is the measured elevated control (24 tall, radius 6, the control wash under its shadow
 * stack, a 2px focus outline), the buttons beside it the group header's 24px ghost buttons, and a
 * result is a layer row, 28 tall and full width, its glyph and name as the layers list draws them.
 * A page's results sit under its name as a group caption. What matched reads in the row's strong
 * colour.
 */
export default {
  slots: {
    /** The layers list and, over it while open, the search, so the list keeps its size. */
    stack: 'relative flex min-h-0 flex-1 flex-col',
    layers: 'flex min-h-0 flex-1 flex-col',
    root: 'absolute inset-0 z-10 flex min-h-0 flex-col bg-panel',
    bar: 'flex shrink-0 flex-col gap-1.5 px-3 pb-1.5',
    fieldRow: 'flex items-center gap-1',
    field: [
      'h-6 min-w-0 flex-1 rounded-md border-0 bg-(--fv-pane-control) px-1.5 py-0 text-xs leading-4 text-(--fv-pane-text) shadow-(--fv-pane-control-shadow) outline-hidden placeholder:text-(--fv-pane-glyph)',
      'focus:outline-2 focus:outline-solid focus:outline-(--fv-pane-ring)',
      // The search's own close button sits beside the field, so the browser's clear button goes.
      '[&::-webkit-search-cancel-button]:appearance-none'
    ],
    action: 'size-6 shrink-0 rounded-md text-(--fv-pane-sidebar-muted)',
    actionIcon: 'size-3.5',
    replaceActions: 'flex items-center justify-end gap-1.5',
    status:
      'flex h-6 shrink-0 items-center gap-0.5 ps-3 pe-2 text-xs text-(--fv-pane-sidebar-muted) select-none',
    statusText: 'min-w-0 flex-1 truncate tabular-nums',
    list: 'relative min-h-0 flex-1 overflow-y-auto outline-none',
    rows: 'relative w-full',
    pageRow:
      'flex items-center gap-2 ps-3 pe-3 text-xs leading-4.5 font-medium text-(--fv-pane-sidebar-muted) select-none',
    pageName: 'min-w-0 flex-1 truncate',
    pageCount: 'shrink-0 font-normal tabular-nums',
    row: [
      'flex w-full cursor-default items-center gap-2 ps-5 pe-3 text-start text-xs text-(--fv-pane-text) select-none hover:bg-(--fv-pane-hover) data-active:bg-(--fv-pane-hover) data-selected:bg-(--fv-pane-selected)',
      focusStyles.ringInset
    ],
    icon: 'size-3 shrink-0 text-current opacity-60 in-data-component:text-component in-data-component:opacity-100',
    name: 'min-w-0 shrink truncate in-data-component:text-component',
    detail: 'min-w-0 flex-1 truncate text-(--fv-pane-detail)',
    hit: 'font-medium text-(--fv-pane-strong)',
    empty: 'px-3 pt-1 pb-3 text-xs text-(--fv-pane-glyph)'
  }
} as const
