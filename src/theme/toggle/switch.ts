import { focusStyles } from '@open-pencil/theme'

/**
 * Forevector: Aura's switch (`.ui-switch`): a borderless track padded 2, the field hairline's colour
 * while off and the text colour while on, its thumb the switch-thumb colour (`--ui-switch-thumb`),
 * sliding over 150ms. 32×16 with a 12px thumb small, 40×20 with a 16px thumb at its base size.
 */
const switchTheme = {
  slots: {
    root: [
      'relative inline-flex shrink-0 cursor-pointer items-center rounded-full bg-input-border p-0.5 transition-colors data-[state=checked]:bg-surface data-[disabled]:cursor-not-allowed data-[disabled]:opacity-50 motion-reduce:transition-none',
      focusStyles.ring
    ],
    thumb:
      'pointer-events-none block rounded-full bg-(--fv-switch-thumb) transition-transform motion-reduce:transition-none'
  },
  variants: {
    size: {
      sm: {
        root: 'h-4 w-8',
        thumb: 'size-3 data-[state=checked]:translate-x-4 rtl:data-[state=checked]:-translate-x-4'
      },
      md: {
        root: 'h-5 w-10',
        thumb: 'size-4 data-[state=checked]:translate-x-5 rtl:data-[state=checked]:-translate-x-5'
      }
    },
    state: {
      idle: {},
      mixed: {
        root: 'bg-surface/40',
        thumb: 'translate-x-2 rtl:-translate-x-2'
      }
    }
  },
  defaultVariants: {
    size: 'sm' as const,
    state: 'idle' as const
  }
}

export type SwitchTheme = typeof switchTheme
export default switchTheme
