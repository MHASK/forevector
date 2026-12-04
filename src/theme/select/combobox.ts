import { panelFieldBase } from '@open-pencil/theme'

import { floatingMotion, floatingSurface } from '../overlay'

/**
 * Forevector: the measured list: a popup that grows in, an elevated search field, 11px gray-3
 * group titles, and menu rows 24 tall at 12/16 with the check in a 12px column at the start and
 * the menu blue under the pointer.
 */
const appComboboxTheme = {
  slots: {
    trigger: [
      panelFieldBase,
      'flex w-full min-w-0 items-center justify-between aria-invalid:border-error aria-invalid:focus:ring-error/25'
    ],
    value: 'min-w-0 flex-1 truncate text-start text-surface',
    chevron: 'h-4 w-5 shrink-0 text-gray-2',
    content: [
      'z-[110] max-h-72 min-w-[var(--reka-combobox-trigger-width)] overflow-hidden text-sm',
      floatingSurface,
      floatingMotion
    ],
    search:
      'relative mx-2 my-1 flex h-6 items-center rounded-md bg-control shadow-(--fv-shadow-control) focus-within:outline-2 focus-within:outline-solid focus-within:outline-ring',
    input:
      'h-full min-w-0 flex-1 bg-transparent pe-2 ps-7 text-xs text-surface outline-none placeholder:text-muted',
    searchIcon: 'pointer-events-none absolute inset-s-2 size-3 text-muted',
    viewport: 'max-h-64 overflow-y-auto py-1',
    empty: 'px-2 py-4 text-center text-xs text-muted',
    groupLabel: 'bg-popup ps-6 pe-2 pt-1.5 pb-1 text-2xs font-caption text-gray-3',
    item: 'relative flex min-h-6 cursor-pointer items-center gap-1 pt-[0.21875rem] pb-[0.28125rem] ps-6 pe-5 text-xs leading-4 text-gray-1 outline-none select-none data-[disabled]:pointer-events-none data-[highlighted]:bg-menu-highlight data-[highlighted]:text-on-menu-highlight data-[disabled]:opacity-50',
    indicator:
      'absolute inset-y-0 inset-s-2 inline-flex w-3 items-center justify-center [&_svg]:size-2.5',
    description: 'truncate text-2xs text-gray-3 in-data-[highlighted]:text-on-menu-highlight/80',
    meta: 'shrink-0 rounded bg-accent/10 px-1 py-px text-4xs text-primary'
  },
  variants: {
    /** The control scale in `theme/control.ts`, with the padding and text of an input that size. */
    size: {
      xs: { trigger: 'h-6 ps-1.5 pe-0', value: 'text-xs' },
      sm: { trigger: 'h-7 px-2.5', value: 'text-xs' },
      md: { trigger: 'h-8 px-3', value: 'text-xs' },
      lg: { trigger: 'h-9 px-3', value: 'text-sm' }
    }
  },
  defaultVariants: { size: 'xs' as const }
}

export type AppComboboxTheme = typeof appComboboxTheme
export default appComboboxTheme
