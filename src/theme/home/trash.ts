// Forevector: Trash as Aura's Home rows (`.ui-home-row`, aura-shell workflow-patterns.css:453-494):
// 44 tall, padded 16, 12 between the kind's 16px mark, the name and its other columns, a hairline
// under each, 14px in the muted text with the columns at 12px, the 5% lift under the pointer. Rows
// with a name over a detail line grow to fit them. Loading rows are Aura's skeleton
// (interface.css:2048-2051).
export default {
  slots: {
    root: 'flex min-w-0 flex-col',
    list: 'flex flex-col',
    row: 'flex min-h-11 items-center gap-3 border-b border-border px-4 py-1 text-sm text-muted hover:bg-hover',
    icon: 'size-4 shrink-0 text-primary',
    body: 'min-w-0 flex-1',
    name: 'block truncate text-sm leading-5',
    metadata: 'block truncate text-xs leading-4',
    left: 'hidden w-[16.5rem] shrink-0 truncate text-xs sm:inline',
    actions: 'flex shrink-0 items-center gap-1',
    skeleton: 'h-11 rounded bg-panel'
  },
  variants: {
    kind: {
      design: {},
      board: { icon: 'text-board' },
      slides: { icon: 'text-slides' },
      // Forevector: canvas projects.
      canvas: {}
    }
  }
}
