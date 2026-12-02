/**
 * Forevector: Figma UI3's selection header (research/figma-design-panel.md at the Forevector root):
 * a 48px row and its 1px #444 line, 49 in all; the title 13/22 at weight 550 from 16 in; its 24px
 * buttons 4 apart, ending 8 from the edge.
 */
const panelHeaderTheme = {
  slots: {
    root: 'grid h-[3.0625rem] min-w-0 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-1.5 border-b border-border ps-4 pe-2 text-surface',
    icon: 'flex min-h-3.5 min-w-3.5 items-center justify-center text-muted',
    title: 'min-w-0 truncate text-[0.8125rem] leading-[1.375rem] font-[550] text-surface',
    actions:
      'flex min-w-0 items-center justify-end gap-1 [&_[data-slot=icon-button]]:size-6 [&_[data-slot=icon-button]]:rounded-[0.3125rem]'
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
