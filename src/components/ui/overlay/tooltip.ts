import { createGlobalState } from '@vueuse/core'
import { tv } from 'tailwind-variants'
import { shallowRef } from 'vue'

import type { ComponentUI } from '@/components/ui/types'
import { tooltipSurface } from '@/theme/overlay'

const tooltipTheme = {
  slots: {
    // Long text wraps rather than running across the window. Forevector: the measured tooltip,
    // padded 3.5 8 4.5, so one line of 12/16 text stands 24 tall, at most 320 wide.
    content: ['z-50 max-w-80 p-(--fv-space-tooltip) text-xs leading-4 break-words', tooltipSurface]
  }
} as const

export const tooltip = tv(tooltipTheme)

type TooltipUI = ComponentUI<typeof tooltipTheme>

export function useTooltipUI(ui?: TooltipUI) {
  const cls = tooltip()
  return {
    content: cls.content({ class: ui?.content })
  }
}

/** After one tooltip closes, the next opens at once for this long, as the pointer moves along a row. */
export const TOOLTIP_SKIP_DELAY_MS = 300

/** When a tooltip last closed because the pointer or focus moved on, shared by every tooltip. */
export const useTooltipWarmth = createGlobalState(() => shallowRef(Number.NEGATIVE_INFINITY))
