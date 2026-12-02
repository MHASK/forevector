import { focusStyles } from '@open-pencil/theme'

/**
 * Forevector: the tabs across the top of the right panel as Figma UI3's (research/figma-design-panel.md
 * at the Forevector root). A 32px row over a 1px #444 line, its tabs 24px pills 4 apart from 8 in:
 * the shown one on color-bg-secondary at weight 550, the others secondary at 450; the zoom menu at
 * the row's end. Slots keep upstream's names so PropertiesPanel takes this in place of its theme.
 */
export default {
  slots: {
    list: '@container/tabs flex h-[2.0625rem] shrink-0 items-start gap-1 overflow-x-clip border-b border-border ps-2 pe-2',
    trigger: [
      'flex h-6 shrink-0 items-center gap-1 rounded-[0.3125rem] px-2 text-2xs leading-4 font-[450] text-muted hover:text-surface data-[state=active]:bg-hover data-[state=active]:font-[550] data-[state=active]:text-surface',
      focusStyles.ring
    ],
    icon: 'size-3 shrink-0',
    label: 'sr-only @[15rem]/tabs:not-sr-only'
  }
} as const
