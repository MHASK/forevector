import { focusStyles } from '@open-pencil/theme'

/**
 * Forevector: Settings > AI as Aura's Settings > Agents (aura-shell `settings/AgentsTab.tsx`,
 * `ui/settings-agent-providers.tsx`), its values from `visual-refinements.css:571-648` and
 * `settings-agent-providers.css`:
 *
 * - `.ui-provider-settings`: 24 above the tabs. `.ui-provider-tabs`: one line 40 tall, tabs 24
 *   apart from the start, a hairline under them, scrolling sideways without a bar; a tab is 40 tall,
 *   padded 6 0, its icon and name 8 apart in 14px muted, the open one in the text colour over a 2px
 *   `--ui-link` line.
 * - `.ui-provider-auth`: padded 24 0 36 with a hairline under it; its `h2` 14px at 500, 8 under it.
 * - `.ui-provider-methods`: the method cards 12 apart, each as wide as the others, at least 92
 *   tall, bordered, radius 8, muted, its 24px icon over its name 10 apart; the chosen one on
 *   `--ui-popover` in the text colour with a 16px check 12 from its top and end.
 * - `.ui-provider-login-status`: the sign-in line between 24 above and below, 14px muted, its
 *   Refresh at the end 12 from the words.
 * - `.ui-provider-api-field`: 24 above and below; the field and Save 8 apart, the line under them
 *   12px muted 8 below.
 * - A page-wide section after the tabs keeps 32 above it (`settings-blocks.css:233`).
 */
export default {
  slots: {
    tabs: 'mt-6 mb-8 flex flex-col',
    list: [
      'flex h-10 w-full items-stretch justify-start gap-6 overflow-x-auto overflow-y-hidden border-b border-border',
      '[scrollbar-width:none] [&::-webkit-scrollbar]:hidden'
    ],
    trigger: [
      'flex h-10 flex-none cursor-pointer items-center gap-2 border-b-2 border-transparent bg-transparent px-0 py-1.5 text-sm whitespace-nowrap text-muted',
      'hover:text-surface data-[state=active]:border-accent data-[state=active]:text-surface',
      '[&>svg]:size-4',
      focusStyles.ring
    ],
    auth: 'border-b border-border pt-6 pb-9',
    authTitle: 'm-0 mb-2 text-sm leading-normal font-medium text-surface',
    methods: 'flex gap-3',
    method: [
      'relative flex min-h-23 flex-1 cursor-pointer flex-col items-center justify-center gap-2.5 rounded-lg border border-border bg-transparent text-sm text-muted',
      'aria-pressed:bg-card aria-pressed:text-surface',
      '[&>svg:not([data-check])]:size-6',
      focusStyles.ring
    ],
    methodCheck: 'absolute inset-e-3 top-3 size-4',
    status: 'my-6 flex items-center justify-between gap-3 text-sm leading-normal text-muted',
    statusText: 'min-w-0',
    keyField: 'my-6',
    keyRow: 'flex gap-2',
    keyNote: 'mt-2 text-xs leading-normal text-muted',
    error: 'mt-2 text-xs leading-normal text-error',
    panel: 'pt-6',
    formHead: 'flex flex-col gap-1',
    formTitle: 'm-0 text-sm leading-normal font-medium text-surface',
    formDescription: 'm-0 text-[0.8125rem] leading-normal text-muted',
    empty: 'flex items-center gap-2 py-6 text-sm text-muted'
  }
} as const
