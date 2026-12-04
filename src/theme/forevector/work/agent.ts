/**
 * Forevector: the agent pane beside Home's list, Aura's panel on Home value for value
 * (aura-shell `components/home/home-aura-panel.css`): the row, the pane at the width dragged, the
 * slim header on the sidebar colour, the body the chat draws itself in, and the empty state.
 */
export default {
  slots: {
    // `.home-aura-row` (:3-10).
    row: 'flex h-full min-h-0 w-full min-w-0 flex-1 overflow-hidden',
    // `.home-aura-row__body` (:11-16).
    body: 'flex min-h-0 min-w-0 flex-1',
    // `.home-aura-row__pane` (:67-71), sized by `ResizablePane` (resizable.tsx:246-250).
    pane: 'flex min-h-0 shrink-0 flex-col',
    // `.home-aura-panel` (:17-25): its border on the list's side.
    panel: 'flex h-full min-h-0 flex-col border-s border-border bg-canvas text-surface',
    // `.home-aura-panel__header` (:26-37).
    header:
      'flex h-10 min-h-10 items-center gap-1 overflow-hidden border-b border-border bg-panel ps-3 pe-2 whitespace-nowrap',
    // `.home-aura-panel__title` (:38-40).
    title: 'truncate text-[0.8125rem] font-medium',
    // `.home-aura-panel__space` (:41-43).
    space: 'flex-1',
    // `.home-aura-panel__body` (:44-50).
    content: 'flex min-h-0 flex-1 flex-col overflow-hidden',
    // `.home-aura-panel__empty` (:51-62) and its paragraph (:63-66, 280 wide).
    empty:
      'flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center text-[0.8125rem] text-muted',
    emptyText: 'm-0 max-w-70',
    // `PaneResizer` (resizable.tsx:165-190): a 4px band straddling the shared line, clear until
    // hovered, the accent while focused.
    resizer:
      'z-[5] -mx-0.5 w-1 shrink-0 cursor-col-resize bg-transparent hover:bg-border focus-visible:bg-accent focus-visible:outline-none'
  }
}

/**
 * Forevector: a task's agent run, in the Agent run section of its detail: the run's state and
 * step on one line, its summary and changes, and its controls in a row of small buttons.
 */
export const taskAgentTheme = {
  slots: {
    root: 'flex flex-col gap-2 text-sm text-surface',
    fact: 'flex min-w-0 items-center gap-1.5 text-xs text-muted',
    state: 'shrink-0 font-medium text-surface',
    needsYou: 'shrink-0 font-medium text-warning',
    step: 'min-w-0 truncate',
    summary: 'line-clamp-6 text-xs whitespace-pre-wrap text-surface',
    section: 'text-xs font-medium text-muted',
    changes: 'flex flex-wrap gap-1 text-xs text-muted',
    change: 'max-w-48 truncate rounded bg-panel-field px-1.5 py-0.5',
    actions: 'flex flex-wrap items-center gap-1',
    note: 'flex flex-col gap-1.5',
    noteActions: 'flex justify-end gap-1',
    menuIcon: 'size-3.5',
    agentItem: 'flex min-w-0 items-center gap-2',
    agentName: 'truncate',
    menuChevron: 'size-3 opacity-70',
    // Forevector versions: the menu's mode rows, a check's room at the start (Aura's menu check
    // rows), the mode's name and its one line muted under it.
    modeCheck: 'flex size-4 shrink-0 items-center justify-center',
    modeText: 'flex min-w-0 flex-col',
    modeHint: 'text-xs text-muted'
  }
}
