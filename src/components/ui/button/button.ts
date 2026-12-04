import { twMerge } from 'tailwind-merge'
import { tv } from 'tailwind-variants'
import type { InjectionKey } from 'vue'

import { buttonTheme, focusStyles } from '@open-pencil/theme'

const button = tv({
  base: 'inline-flex items-center justify-center transition-colors select-none',
  variants: {
    tone: {
      ghost: 'bg-transparent text-muted hover:bg-hover hover:text-surface',
      accent: 'bg-accent text-on-accent hover:bg-accent/90',
      panel: 'bg-panel/70 text-surface backdrop-blur-xl',
      panelAccent: 'border-accent/20 bg-panel/70 text-primary backdrop-blur-xl'
    },
    shape: {
      square: 'rounded',
      rounded: 'rounded-md',
      pill: 'rounded-full'
    },
    size: {
      sm: 'h-7 px-2 text-xs',
      md: 'h-8 px-3 text-xs',
      icon: 'size-8',
      iconSm: 'size-7'
    },
    bordered: {
      true: 'border border-white/10',
      false: ''
    }
  },
  compoundVariants: [
    { tone: 'accent', size: 'icon', class: 'px-0' },
    { tone: 'ghost', size: 'icon', class: 'px-0' },
    { tone: 'panel', size: 'icon', class: 'shadow-md' },
    { tone: 'panel', size: 'iconSm', class: 'shadow-sm' },
    { tone: 'panelAccent', size: 'icon', class: 'shadow-md' },
    { tone: 'panel', bordered: true, class: 'border border-white/10' },
    { tone: 'panelAccent', bordered: true, class: 'border' }
  ],
  defaultVariants: {
    tone: 'ghost',
    shape: 'rounded',
    size: 'sm',
    bordered: false
  }
})

export function useButtonUI(options?: {
  tone?: 'ghost' | 'accent' | 'panel' | 'panelAccent'
  shape?: 'square' | 'rounded' | 'pill'
  size?: 'sm' | 'md' | 'icon' | 'iconSm'
  bordered?: boolean
  ui?: {
    base?: string
  }
}) {
  return {
    base: twMerge(button(options), options?.ui?.base)
  }
}

/**
 * Forevector: Aura's button, ported from `.ui-button*` and `.ui-control-*` in aura-shell's
 * `components/ui/interface.css`. Every button: a 1px transparent edge, radius 6, 8 between icon and
 * label, 16px icons, 14px text at weight 450, background and edge easing over 150ms, half opacity
 * while disabled, and a 1px ring outline 2 clear while focused. Sizes are `.ui-control-xs` (24 tall,
 * padded 8, 12px, gap 6, radius 4), `-sm` (28, padded 10, 12px, gap 6), `-md` (32, padded 12) and
 * `-lg` (44, padded 32, radius 8). Variants map onto Aura's: a solid main or neutral action is
 * `.ui-button-primary` (`--ui-primary`, 90% under the pointer); soft and subtle are
 * `-secondary` (`--ui-muted`); outline is `-outline` (an `--ui-input` edge); ghost is `-ghost`;
 * link is `-link` (`--ui-link`, underlined 4 below under the pointer); a solid error is `-danger`
 * (`--ui-red` with the ground's ink). Error's other variants keep Aura's shapes in red text.
 */
