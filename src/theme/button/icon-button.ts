import { focusStyles } from '@open-pencil/theme'

/**
 * Forevector: the measured ghost icon button: no fill, radius 6, its icon in the text around it
 * (gray-2, gray-1 under the pointer), the ghost wash under the pointer and the pressed wash while
 * pressed or open. An on toggle stands up as a selected segment does: the toggle fill and shadow.
 */
export default {
  // A button that opens a menu or popover reads as open while it is (`aria-expanded`); its
  // trigger's own `data-state` is replaced by the button's on and off.
  base: [
    'flex cursor-pointer items-center justify-center bg-transparent text-gray-2 hover:bg-ghost-hover hover:text-gray-1 active:bg-ghost-pressed aria-expanded:bg-ghost-pressed aria-expanded:text-gray-1',
    focusStyles.ring
  ],
  variants: {
    size: {
      xs: 'h-6 w-6 rounded-md border border-transparent text-sm leading-none',
      sm: 'h-7 w-7 rounded-md border border-transparent text-sm leading-none',
      md: 'h-8 w-8 rounded-md border border-transparent text-base leading-none',
      lg: 'h-9 w-9 rounded-md border border-transparent text-base leading-none'
    },
    /** A button that opens a menu shows a chevron after its icon and grows to fit it. */
    menu: {
      true: 'w-auto gap-0.5 px-1',
      false: ''
    },
    active: {
      true: 'bg-toggle-on text-gray-1 shadow-(--fv-shadow-toggle) hover:bg-toggle-on'
    },
    disabled: {
      true: 'cursor-not-allowed opacity-50 hover:bg-transparent hover:text-gray-2'
    }
  },
  defaultVariants: {
    size: 'sm' as const,
    menu: false as const,
    active: false as const,
    disabled: false as const
  }
}
