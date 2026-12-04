import { focusStyles } from '@open-pencil/theme'

/** Forevector: a workspace's teams and projects in Home's sidebar, and the dialogs that manage them. */
export default {
  slots: {
    /*
     * Forevector: in Home's sidebar, as Aura's (aura-shell components/ui): rows 2 apart
     * (interface.css:917-923), a nested row 20 in (:961-963), a row's actions 4 from its end on
     * the muted colour with radius 4, shown on hover (:969-978), a team's fold as a 20px ghost
     * button in the sidebar's muted text, Join as a link button at its extra-small size
     * (interface.css:255-268), and an empty group's 12px line (`.ui-navigation-empty`,
     * patterns.css:1239-1243).
     */
    tree: 'flex flex-col gap-0.5',
    row: 'group/row relative flex items-center',
    disclosure:
      'flex size-5 shrink-0 cursor-pointer items-center justify-center rounded text-sidebar-muted hover:bg-hover',
    nested: 'flex flex-col gap-0.5 ps-5',
    rowActions:
      'absolute inset-e-1 flex items-center gap-0.5 rounded bg-panel opacity-0 group-hover/row:opacity-100 group-focus-within/row:opacity-100 has-[[data-state=open]]:opacity-100 pointer-coarse:opacity-100',
    visibility: 'size-3 shrink-0 text-muted',
    join: [
      'flex h-6 shrink-0 cursor-pointer items-center rounded px-2 text-xs text-accent hover:underline hover:underline-offset-4',
      focusStyles.ring
    ],
    empty: 'px-6 pt-1 pb-3 text-xs text-muted',
    stack: 'flex flex-col gap-4',
    /* Forevector: Figma's Move file list (research/figma-sharing.md). */
    moveList: '-mx-2 flex max-h-[18.75rem] flex-col overflow-y-auto',
    moveRow:
      'flex h-8 w-full shrink-0 cursor-pointer items-center gap-2 rounded-md border-none bg-transparent ps-[0.3125rem] pe-2 text-start text-2xs leading-4 text-surface outline-none hover:bg-hover focus-visible:ring-1 focus-visible:ring-ring data-[state=checked]:bg-panel-selected-muted disabled:cursor-default',
    moveIcon: 'flex size-6 shrink-0 items-center justify-center text-surface',
    moveGroup: 'mt-2 flex h-6 shrink-0 items-center ps-2 text-2xs leading-4 text-muted',
    moveTag: 'shrink-0 text-2xs leading-4 text-primary',
    inline: 'flex items-center gap-2',
    section: 'flex flex-col gap-2',
    sectionTitle: 'text-2xs font-medium text-muted',
    note: 'text-2xs text-pretty text-muted',
    list: 'flex flex-col divide-y divide-border rounded border border-border',
    row2: 'flex items-center gap-3 px-3 py-2',
    person: 'flex min-w-0 flex-1 flex-col',
    personName: 'truncate text-xs text-surface',
    personDetail: 'truncate text-2xs text-muted',
    groupIcon:
      'flex size-6 shrink-0 items-center justify-center rounded-full bg-panel-field text-muted',
    roleSelect: 'w-28 shrink-0',
    roleItem: 'h-auto max-w-80 py-1',
    picker: 'min-w-0 flex-1',
    columns: 'grid grid-cols-[minmax(0,12rem)_minmax(0,1fr)] gap-4',
    groupButton: [
      'flex h-7 w-full cursor-pointer items-center gap-2 rounded px-2 text-start text-xs text-muted hover:bg-hover hover:text-surface data-[active=true]:bg-hover data-[active=true]:text-surface',
      focusStyles.ring
    ],
    audit:
      'flex max-h-80 flex-col divide-y divide-border overflow-y-auto rounded border border-border',
    auditRow: 'flex flex-col gap-0.5 px-3 py-2',
    auditAction: 'font-mono text-2xs text-surface',
    auditChange: 'truncate font-mono text-3xs text-muted',
    filters: 'grid grid-cols-2 gap-2'
  }
} as const
