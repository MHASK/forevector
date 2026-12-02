import { twMerge } from 'tailwind-merge'
import { tv } from 'tailwind-variants'
import type { InjectionKey } from 'vue'

import { buttonTheme } from '@open-pencil/theme'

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
 * Forevector: Figma UI3's buttons over upstream's theme (research/figma-overlays.md): 11px text at
 * weight 450; the 24px size padded 8, which every button in a dialog takes; the primary button in
 * the brand blue with white text, turning color-bg-disabled with color-text-ondisabled while it
 * waits; the secondary outlined in the border colour with white text; the destructive one in
 * color-bg-danger. Later classes win, so these follow upstream's own.
 */
const figmaButtonTheme = {
  ...buttonTheme,
  slots: { ...buttonTheme.slots, base: [...buttonTheme.slots.base, 'font-[450]'] },
  variants: {
    ...buttonTheme.variants,
    size: {
      ...buttonTheme.variants.size,
      xs: { base: 'h-6 px-2 text-2xs', icon: 'size-3.5' },
      /** Figma's large button: 32 tall, padded 12, the same 11px label. */
      md: { base: 'h-8 px-3 text-2xs' }
    }
  },
  compoundVariants: [
    ...buttonTheme.compoundVariants,
    {
      color: 'neutral',
      variant: 'outline',
      class: { base: 'border-border text-surface hover:bg-hover' }
    } as const,
    {
      color: 'primary',
      variant: 'solid',
      class: {
        base: 'bg-accent text-on-accent hover:bg-accent/90 disabled:bg-(--fv-bg-disabled) disabled:text-(--fv-text-ondisabled) disabled:opacity-100'
      }
    } as const,
    {
      color: 'error',
      variant: 'solid',
      class: {
        base: 'bg-error-fill text-white hover:bg-error-fill/90 disabled:bg-(--fv-bg-disabled) disabled:text-(--fv-text-ondisabled) disabled:opacity-100'
      }
    } as const
  ]
}

const appButton = tv(figmaButtonTheme)

export type AppButtonColor = 'neutral' | 'primary' | 'error'
export type AppButtonVariant = 'solid' | 'outline' | 'soft' | 'subtle' | 'ghost' | 'link'
export type AppButtonSize = 'xs' | 'sm' | 'md' | 'lg'
export type AppButtonShape = 'square' | 'rounded' | 'pill'

/**
 * Forevector: the size a button takes when it names none. Dialogs set Figma's 24px (`xs`), so their
 * footers and fields line up as Figma's do without each dialog naming it.
 */
export const appButtonSizeKey: InjectionKey<AppButtonSize> = Symbol('app-button-size')

/**
 * Forevector: the variant a button takes when it names none. A dialog's footer sets Figma's
 * secondary button (`outline`), so its Cancel and other plain actions are outlined as Figma's are.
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
