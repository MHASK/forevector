import toastTheme from '@/theme/feedback/toast'

/**
 * The update toasts, on the app's own toast (`feedback/toast.ts`): the same 356 wide
 * ground, padding, border, radius, shadow and corner close button. A title at weight 500 on a 1.5
 * line, then a description in the toast's muted colour on a 1.4 line, kept to two lines under
 * Ready. A download draws a 4px bar 6 under its line. Buttons take a row of their own under the
 * text, 4 down and 8 apart, lined up with the title when a glyph leads it (24 in); the primary one
 * is last.
 */
export default {
  slots: {
    root: toastTheme.slots.root,
    icon: toastTheme.slots.icon,
    spinner: 'text-muted',
    content: [toastTheme.slots.content, 'flex flex-col gap-0.5'],
    title: toastTheme.slots.message,
    description: 'leading-[1.4] whitespace-pre-line text-(--fv-toast-muted) select-text',
    actions: 'mt-1 flex shrink-0 gap-2',
    close: toastTheme.slots.close
  },
  variants: {
    lead: {
      none: {},
      icon: { actions: 'ms-6' }
    },
    clamp: {
      true: { description: 'line-clamp-2' },
      false: {}
    }
  },
  defaultVariants: { lead: 'none' as const, clamp: false }
} as const
