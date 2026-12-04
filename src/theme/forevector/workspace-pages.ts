import { focusStyles } from '@open-pencil/theme'

/**
 * Forevector: the content of a workspace's pages (Members, Groups, General, Sign-in, Invite links,
 * Audit log), set in the Settings window's Aura page (`settings-aura.ts`): lists as one bordered
 * block (radius 8) with a hairline between 14px rows padded 12 16, the second line 13px muted,
 * controls 8 apart, and the destructive actions in a block of their own on the error edge.
 */
export default {
  slots: {
    stack: 'flex w-full flex-col gap-3',
    inline: 'flex w-full min-w-0 items-center gap-2',
    grow: 'min-w-0 flex-1',
    note: 'text-[0.8125rem] leading-normal text-muted',
    sent: 'flex flex-col items-start gap-2',

    list: 'flex w-full flex-col divide-y divide-border overflow-hidden rounded-lg border border-border',
    row: 'flex min-h-14 items-center gap-3 px-4 py-3',
    icon: 'flex size-6 shrink-0 items-center justify-center rounded-full bg-panel-field text-muted [&>svg]:size-3.5',
    person: 'flex min-w-0 flex-1 flex-col gap-0.5',
    name: 'truncate text-sm text-surface',
    you: 'ms-1.5 text-[0.8125rem] text-muted',
    detail: 'truncate text-[0.8125rem] text-muted',
    role: 'shrink-0 text-[0.8125rem] text-muted',
    roleSelect: 'w-32 shrink-0',
    /** A role in a menu, with what it lets someone do on a second line. */
    roleItem: 'h-auto max-w-80 py-1',
    picker: 'w-48 shrink-0',

    // Groups: the list of groups beside the open one.
    columns:
      'grid w-full grid-cols-[minmax(0,14rem)_minmax(0,1fr)] gap-6 max-[43.75rem]:grid-cols-1',
    groups: 'flex flex-col gap-1',
    group: [
      'flex h-8 w-full cursor-pointer items-center gap-2 rounded-md px-2 text-start text-sm text-sidebar-muted hover:bg-hover',
      'data-[active=true]:bg-hover data-[active=true]:text-sidebar-fg',
      focusStyles.ring
    ],
    groupCount: 'text-xs text-muted tabular-nums',

    danger:
      'flex w-full flex-col divide-y divide-error-border overflow-hidden rounded-lg border border-error-border',
    dangerRow: 'flex items-center gap-4 px-4 py-4'
  }
} as const
