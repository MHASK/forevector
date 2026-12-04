/**
 * Forevector: a Live run's line ("Claude changed 14 layers · Undo") and a Suggest run's
 * suggestions in a task's Agent run section, in the section's own measures (`taskAgentTheme`):
 * 12px rows on hairlines in a bordered box as Aura's check box (`.ui-check-box`,
 * check-report.css:57-80), each with its piece's name, what happened to it muted, and its action
 * at the end.
 */
export const runLogTheme = {
  slots: {
    head: 'flex min-w-0 items-center gap-1 text-xs',
    title: 'font-medium text-muted',
    line: 'min-w-0 flex-1 truncate text-surface',
    count: 'ms-1 me-auto text-xs text-muted tabular-nums',
    box: 'overflow-hidden rounded-lg border border-border [&>*:last-child]:border-b-0',
    row: 'flex min-h-8 min-w-0 items-center gap-2 border-b border-border ps-3 pe-1 text-xs',
    frameRow:
      'flex min-h-8 min-w-0 items-center gap-2 border-b border-border bg-panel ps-3 pe-1 text-xs',
    name: 'min-w-0 flex-1 truncate',
    what: 'shrink-0 text-muted',
    actions: 'flex shrink-0 items-center gap-0.5',
    ask: 'flex flex-col gap-1.5 rounded-lg border border-border p-3 text-xs',
    askText: 'text-surface',
    askActions: 'flex flex-wrap justify-end gap-1',
    muted: 'text-xs text-muted'
  }
}

/**
 * Forevector: the bar a Suggest run's suggestions show in over the canvas, Aura's floating toolbar
 * look (the popover surface, radius 8, 4 padding, 28 tall buttons) at the canvas's top centre;
 * the preview draws each suggested frame as the agent left it, its changed regions washed in the
 * accent.
 */
export const suggestBarTheme = {
  slots: {
    bar: 'pointer-events-auto absolute inset-x-0 top-3 z-20 mx-auto flex w-fit items-center gap-1 rounded-lg border border-border bg-panel p-1 text-xs text-surface shadow-md',
    text: 'px-2 whitespace-nowrap',
    preview: 'pointer-events-none absolute',
    picture: 'absolute inset-0 size-full',
    wash: 'absolute rounded-sm bg-accent/25 outline outline-1 outline-accent',
    list: 'flex max-h-96 w-80 flex-col gap-2 overflow-y-auto p-2'
  }
}
