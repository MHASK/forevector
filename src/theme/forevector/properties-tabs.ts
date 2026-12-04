import { focusStyles } from '@open-pencil/theme'

/**
 * Forevector: the tabs across the top of the right panel, as RD drew them on Aura's details panel
 * (`details-panel.css:8-31`, `:43-59`; plans/review-header-states.md): a 40px row over the
 * separator, 6 in from either side, tabs 2 apart; tabs are 28px with radius 6, 6 in (Aura's 8 less 2, so Design, Changes, Reviews and Checks
 * fit at 280), and 12px
 * labels in gray-2; the shown one takes the toggle fill and gray-1. A tab's count (`count`)
 * follows its label 6 on, in gray-2. With Prototype beside Changes, Reviews and Checks the row
 * scrolls sideways rather than wrapping. A tab's icon is 14px, 6 from its label. The zoom menu
 * keeps the row's end in gray-2 at weight 465. Slots keep upstream's names so PropertiesPanel
 * takes this in place of its theme.
 */
export default {
  slots: {
    list: '@container/tabs flex h-10 shrink-0 items-center gap-0.5 overflow-x-auto overflow-y-clip border-b border-separator px-1.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden [&>[data-test-id=zoom-dropdown-trigger]]:font-caption [&>[data-test-id=zoom-dropdown-trigger]]:text-gray-2',
    trigger: [
      'flex h-7 shrink-0 items-center gap-1.5 rounded-md px-1.5 text-xs whitespace-nowrap text-gray-2 hover:text-gray-1 data-[state=active]:bg-toggle data-[state=active]:text-gray-1',
      focusStyles.ring
    ],
    count: 'text-gray-2',
    icon: 'size-3.5 shrink-0',
    label: 'sr-only @[15rem]/tabs:not-sr-only'
  }
} as const
