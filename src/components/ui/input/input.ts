import { tv } from 'tailwind-variants'

import { inputTheme } from '@open-pencil/theme'

/**
 * Forevector: Figma's text field over upstream's (research/figma-overlays.md): color-bg-secondary
 * with a border of its own colour, radius 5, a 1px brand-blue border while focused and no glow,
 * 11px text padded 8 at 32px as at 24px. Later classes win, so these follow upstream's own.
 */
export const figmaInputTheme = {
  ...inputTheme,
  variants: {
    ...inputTheme.variants,
    tone: {
      ...inputTheme.variants.tone,
      default: [
        inputTheme.variants.tone.default,
        'rounded-[0.3125rem] border-transparent bg-panel-field placeholder:text-muted hover:border-border focus:border-panel-focus focus:ring-0'
      ]
    },
    size: { ...inputTheme.variants.size, md: 'h-8 px-2 text-2xs' }
  }
}

export interface InputUI {
  base?: string
}

export function useInputUI(options?: {
  tone?: keyof typeof inputTheme.variants.tone
  size?: keyof typeof inputTheme.variants.size
  state?: keyof typeof inputTheme.variants.state
  ui?: InputUI
}) {
  const input = tv(figmaInputTheme)
  return {
    base: input({
      tone: options?.tone,
      size: options?.size,
      state: options?.state,
      class: options?.ui?.base
    })
  }
}
