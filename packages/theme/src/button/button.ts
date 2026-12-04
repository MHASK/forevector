import { focusStyles } from '#theme/focus/styles'

/**
 * The app's button: a colour, a variant, a size, and a shape. Forevector: the measured buttons. A
 * neutral outline, soft or subtle button is the elevated control (the 6% wash and its four-layer
 * shadow, no border), labels 12px at weight 500 on a 12px line; pressed, it takes the pressed
 * wash, and hovering leaves it as it is. A solid one is the high-contrast button; a ghost one has
 * no fill until hovered.
 */
export const buttonTheme = {
  slots: {
    base: [
      'inline-flex cursor-pointer items-center justify-center gap-1.5 font-medium whitespace-nowrap select-none transition-colors',
      '',
      focusStyles.ring,
      'disabled:cursor-not-allowed disabled:opacity-50'
    ],
    icon: 'size-3.5 shrink-0'
  },
  variants: {
    color: {
      neutral: {},
      primary: {},
      error: {}
    },
    variant: {
      solid: {},
      outline: {},
      soft: {},
      subtle: {},
      ghost: {},
      link: {}
    },
    size: {
      xs: { base: 'h-6 px-2 text-xs leading-3', icon: 'size-3' },
      sm: { base: 'h-7 px-2.5 text-xs leading-3' },
      md: { base: 'h-8 px-3 text-xs' },
      lg: { base: 'h-9 px-3.5 text-sm' }
    },
    shape: {
      square: { base: 'rounded' },
      rounded: { base: 'rounded-md' },
      pill: { base: 'rounded-full' }
    }
  },
  compoundVariants: [
    {
      color: 'neutral',
      variant: 'solid',
      class: {
        base: 'bg-button-strong text-on-button-strong active:bg-button-strong-pressed'
      }
    } as const,
    {
      color: 'neutral',
      variant: 'outline',
      class: {
        base: 'bg-control text-gray-1 shadow-(--fv-shadow-control) active:bg-control-pressed'
      }
    } as const,
    {
      color: 'neutral',
      variant: 'soft',
      class: {
        base: 'bg-control text-gray-1 shadow-(--fv-shadow-control) active:bg-control-pressed'
      }
    } as const,
    {
      color: 'neutral',
      variant: 'subtle',
      class: {
        base: 'bg-control text-gray-2 shadow-(--fv-shadow-control) hover:text-gray-1 active:bg-control-pressed'
      }
    } as const,
    {
      color: 'neutral',
      variant: 'ghost',
      class: {
        base: 'text-gray-2 hover:bg-ghost-hover hover:text-gray-1 active:bg-ghost-pressed'
      }
    } as const,
    {
      color: 'neutral',
      variant: 'link',
      class: { base: 'text-gray-2 hover:text-gray-1 hover:underline' }
    } as const,
    {
      color: 'primary',
      variant: 'solid',
      class: { base: 'bg-primary text-on-primary hover:bg-primary/90' }
    } as const,
    {
      color: 'primary',
      variant: 'outline',
      class: { base: 'border border-primary/50 text-primary hover:bg-primary/10' }
    } as const,
    {
      color: 'primary',
      variant: 'soft',
      class: { base: 'bg-primary/10 text-primary hover:bg-primary/15' }
    } as const,
    {
      color: 'primary',
      variant: 'subtle',
      class: { base: 'border border-primary/25 bg-primary/10 text-primary hover:bg-primary/15' }
    } as const,
    {
      color: 'primary',
      variant: 'ghost',
      class: { base: 'text-primary hover:bg-primary/10' }
    } as const,
    { color: 'primary', variant: 'link', class: { base: 'text-primary hover:underline' } } as const,
    {
      color: 'error',
      variant: 'solid',
      class: { base: 'bg-error text-inverted hover:bg-error/90' }
    } as const,
    {
      color: 'error',
      variant: 'outline',
      class: { base: 'border border-error/50 text-error hover:bg-error/10' }
    } as const,
    {
      color: 'error',
      variant: 'soft',
      class: { base: 'bg-error/10 text-error hover:bg-error/15' }
    } as const,
    {
      color: 'error',
      variant: 'subtle',
      class: { base: 'border border-error/25 bg-error/10 text-error hover:bg-error/15' }
    } as const,
    { color: 'error', variant: 'ghost', class: { base: 'text-error hover:bg-error/10' } } as const,
    { color: 'error', variant: 'link', class: { base: 'text-error hover:underline' } } as const
  ],
  defaultVariants: { color: 'neutral', variant: 'ghost', size: 'sm', shape: 'rounded' } as const
}
