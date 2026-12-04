import selectTheme from './select'

const appSelectTheme = {
  slots: {
    ...selectTheme.slots,
    trigger: [selectTheme.slots.trigger, 'w-full min-w-0']
  },
  variants: {
    ...selectTheme.variants,
    /**
     * The control scale in `theme/control.ts`, with the padding and text of an input that size.
     * Forevector: Aura's select trigger (`.ui-select-trigger`) is 32 tall, padded 4 12, 14px text,
     * radius 6, its 14px chevron 8 after the value; dialogs and Settings give it (`appSelectSizeKey`).
     * At 28 and below it takes 12px text, the 24px one the measured panel's 12/16.
     */
    // Forevector: every size keeps the measured trigger's 20px chevron cell at its end; the 24px
    // one is the panel's, 12/16.
    size: {
      xs: { trigger: 'h-6 ps-1.5 pe-0 text-xs' },
      sm: { trigger: 'h-7 rounded-md ps-2.5 pe-0.5 text-xs' },
      md: { trigger: 'h-8 rounded-md ps-3 pe-1 py-1 text-sm' },
      lg: { trigger: 'h-9 rounded-md ps-3 pe-1 py-1 text-sm' }
    }
  },
  defaultVariants: { ...selectTheme.defaultVariants, size: 'xs' as const }
}

export type AppSelectTheme = typeof appSelectTheme
export default appSelectTheme
