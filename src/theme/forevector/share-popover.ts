import { panelFieldBase } from '@open-pencil/theme'

/**
 * Forevector: the parts of Share's popover, as the measured reference draws them (panel-spec § 18a).
 * The access field is the large elevated control, 32 tall, radius 7.5, its 15px icon centred in a
 * 32px cell at its start, its text 30 in and its caret in a 20px cell at its end, 12px in gray-1.
 * Its menu opens over it at its width, rows lit by an inset blue pill (radius 7.5, 4 in from each
 * side), the check 12 in and the text 30 in. Copy link is the high-contrast button 12 below it, 32
 * tall, its word 12/12 at weight 500, padded 8; dimmed it takes gray-2 with gray-3 text. The
 * footnote follows 10 below in gray-2 at 12/16, and its actions are plain words that brighten to
 * gray-1 under the pointer. Other buttons are the elevated control at the same 32. A copied link
 * is confirmed by a notice 24 above the window's bottom, centred: 40 tall, padded 16, 12px, on the
 * translucent popup grey blurred 12, radius 12.5, a half-pixel popup outline and the popup's shadow.
 */
export default {
  slots: {
    trigger:
      "relative h-8 rounded-[0.46875rem] ps-[1.875rem] pe-0 py-0 text-xs font-normal text-gray-1 [font-feature-settings:'case']",
    field: [
      panelFieldBase,
      "relative flex h-8 w-full items-center rounded-[0.46875rem] ps-[1.875rem] pe-2 text-xs text-gray-1 [font-feature-settings:'case']"
    ],
    fieldText: 'min-w-0 flex-1 truncate',
    fieldIcon:
      'pointer-events-none absolute inset-y-0 inset-s-0 flex w-8 items-center justify-center text-control-icon [&_svg]:size-[0.9375rem]',
    item: "relative ps-[1.875rem] data-[highlighted]:bg-transparent before:pointer-events-none before:absolute before:inset-x-1 before:inset-y-0 before:-z-1 before:rounded-[0.46875rem] before:content-[''] data-[highlighted]:before:bg-menu-highlight",
    indicator: 'inset-s-3 w-2.5',
    strong:
      'flex h-8 w-full cursor-pointer items-center justify-center gap-1.5 rounded-md border-0 bg-button-strong px-2 text-xs leading-3 font-medium whitespace-nowrap text-on-button-strong select-none hover:bg-button-strong hover:opacity-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus focus-visible:outline-solid active:bg-button-strong-pressed disabled:cursor-not-allowed disabled:bg-gray-2 disabled:text-gray-3 disabled:opacity-100',
    control:
      'flex h-8 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-md border-0 bg-control px-2 text-xs leading-3 font-medium whitespace-nowrap text-gray-1 shadow-(--fv-shadow-control) select-none hover:bg-control focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-focus focus-visible:outline-solid active:bg-control-pressed disabled:cursor-not-allowed disabled:opacity-50',
    footnote: 'mt-2.5 flex min-w-0 items-center gap-1.5 text-xs leading-4 text-gray-2',
    action:
      'shrink-0 cursor-pointer rounded-sm whitespace-nowrap text-gray-2 hover:text-gray-1 focus-visible:text-gray-1 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus',
    ghost:
      'h-6 gap-1.5 rounded-md border-0 bg-transparent px-2 text-xs leading-3 font-medium text-gray-2 hover:bg-ghost-hover hover:text-gray-1 active:bg-ghost-pressed',
    joinRow: 'mt-3 flex items-center gap-1.5',
    joinField: 'h-8 rounded-[0.46875rem] ps-[1.875rem] pe-3 text-xs',
    input: 'h-8 rounded-[0.46875rem] text-xs',
    notice:
      'pointer-events-none fixed bottom-6 left-1/2 z-[200] flex min-h-10 -translate-x-1/2 items-center rounded-[0.78125rem] bg-popup-translucent px-4 text-xs leading-4 whitespace-nowrap text-gray-1 shadow-[0_0_0_0.5px_var(--color-popup-outline),0_4px_20px_-2px_rgb(0_0_0/0.4)] backdrop-blur-md'
  }
} as const
