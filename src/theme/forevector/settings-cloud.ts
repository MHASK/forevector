import serversTheme from '@/theme/cloud/servers'

/**
 * Forevector: the Cloud servers on Settings' Account page drawn as Aura's account rows
 * (`AccountOverview.tsx`): open rows split by hairlines with 24px of air, the server's name in 14px
 * at weight 450 with its address and whether Home shows it after it in the muted colour, plain text
 * rather than a chip, who is signed in on the 14px muted line under it, and its buttons at the end.
 * No icon tile, as Aura's rows have none. Below a 32rem page the buttons go under the text.
 */
export default {
  slots: {
    ...serversTheme.slots,
    row: 'flex items-center justify-between gap-6 border-b border-border py-6 @max-[32rem]/settings:flex-col @max-[32rem]/settings:items-start @max-[32rem]/settings:gap-3',
    icon: 'hidden',
    body: 'min-w-0 flex-1',
    titleRow: 'flex min-w-0 items-baseline gap-2',
    title: 'truncate text-sm leading-normal font-[450] text-surface',
    host: 'truncate text-sm text-muted',
    badge: "shrink-0 text-sm text-muted before:me-2 before:content-['·']",
    account: 'mt-2 flex min-w-0 items-center gap-2 text-sm leading-5 text-muted',
    accountText: 'truncate',
    expired: 'mt-2 flex items-center gap-1.5 text-sm leading-5 text-warning',
    trailing: 'flex shrink-0 items-center gap-2',
    // With no server yet, the two ways to add one are open rows too (`settings-action-row.ts`).
    choices: 'flex flex-col'
  }
} as const
