import { panelFieldBase } from '@open-pencil/theme'

import { floatingMotion, floatingSurface } from '../overlay'

/**
 * Every select list shares one row anatomy: the check sits in a fixed gutter, so labels never
 * shift between checked and unchecked rows, and group headings line up with the labels below them.
 * Forevector: the measured select. The trigger is the elevated control with the value 6 in (24
 * after a prefix icon) and a 20px chevron cell at its end. The list is the measured menu: padded 4
 * above and below, rows 24 tall padded 3.5 20 4.5 8 at 12/16, a 12px check column 4 before the
 * label holding a 10px check, groups parted by a gray-5 line inset 24 and 8 with 6 around it, and
 * the menu blue with white text under the pointer.
 */
export default {
  slots: {
    trigger: [panelFieldBase, 'flex items-center justify-between ps-1.5 pe-0 text-xs'],
    value: 'min-w-0 flex-1 truncate text-start',
    chevron: 'h-4 w-5 shrink-0 text-gray-2',
    content: [
      'z-[110] min-w-24 overflow-hidden text-xs leading-4',
      floatingSurface,
      floatingMotion
    ],
    viewport: '',
    scrollButton: 'flex h-5 cursor-default items-center justify-center text-gray-2',
    item: 'relative flex min-h-6 cursor-default items-center gap-1 pt-[0.21875rem] pb-[0.28125rem] ps-6 pe-5 text-xs leading-4 text-gray-1 outline-none select-none data-[disabled]:pointer-events-none data-[highlighted]:bg-menu-highlight data-[highlighted]:text-on-menu-highlight data-[disabled]:opacity-50',
    indicator:
      'absolute inset-y-0 inset-s-2 inline-flex w-3 items-center justify-center text-gray-1 in-data-[highlighted]:text-on-menu-highlight [&_svg]:size-2.5',
    label: 'flex items-center ps-6 pe-2 pt-1.5 pb-1 text-2xs font-caption text-gray-3',
    separator: 'my-1.5 ms-6 me-2 h-px bg-gray-5'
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
          'max-h-[min(var(--reka-select-content-available-height),20rem)] min-w-[max(6rem,var(--reka-select-trigger-width))]'
      }
    },
    padding: {
      none: { content: '' },
      sm: { content: 'py-1' },
      md: { content: 'py-1' }
    }
  },
  defaultVariants: {
    placement: 'below' as const,
    padding: 'md' as const
  }
}
