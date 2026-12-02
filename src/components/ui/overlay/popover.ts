import { tv } from 'tailwind-variants'

import type { ComponentUI } from '@/components/ui/types'
import { floatingSurface } from '@/theme/overlay'

const popoverTheme = {
  slots: {
    // Forevector: Figma's floating panels open at once, without a grow-in.
    content: ['z-[100]', floatingSurface],
    header: '',
    body: '',
    footer: ''
  }
} as const

export const popover = tv(popoverTheme)

type PopoverUI = ComponentUI<typeof popoverTheme>

export function usePopoverUI(ui?: PopoverUI) {
  const cls = popover()
  return {
    content: cls.content({ class: ui?.content }),
    header: cls.header({ class: ui?.header }),
    body: cls.body({ class: ui?.body }),
    footer: cls.footer({ class: ui?.footer })
  }
}
