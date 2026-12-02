import { motionStyles } from '@/theme/motion/styles'

/**
 * A toast is a floating bar like the toolbar, on the panel colour with the toolbar's shadow, so a
 * passing notice is as quiet as the rest of the chrome. A warning or an error shows in its icon, and
 * an action is an ordinary button. Forevector: Figma's visual bell (research/figma-overlays.md), 40
 * tall with radius 13, padded 8 around an 11/16 message at weight 550, elevation-100, shown and
 * hidden at once.
 */
const toastTheme = {
  slots: {
    root: 'flex min-h-10 max-w-md items-center rounded-[0.8125rem] bg-panel text-2xs text-surface shadow-(--fv-toast-shadow) data-[swipe=cancel]:translate-y-0 data-[swipe=cancel]:transition-transform data-[swipe=move]:translate-y-[var(--reka-toast-swipe-move-y)]',
    icon: 'ms-2 size-3.5 shrink-0',
    content: 'min-w-0 flex-1 p-2',
    message: 'leading-4 font-[550] select-text',
    count: 'ms-1.5 text-muted tabular-nums',
    progress: 'mt-1.5',
    action: 'shrink-0',
    controls: 'flex shrink-0 items-center'
  },
  variants: {
    // Buttons bring their own padding, so a toast that ends in one keeps a narrow edge there.
    trailing: {
      true: { root: 'gap-1 pe-2 ps-2' },
      false: { root: 'px-2' }
    },
    // Work in progress spins a muted icon, and AppProgress draws the bar; a warning or an error
    // keeps its own colour.
    progress: {
      none: {},
      determinate: { icon: ['text-muted', motionStyles.spinner] },
      indeterminate: { icon: ['text-muted', motionStyles.spinner] }
    }
  },
  defaultVariants: { trailing: false, progress: 'none' as const }
} as const

export default toastTheme
