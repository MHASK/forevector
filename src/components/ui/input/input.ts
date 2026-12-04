import { tv } from 'tailwind-variants'
import type { InjectionKey } from 'vue'

import { inputTheme } from '@open-pencil/theme'

/**
 * Forevector: Aura's text field, ported from `.ui-input` in aura-shell's interface.css, over
 * upstream's: a transparent well in a 1px `--ui-input` edge, radius 6, 14/20 text padded 12 at 32
 * tall (`.ui-input-small`: 12px at 28); focus turns the edge to `--ui-ring` with 1px of it outside;
 * an invalid field's edge is `--ui-red`; placeholders are muted. Later classes win, so these follow
 * upstream's own.
 */
export const auraInputTheme = {
  ...inputTheme,
  variants: {
    ...inputTheme.variants,
    tone: {
      ...inputTheme.variants.tone,
      default: [
        inputTheme.variants.tone.default,
        'rounded-md border-input-border bg-transparent placeholder:text-muted hover:border-input-border focus:border-ring focus:ring-1 focus:ring-ring disabled:opacity-50'
      ]
    },
    // Forevector: Aura's field (`.ui-input`, interface.css:303) is 32 tall, padded 12, 14/20; its
    // small one (`.ui-input-small`) only drops to 28 and 12px. The 24px one is the editor's own.
    size: {
      xs: 'h-6 px-2 text-xs',
      sm: 'h-7 px-3 text-xs',
      md: 'h-8 px-3 text-sm',
      lg: 'h-9 px-3 text-sm'
    }
  }
}

/**
 * Forevector: the size a text field takes when it names none. Dialogs set Aura's 32px (`md`), the
 * size of `.ui-input` beside their 32px buttons.
 */
export const appInputSizeKey: InjectionKey<'xs' | 'sm' | 'md' | 'lg'> = Symbol('app-input-size')

export interface InputUI {
  base?: string
}

export function useInputUI(options?: {
  tone?: keyof typeof inputTheme.variants.tone
  size?: keyof typeof inputTheme.variants.size
  state?: keyof typeof inputTheme.variants.state
  ui?: InputUI
}) {
  const input = tv(auraInputTheme)
  return {
    base: input({
      tone: options?.tone,
      size: options?.size,
      state: options?.state,
      class: options?.ui?.base
    })
  }
}
