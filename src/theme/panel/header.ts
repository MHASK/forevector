/**
 * Forevector: the selection header in the measured panel's terms: a 40px row over the separator,
 * 12 in from either side, its title 12px at weight 500 in gray-1, its buttons 24px squares with
 * radius 6 and no gap between them.
 */
const panelHeaderTheme = {
  slots: {
    root: 'grid h-10 min-w-0 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-1.5 border-b border-separator px-3 text-gray-1',
    icon: 'flex min-h-3.5 min-w-3.5 items-center justify-center text-gray-2',
    title: 'min-w-0 truncate text-xs font-medium text-gray-1',
    actions:
      'flex min-w-0 items-center justify-end gap-0 [&_[data-slot=icon-button]]:size-6 [&_[data-slot=icon-button]]:rounded-md'
  },
  variants: {
    component: {
      true: {
        icon: 'text-component',
        title: 'text-component'
      },
      false: {}
    }
  },
  defaultVariants: {
    component: false
  }
}

export type PanelHeaderTheme = typeof panelHeaderTheme
export default panelHeaderTheme
