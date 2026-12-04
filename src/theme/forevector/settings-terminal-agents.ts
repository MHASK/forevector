/**
 * Forevector: Settings > AI's "Connect a terminal agent", in the page's Aura values
 * (`settings-aura.ts`, `settings-ai.ts`): the line saying whether agents reach this window as the
 * sign-in line (14px muted, its button at the end 12 from the words), then one entry per agent as a
 * settings row stacked (24 above and below, a hairline under it; the name 14px at 450, the line
 * under it 14px on 20px muted 8 below, the command 12 below that).
 */
export default {
  slots: {
    status:
      'flex items-center justify-between gap-3 border-b border-border pb-6 text-sm leading-normal text-muted',
    statusText: 'min-w-0',
    entry: 'flex flex-col border-b border-border py-6',
    name: 'text-sm leading-normal font-[450] text-surface',
    note: 'mt-2 text-sm leading-5 text-muted',
    command: 'mt-3',
    warning: 'border-b border-border py-6 text-sm leading-5 text-warning',
    // Forevector: one-click connect, its button at the end of the name row and its result under it.
    head: 'flex items-center justify-between gap-3',
    action: 'mt-3 flex items-center justify-between gap-3 text-sm leading-5 text-muted',
    done: 'mt-2 text-sm leading-5 text-muted',
    failed: 'mt-2 text-sm leading-5 text-error'
  }
} as const
