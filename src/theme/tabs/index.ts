import { focusStyles } from '@open-pencil/theme'

/**
 * Forevector: Aura's tabs (`.ui-tabs-list`, `.ui-tabs-trigger`, interface.css:2063): 2 apart, 14px
 * labels padded 6 10 with 6 between icon and label and radius 6, muted until chosen, the chosen
 * one on `--ui-hover` in the text colour; no hover state of their own.
 */
export default {
  slots: {
    root: 'flex min-h-0 min-w-0 flex-1 flex-col data-[orientation=vertical]:flex-row',
    list: 'flex min-w-0 shrink-0 gap-0.5 overflow-x-auto p-2 data-[orientation=vertical]:w-40 data-[orientation=vertical]:flex-col data-[orientation=vertical]:border-e data-[orientation=vertical]:border-border',
    trigger: [
      'flex shrink-0 cursor-pointer items-center gap-1.5 rounded-md px-2.5 py-1.5 text-start text-sm leading-5 text-muted disabled:pointer-events-none disabled:opacity-50 data-[state=active]:bg-hover data-[state=active]:text-surface',
      focusStyles.ring
    ],
    // A group's name above its tabs, styled as the side list's group titles (list/side-list.ts).
    heading: 'px-2.5 pt-3 pb-1 text-xs font-[450] text-muted select-none first:pt-1',
    // Aura's inline icons are 14px.
    icon: 'flex size-3.5 shrink-0 items-center justify-center [&>svg]:size-3.5',
    label: 'min-w-0',
    trailing: 'ms-auto shrink-0',
    content: ['min-h-0 min-w-0 flex-1', focusStyles.ringInset]
  }
} as const
