import { focusStyles } from '@open-pencil/theme'

import { CHECKERBOARD_BACKGROUND } from '@/theme/paint/checkerboard'

/**
 * Forevector: the measured gradient maker.
 *
 * - The stop bar runs the full field width, 18 tall with radius 2.5, the gradient over the
 *   checkerboard with a 1px gray-5 ring. A press on it adds a stop.
 * - A stop is a 9 x 9 swatch in a small house-shaped frame that points up into the bar from
 *   under it, on a 17 x 20 hit area: the selected stop's frame is white, the others outlined.
 * - Between two stops sits an 8 x 8 diamond, white at 40% with a fine inner ring and a 1px
 *   panel-grey outline; pressing it adds a stop at the middle.
 * - Under the bar: the type select with a mini gradient in its prefix, the options and + buttons,
 *   then a colour row per stop.
 */
export default {
  slots: {
    root: 'flex min-w-0 flex-col gap-2',
    bar: [
      'relative mt-1 mb-3 h-4.5 cursor-copy touch-none rounded-[0.15625rem] select-none',
      CHECKERBOARD_BACKGROUND
    ],
    barFill: [
      'pointer-events-none absolute inset-0 rounded-[inherit]',
      'after:absolute after:inset-0 after:rounded-[inherit] after:shadow-[inset_0_0_0_1px_var(--color-gray-5)]'
    ],
    stop: [
      'absolute top-[calc(100%-0.3125rem)] flex h-5 w-[1.0625rem] -translate-x-1/2 cursor-grab items-start justify-center rounded-sm outline-hidden drop-shadow-[0_1px_1px_rgb(0_0_0/0.35)] data-[dragging]:cursor-grabbing',
      focusStyles.ring
    ],
    stopFrame:
      'relative block h-4 w-[0.8125rem] bg-gray-3 [clip-path:polygon(50%_0,100%_31%,100%_100%,0_100%,0_31%)]',
    stopHollow:
      'absolute inset-px bg-chrome [clip-path:polygon(50%_0,100%_31%,100%_100%,0_100%,0_31%)]',
    stopSwatch: 'absolute inset-s-0.5 bottom-0.5 size-[0.5625rem] rounded-[0.0625rem]',
    midpoint: [
      'absolute top-1 size-2 -translate-x-1/2 -translate-y-1/2 rotate-45 cursor-pointer rounded-[0.0625rem] border-0 bg-white/40 p-0',
      'shadow-[inset_0_0_0_0.0375rem_rgb(255_255_255/0.667),0_0_0_1px_var(--color-chrome)]'
    ],
    controls: 'flex min-w-0 items-center gap-0',
    typePrefix: '-ms-1.5 flex w-6 shrink-0 items-center justify-center self-stretch',
    typeSwatch:
      'size-3 rounded-[0.1875rem] shadow-[inset_0_0_0_0.046875rem_var(--color-swatch-ring)]',
    stopsLabel: 'flex-1 text-xs text-gray-2',
    stopRow: 'flex min-w-0 items-center gap-2',
    position: 'w-14 flex-none',
    hex: 'min-w-0 flex-1 border-none bg-transparent font-sans text-xs text-gray-1 uppercase tabular-nums outline-none',
    options: 'flex w-[11.625rem] flex-col gap-2 p-3',
    optionsHead: 'flex h-6 items-center justify-between text-xs font-medium text-gray-1',
    optionsRow:
      'grid grid-cols-[minmax(0,1fr)_4rem_auto] items-center gap-1 text-xs text-gray-2 [&>span]:truncate'
  },
  variants: {
    selected: {
      true: { stop: 'z-10', stopFrame: 'bg-white [&>span:first-child]:hidden' },
      false: {}
    }
  },
  defaultVariants: { selected: false }
} as const
