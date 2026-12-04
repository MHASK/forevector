/**
 * Forevector: the measured joined group, such as lock ratio | flip H | flip V or a shadow's
 * X | Y | blur. One elevated control holds the cells: the group carries the shadow, only its outer
 * corners are rounded, and between cells runs a 1.5px seam of three equal bands (dark, darker,
 * light; `--fv-seam-1..3`) that reads as a carved groove. An on cell takes the pressed wash.
 */
export default {
  slots: {
    root: 'flex h-6 min-w-0 items-stretch rounded-md bg-control shadow-(--fv-shadow-control)',
    cell: [
      'relative h-6 w-auto min-w-0 flex-1 basis-0 rounded-none border-0 bg-transparent text-gray-1 shadow-none first:rounded-s-md last:rounded-e-md hover:bg-ghost-hover',
      'not-first:before:pointer-events-none not-first:before:absolute not-first:before:inset-y-0 not-first:before:-inset-s-[0.046875rem] not-first:before:w-[0.09375rem] not-first:before:bg-[linear-gradient(90deg,var(--fv-seam-1)_0_33.4%,var(--fv-seam-2)_33.4%_66.7%,var(--fv-seam-3)_66.7%_100%)]'
    ]
  },
  variants: {
    on: {
      true: { cell: 'bg-control-pressed text-gray-1 hover:bg-control-pressed' },
      false: {}
    }
  },
  defaultVariants: { on: false }
} as const