const auraButtonTheme = {
  ...buttonTheme,
  slots: {
    base: [
      'inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 border border-transparent font-[450] whitespace-nowrap select-none transition-[background-color,border-color] duration-150 motion-reduce:transition-none [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0',
      focusStyles.ring,
      'disabled:cursor-not-allowed disabled:opacity-50'
    ],
    icon: 'size-4 shrink-0'
  },
  variants: {
    ...buttonTheme.variants,
    size: {
      xs: { base: 'h-6 gap-1.5 px-2 text-xs' },
      sm: { base: 'h-7 gap-1.5 px-2.5 text-xs' },
      md: { base: 'h-8 px-3 text-sm' },
      lg: { base: 'h-11 px-8 text-sm' }
    }
  },
  compoundVariants: [
    { size: 'xs', shape: 'rounded', class: { base: 'rounded' } } as const,
    { size: 'lg', shape: 'rounded', class: { base: 'rounded-lg' } } as const,
    {
      color: 'neutral',
      variant: 'solid',
      class: { base: 'bg-button-primary text-on-button-primary hover:opacity-90' }
    } as const,
    {
      color: 'neutral',
      variant: 'soft',
      class: { base: 'bg-panel text-surface hover:bg-hover' }
    } as const,
    {
      color: 'neutral',
      variant: 'subtle',
      class: { base: 'bg-panel text-surface hover:bg-hover' }
    } as const,
    {
      color: 'neutral',
      variant: 'outline',
      class: { base: 'border-input-border bg-transparent text-surface hover:bg-hover' }
    } as const,
    {
      color: 'neutral',
      variant: 'ghost',
      class: { base: 'bg-transparent text-surface hover:bg-hover' }
    } as const,
    {
      color: 'neutral',
      variant: 'link',
      class: { base: 'bg-transparent text-(--fv-link) underline-offset-4 hover:underline' }
    } as const,
    {
      color: 'primary',
      variant: 'solid',
      class: { base: 'bg-button-primary text-on-button-primary hover:opacity-90' }
    } as const,
    {
      color: 'primary',
      variant: 'soft',
      class: { base: 'bg-panel text-surface hover:bg-hover' }
    } as const,
    {
      color: 'primary',
      variant: 'subtle',
      class: { base: 'bg-panel text-surface hover:bg-hover' }
    } as const,
    {
      color: 'primary',
      variant: 'outline',
      class: { base: 'border-input-border bg-transparent text-surface hover:bg-hover' }
    } as const,
    {
      color: 'primary',
      variant: 'ghost',
      class: { base: 'bg-transparent text-surface hover:bg-hover' }
    } as const,
    {
      color: 'primary',
      variant: 'link',
      class: { base: 'bg-transparent text-(--fv-link) underline-offset-4 hover:underline' }
    } as const,
    {
      color: 'error',
      variant: 'solid',
      class: { base: 'bg-error text-canvas' }
    } as const,
    {
      color: 'error',
      variant: 'outline',
      class: { base: 'border-input-border bg-transparent text-error hover:bg-hover' }
    } as const,
    {
      color: 'error',
      variant: 'soft',
      class: { base: 'bg-panel text-error hover:bg-hover' }
    } as const,
    {
      color: 'error',
      variant: 'subtle',
      class: { base: 'bg-panel text-error hover:bg-hover' }
    } as const,
    {
      color: 'error',
      variant: 'ghost',
      class: { base: 'bg-transparent text-error hover:bg-hover' }
    } as const,
    {
      color: 'error',
      variant: 'link',
      class: { base: 'bg-transparent text-error underline-offset-4 hover:underline' }
    } as const
  ]
}

const appButton = tv(auraButtonTheme)

export type AppButtonColor = 'neutral' | 'primary' | 'error'
export type AppButtonVariant = 'solid' | 'outline' | 'soft' | 'subtle' | 'ghost' | 'link'
export type AppButtonSize = 'xs' | 'sm' | 'md' | 'lg'
export type AppButtonShape = 'square' | 'rounded' | 'pill'

/**
 * Forevector: the size a button takes when it names none. Dialogs set Aura's 32px (`md`), so their
 * footers line up as Aura's do without each dialog naming it.
 */
export const appButtonSizeKey: InjectionKey<AppButtonSize> = Symbol('app-button-size')

/**
 * Forevector: the variant a button takes when it names none. A dialog's footer sets `outline`, so
 * its Cancel and other plain actions are outlined as Aura's dialog actions are.
 */
export const appButtonVariantKey: InjectionKey<AppButtonVariant> = Symbol('app-button-variant')

export function useAppButtonUI(options?: {
  color?: AppButtonColor
  variant?: AppButtonVariant
  size?: AppButtonSize
  shape?: AppButtonShape
  ui?: { base?: string; icon?: string }
}) {
  const styles = appButton(options)
  return {
    base: styles.base({ class: options?.ui?.base }),
    icon: styles.icon({ class: options?.ui?.icon })
  }
}
