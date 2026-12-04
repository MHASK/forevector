import { motionStyles } from '@/theme/motion/styles'

/**
 * A toast. A warning or an error shows in its icon, and an action is an ordinary button.
 * Forevector: Aura's toast (`.aura-toast[data-styled]`, toast.css:156): 356 wide, padded 16, 8
 * between its parts, a 1px line in its own border colour, radius 8, its own ground and text,
 * 0 4px 12px #0000001a of shadow, 13px text; the 16px icon sits 2 down, the message is weight 500
 * at 1.5 and takes the line beside it, so actions wrap below. Its close button is the 20px circle
 * on its top-start corner (`[data-close-button]`, toast.css:290). Shown and hidden at once.
 */
const toastTheme = {
  slots: {
    root: 'relative flex w-[22.25rem] max-w-full flex-wrap items-start gap-2 rounded-lg border border-(--fv-toast-border) bg-(--fv-toast-bg) p-4 text-[0.8125rem] text-(--fv-toast-text) shadow-(--fv-toast-shadow) data-[swipe=cancel]:translate-y-0 data-[swipe=cancel]:transition-transform data-[swipe=move]:translate-y-[var(--reka-toast-swipe-move-y)]',
    icon: 'mt-0.5 size-4 shrink-0',
    content: 'min-w-0 flex-1 basis-[calc(100%-1.5rem)] pe-2',
    message: 'leading-normal font-medium select-text',
    count: 'ms-1.5 text-(--fv-toast-muted) tabular-nums',
    progress: 'mt-1.5',
    // Aura's toast button (`[data-button]`, toast.css:262): 24 tall, padded 8, radius 4, 12px at
    // weight 500, the toast's text colour as its ground, 4 under the message.
    action:
      'mt-1 h-6 shrink-0 gap-1 rounded border-0 bg-(--fv-toast-text) px-2 text-xs font-medium text-(--fv-toast-bg) hover:bg-(--fv-toast-text) hover:opacity-100',
    controls: 'mt-1 flex shrink-0 items-center',
    close:
      'absolute inset-s-0 top-0 z-1 flex size-5 -translate-y-[35%] items-center justify-center rounded-full border border-(--fv-toast-border) bg-(--fv-toast-bg) p-0 text-(--fv-toast-text) ltr:-translate-x-[35%] rtl:translate-x-[35%] [&_svg]:size-3'
  },
  variants: {
    // Under an icon, the first thing after the message lines up with it, 24 in (toast.css:253).
    lead: {
      none: {},
      action: { action: 'ms-6' },
      controls: { controls: 'ms-6' }
    },
    // Work in progress spins a muted icon, and AppProgress draws the bar; a warning or an error
    // keeps its own colour.
    progress: {
      none: {},
      determinate: { icon: ['text-muted', motionStyles.spinner] },
      indeterminate: { icon: ['text-muted', motionStyles.spinner] }
    }
  },
  defaultVariants: { lead: 'none' as const, progress: 'none' as const }
} as const

export default toastTheme
