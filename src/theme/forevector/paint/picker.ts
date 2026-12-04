import { focusStyles } from '@open-pencil/theme'

import { CHECKERBOARD_BACKGROUND } from '@/theme/paint/checkerboard'

/**
 * Forevector: the measured colour picker, 530 x 292 on the panel grey with radius 6.
 *
 * - A 24px tab strip on the root grey with a separator line under it; the active tab is the panel
 *   grey, joined to the body by 1px separator sides and top. Its end holds 24px ghost buttons.
 * - The body, padded 12 with 12 between its columns: on the start side the 232 x 244 saturation
 *   and brightness area, then the 15px alpha and hue strips 10 apart; on the end side, 212 wide,
 *   the Previous and New swatch, a row per colour model, and the value with its format button.
 * - A model row is one elevated group of three 60px fields (inner corners square, the group
 *   carries the shadow, a carved seam between cells), 8 from its 24px copy button, with the
 *   channel letters under it at 10/500 in gray-2; a letter scrubs its channel.
 */
export default {
  slots: {
    root: 'flex w-[33.125rem] max-w-full flex-col overflow-hidden text-gray-1',
    strip:
      'flex h-6 shrink-0 items-stretch bg-root pe-0.5 shadow-[inset_0_-1px_0_var(--color-separator)]',
    tabs: 'flex min-w-0 items-stretch',
    tab: [
      'relative flex h-6 shrink-0 cursor-default items-center gap-1 rounded-t-md border-0 bg-transparent px-2 text-xs font-medium text-gray-2 hover:text-gray-1 [&_svg]:size-3.5',
      focusStyles.ringInset
    ],
    tabActive:
      'bg-chrome text-gray-1 shadow-[inset_1px_0_0_var(--color-separator),inset_-1px_0_0_var(--color-separator),inset_0_1px_0_var(--color-separator)]',
    actions: 'ms-auto flex items-center [&_[data-slot=icon-button]]:size-6',
    body: 'flex gap-3 p-3',
    start: 'flex shrink-0 gap-2.5',
    area: 'relative h-[15.25rem] w-[14.5rem] shrink-0',
    stripTrack: 'relative h-[15.25rem] w-[0.9375rem] shrink-0',
    end: 'flex w-[13.25rem] min-w-0 flex-col gap-1',
    compare: [
      'relative flex h-14 w-full overflow-hidden rounded-[0.3125rem]',
      'after:pointer-events-none after:absolute after:inset-0 after:rounded-[inherit] after:shadow-[inset_0_0_0_1px_var(--color-gray-5)]',
      CHECKERBOARD_BACKGROUND
    ],
    compareHalf: [
      'h-full flex-1 basis-0 border-0 p-0 outline-hidden first:cursor-pointer',
      focusStyles.ringInset
    ],
    compareLabels: 'flex h-4.5 items-center text-3xs font-medium text-gray-2',
    compareLabel: 'flex-1 basis-0 text-center',
    row: 'flex flex-col',
    rowFields: 'flex items-center gap-2',
    group:
      'flex h-6 w-[11.25rem] shrink-0 items-stretch rounded-md bg-control shadow-(--fv-shadow-control)',
    cell: [
      'relative min-w-0 flex-1 basis-0 rounded-none bg-transparent shadow-none first:rounded-s-md last:rounded-e-md',
      'not-first:before:pointer-events-none not-first:before:absolute not-first:before:inset-y-0 not-first:before:-inset-s-[0.046875rem] not-first:before:w-[0.09375rem] not-first:before:bg-[linear-gradient(90deg,var(--fv-seam-1)_0_33.4%,var(--fv-seam-2)_33.4%_66.7%,var(--fv-seam-3)_66.7%_100%)]'
    ],
    cellField: 'px-0.5 text-center',
    cellDisplay: 'justify-center px-0.5',
    letters: 'grid h-4.5 w-[11.25rem] grid-cols-3 text-3xs font-medium text-gray-2',
    letter: 'flex cursor-ew-resize items-center justify-center select-none',
    square: 'size-6 shrink-0 rounded-md',
    value: 'mt-auto flex items-center gap-2',
    valueField: [
      'h-6 w-[11.25rem] min-w-0 shrink-0 rounded-md border-0 bg-control px-1.5 text-center text-xs text-gray-1 tabular-nums shadow-(--fv-shadow-control) outline-hidden selection:bg-focus/40',
      'focus:outline-2 focus:outline-solid focus:outline-ring'
    ],
    note: 'text-3xs leading-4 text-gray-2',
    warning: 'text-3xs leading-4 text-warning'
  }
} as const
