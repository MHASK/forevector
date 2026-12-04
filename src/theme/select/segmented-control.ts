import { focusStyles } from '@open-pencil/theme'

/**
 * Forevector: the measured segmented control. A 24px track of the toggle wash with radius 7 and
 * 1px inside it; segments are 22 tall with radius 6 and split the track evenly. The chosen segment
 * stands up: the toggle fill under the toggle shadow, its label gray-1 at weight 465 drawn 0.007em
 * tight; the others have no fill and gray-3 labels. Labels are 12px, icons 14px.
 */
const segmentedControlTheme = {
  slots: {
    root: 'inline-flex items-stretch rounded-[0.4375rem] bg-toggle p-px',
    item: [
      'flex min-w-max flex-1 basis-0 cursor-pointer items-center justify-center gap-1.5 rounded-md text-gray-3 transition-colors hover:text-gray-1 data-[state=on]:bg-toggle-on data-[state=on]:font-caption data-[state=on]:tracking-[-0.007em] data-[state=on]:text-gray-1 data-[state=on]:shadow-(--fv-shadow-toggle) disabled:cursor-not-allowed disabled:opacity-60 motion-reduce:transition-none [&_svg]:size-3.5 [&_svg]:shrink-0',
      focusStyles.ringInset
    ]
  },
  variants: {
    size: {
      sm: { item: 'h-5.5 px-2 text-xs' },
      md: { item: 'h-6.5 px-2.5 text-xs' },
      touch: { item: 'h-10 min-w-10 px-2 text-xs' }
    }
  },
  defaultVariants: {
    size: 'sm' as const
  }
}

export type SegmentedControlTheme = typeof segmentedControlTheme
export default segmentedControlTheme
