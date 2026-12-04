import { focusStyles } from '@open-pencil/theme'

/**
 * Forevector: the composer's model picker as Aura's (aura-shell `ui/model-picker.tsx`; values from
 * `visual-refinements.css:75-275`, `model-menu.css`, `patterns.css:109-129`):
 *
 * - `.ui-model-trigger`: a ghost sm button, its parts 6 apart, the name cut short, the effort 12px
 *   muted, the chevron 12 muted.
 * - `.ui-model-menu`: 352 wide (never past the window less 16), at most min(448, 100dvh − 120)
 *   tall, padded 4 on `--ui-muted`, radius 8; in it `.ui-model-menu-surface` padded 4 on
 *   `--ui-popover`, radius 6, ringed by a 1px border. The list scrolls on its own between the
 *   search and the turn's settings, never shorter than 64.
 * - `.ui-model-search`: padded 2 8 8 over a hairline, 4 above the list, its 14 icon and input 8
 *   apart, the input 14/20.
 * - `.ui-model-option`: at least 32 tall, 4 apart, padded 6 12 6 4, radius 6, its grip 12 muted,
 *   the name and its 12px muted note 8 apart, the check 14 in the text colour, the chord 12 muted.
 * - `.ui-model-add`: as an option padded 6 12 6 8, 12 apart, muted.
 * - The separator 8 above, 4 below. `.ui-model-footer`: padded 8 8 4, 12px muted, Edit a 24-tall
 *   row padded 2 4 with a 12 icon, the chord in a key cap (1 6, bordered, radius 4, popover).
 * - `.ui-model-manager`: 480 wide; its list scrolls past 360, rows padded 10 4, 12 apart, 14px,
 *   the provider 12px muted 2 under the name.
 */
export default {
  slots: {
    trigger: 'max-w-full min-w-0 gap-1.5',
    triggerName: 'min-w-0 truncate',
    triggerEffort: 'shrink-0 text-xs text-muted',
    triggerChevron: 'size-3 shrink-0 text-muted',
    content: [
      'z-50 flex w-88 max-w-[calc(100vw-1rem)] max-h-[min(28rem,calc(100dvh-7.5rem))] flex-col overflow-hidden rounded-lg bg-muted-fill p-1 text-sm leading-5 text-surface',
      'shadow-(--menu-shadow) outline-none'
    ],
    surface: 'flex min-h-0 flex-col overflow-hidden rounded-md bg-card p-1 ring-1 ring-border',
    search:
      'mb-1 flex shrink-0 items-center gap-2 border-b border-border px-2 pt-0.5 pb-2 text-muted [&>svg]:size-3.5 [&>svg]:shrink-0',
    searchInput:
      'min-w-0 flex-1 border-0 bg-transparent text-sm leading-5 text-surface outline-none placeholder:text-muted',
    options: 'min-h-16 flex-[0_1_auto] overflow-y-auto overscroll-contain',
    option: [
      'mt-1 flex min-h-8 cursor-default items-center gap-2 rounded-md py-1.5 ps-1 pe-3 text-sm leading-5 outline-none select-none',
      'data-[disabled]:pointer-events-none data-[disabled]:opacity-50 data-[highlighted]:bg-hover data-[dragging]:opacity-50'
    ],
    grip: 'size-3 shrink-0 cursor-grab text-muted',
    gripSpacer: 'w-3 shrink-0',
    name: 'flex min-w-0 flex-1 items-center gap-2 whitespace-nowrap',
    nameText: 'min-w-0 truncate',
    note: 'shrink-0 text-xs text-muted',
    end: 'ms-auto shrink-0 text-xs text-muted [direction:ltr] [unicode-bidi:isolate]',
    check: 'ms-auto size-3.5 shrink-0 text-surface',
    empty: 'px-2 py-3 text-sm text-muted',
    add: [
      'mt-1 flex min-h-8 cursor-default items-center gap-3 rounded-md py-1.5 ps-2 pe-3 text-sm leading-5 text-muted outline-none select-none',
      'data-[highlighted]:bg-hover [&>svg]:size-4 [&>svg]:shrink-0 [&>svg:last-child]:size-3.5'
    ],
    addLabel: 'flex-1',
    separator: '-mx-1 mt-2 mb-1 h-px shrink-0 bg-border',
    subTrigger: [
      'flex min-h-8 cursor-default items-center gap-2 rounded px-2 py-1 text-sm leading-5 outline-none select-none',
      'data-[highlighted]:bg-hover data-[state=open]:bg-hover'
    ],
    subValue: 'ms-auto text-muted',
    subContent:
      'z-50 flex min-w-36 flex-col rounded-lg border border-border bg-(--fv-menu-bg) p-1 text-sm leading-5 text-surface shadow-(--menu-shadow)',
    subItem: [
      'flex min-h-7 cursor-default items-center justify-between gap-6 rounded px-2 py-1 outline-none select-none',
      'data-[highlighted]:bg-hover [&>svg]:size-3.5'
    ],
    footer:
      'flex shrink-0 items-center justify-between gap-1.5 px-2 pt-2 pb-1 text-xs leading-4 text-muted',
    footerItem: [
      'flex min-h-6 cursor-default items-center gap-1 rounded px-1 py-0.5 text-xs text-muted outline-none select-none',
      'data-[highlighted]:bg-hover data-[highlighted]:text-surface [&>svg]:size-3'
    ],
    footerHint: 'flex items-center gap-1.5',
    kbd: 'rounded border border-border bg-card px-1.5 py-px font-[inherit] [direction:ltr]',
    managerList: 'max-h-90 overflow-auto',
    managerRow: ['flex cursor-pointer items-center gap-3 px-1 py-2.5 text-sm', focusStyles.ring],
    managerProvider: 'mt-0.5 block text-xs text-muted'
  }
} as const
