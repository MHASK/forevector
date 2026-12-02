/**
 * Forevector: Figma UI3's property row (research/figma-design-panel.md at the Forevector root):
 * fields 8 apart, then a 24px column for the row's button 8 beyond them, kept clear when the row
 * has none, so two fields are 88px each in the 241px panel.
 */
const panelGridTheme = {
  base: [
    'flex min-w-0 items-end gap-2',
    '[&>[data-slot=fields]]:grid [&>[data-slot=fields]]:min-w-0 [&>[data-slot=fields]]:flex-1 [&>[data-slot=fields]]:items-end [&>[data-slot=fields]]:gap-2 [&>[data-slot=fields]:last-child]:me-8',
    '[&>[data-slot=actions]]:flex [&>[data-slot=actions]]:h-6 [&>[data-slot=actions]]:min-w-6 [&>[data-slot=actions]]:shrink-0 [&>[data-slot=actions]]:items-center [&>[data-slot=actions]]:justify-end [&>[data-slot=actions]]:gap-1',
    '[&>[data-slot=actions]_[data-slot=icon-button]]:size-6 [&>[data-slot=actions]_[data-slot=icon-button]]:rounded-[0.3125rem]'
  ],
  variants: {
    columns: {
      1: '[&>[data-slot=fields]]:grid-cols-1',
      2: '[&>[data-slot=fields]]:grid-cols-2',
      3: '[&>[data-slot=fields]]:grid-cols-3'
    },
    distribution: {
      equal: '',
      'wide-first': '[&>[data-slot=fields]]:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]'
    }
  },
  defaultVariants: {
    columns: 1 as const,
    distribution: 'equal' as const
  }
}

export type PanelGridTheme = typeof panelGridTheme
export default panelGridTheme
