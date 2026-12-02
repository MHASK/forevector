/**
 * Forevector: Figma's "Share this file" dialog (research/figma-sharing.md). The dialog's own card
 * is see-through so its parts stack as Figma's do: the share card, then, 8 below, a card of
 * further ways to share. Rows are 36 tall with a 24px icon or avatar at 12 and the label at 44,
 * bleeding 4 past the body's edges; a role is plain text for the owner and a 24px trigger for
 * everyone else.
 */
export default {
  slots: {
    dialog: 'gap-2 overflow-visible rounded-none bg-transparent shadow-none',
    card: 'flex min-h-0 flex-col overflow-hidden rounded-[0.8125rem] bg-panel shadow-(--fv-modal-shadow)',
    headerLink:
      'flex h-6 shrink-0 cursor-pointer items-center gap-1 rounded-[0.3125rem] border-none bg-transparent px-1 text-2xs leading-4 font-[450] text-primary hover:bg-hover',
    invite: 'flex items-center gap-2 pt-2',
    inviteField:
      'flex h-[2.125rem] min-w-0 flex-1 items-center gap-1 rounded-[0.3125rem] border border-transparent bg-panel-field p-1 focus-within:border-panel-focus',
    inviteInput:
      'h-6 min-w-0 flex-1 border-none bg-transparent px-1 text-2xs leading-4 text-surface outline-none placeholder:text-muted',
    heading: 'pt-4 pb-1.5 text-2xs leading-4 font-[550] text-muted',
    list: 'flex flex-col',
    row: '-mx-1 flex h-9 shrink-0 items-center gap-2 rounded-[0.3125rem] ps-3 pe-1',
    linkRow:
      '-mx-1 flex h-9 w-[calc(100%+0.5rem)] shrink-0 cursor-pointer items-center gap-2 rounded-[0.3125rem] border-none bg-transparent ps-3 pe-4 text-start text-2xs text-surface hover:bg-hover disabled:cursor-default disabled:hover:bg-transparent',
    rowIcon: 'flex size-6 shrink-0 items-center justify-center text-surface',
    teamIcon:
      'flex size-6 shrink-0 items-center justify-center rounded-[0.3125rem] bg-panel-field text-2xs font-[550] text-surface',
    rowName: 'min-w-0 flex-1 truncate text-2xs leading-4 text-surface',
    rowRole: 'shrink-0 pe-2 text-2xs leading-4 text-surface',
    roleTrigger:
      'flex h-6 shrink-0 cursor-pointer items-center gap-0.5 rounded-[0.3125rem] border-none bg-transparent ps-2 pe-1 text-2xs leading-4 text-surface outline-none hover:bg-hover focus-visible:ring-1 focus-visible:ring-panel-focus data-[state=open]:bg-hover',
    inviteRole:
      'flex h-6 shrink-0 cursor-pointer items-center gap-0.5 rounded-[0.3125rem] border-none bg-panel ps-2 pe-1 text-2xs leading-4 text-surface outline-none',
    settingsLabel: 'pt-2 pb-2 text-2xs leading-4 font-[500] text-surface',
    help: 'py-2 text-2xs leading-4 text-muted',
    legend: 'pt-2 pb-2 text-2xs leading-4 font-[550] text-muted',
    radios: 'flex flex-col gap-3 pb-2',
    radio: 'flex cursor-pointer items-center gap-2 text-2xs leading-4 text-surface',
    radioMark:
      'size-4 shrink-0 rounded-full border border-muted bg-transparent outline-none focus-visible:ring-1 focus-visible:ring-panel-focus data-[state=checked]:border-[0.3125rem] data-[state=checked]:border-accent',
    back: 'flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-[0.3125rem] border-none bg-transparent text-surface hover:bg-hover',
    actions: 'flex flex-col px-2 py-2',
    action:
      'flex h-9 w-full cursor-pointer items-center gap-2 rounded-[0.3125rem] border-none bg-transparent ps-1 pe-2 text-start text-2xs leading-4 text-surface hover:bg-hover'
  }
} as const
