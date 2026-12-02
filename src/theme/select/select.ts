import { panelFieldBase } from '@open-pencil/theme'

import { floatingSurface } from '../overlay'

/**
 * Every select list shares one row anatomy: a fixed check gutter, so labels never shift between
 * checked and unchecked rows, and group headings that line up with the labels below them.
 * Forevector: Figma's listbox, a menu panel (`data-surface="menu"`, figma-ui3.css) padded 8 at
 * top and bottom; rows 24 tall inset 8 with radius 5, the white check in a 24px column before the
 * label, the highlighted row in the brand blue; it opens at once (research/figma-overlays.md).
 */
export default {
  slots: {
    trigger: [panelFieldBase, 'flex items-center justify-between text-2xs'],
    value: 'min-w-0 flex-1 truncate text-start',
    chevron: 'ms-1 size-3 shrink-0 text-muted',
    content: ['z-[110] overflow-hidden text-2xs leading-4', floatingSurface],
    viewport: '',
    scrollButton: 'flex h-5 cursor-default items-center justify-center text-muted',
    item: 'relative mx-2 flex h-6 cursor-default items-center gap-2 rounded-[0.3125rem] pe-2 ps-6 text-surface outline-none select-none data-[disabled]:pointer-events-none data-[highlighted]:bg-hover data-[disabled]:opacity-50',
    indicator:
      'absolute inset-y-0 inset-s-0 inline-flex w-6 items-center justify-center text-surface',
    label: 'mx-2 flex h-6 items-center pe-2 ps-6 text-2xs text-muted',
    separator: 'my-2 h-px bg-border'
  },
  variants: {
    /**
     * `over` lays the list on its trigger with the chosen row's label on the trigger's label, for
     * triggers that show the value; Reka sizes and clamps it to the window. `below` drops it under
     * triggers that show an icon or a mode.
     */
    placement: {
      over: { content: '' },
      below: {
        content:
          'max-h-[min(var(--reka-select-content-available-height),20rem)] min-w-[var(--reka-select-trigger-width)]'
      }
    },
    padding: {
      none: { content: '' },
      sm: { content: 'py-1' },
      md: { content: 'py-2' }
    }
  },
  defaultVariants: {
    placement: 'below' as const,
    padding: 'md' as const
  }
}
