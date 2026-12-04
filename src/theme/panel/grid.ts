/**
 * Forevector: the measured panel grid on its 256px inner width: fields 8 apart, so three columns
 * are 80 each and two are 124; a row's own buttons follow 8 beyond them as 24px squares with
 * radius 6 and no gap between them. `wide-first` is the 168 | 80 split (a select beside a pad).
 */
const panelGridTheme = {
  base: [
    'flex min-w-0 items-end gap-2',
    '[&>[data-slot=fields]]:grid [&>[data-slot=fields]]:min-w-0 [&>[data-slot=fields]]:flex-1 [&>[data-slot=fields]]:items-end [&>[data-slot=fields]]:gap-2',
    '[&>[data-slot=actions]]:flex [&>[data-slot=actions]]:h-6 [&>[data-slot=actions]]:min-w-6 [&>[data-slot=actions]]:shrink-0 [&>[data-slot=actions]]:items-center [&>[data-slot=actions]]:justify-end [&>[data-slot=actions]]:gap-0',
    '[&>[data-slot=actions]_[data-slot=icon-button]]:size-6 [&>[data-slot=actions]_[data-slot=icon-button]]:rounded-md'
  ],
  variants: {
    columns: {
      1: '[&>[data-slot=fields]]:grid-cols-1',
      2: '[&>[data-slot=fields]]:grid-cols-2',
      3: '[&>[data-slot=fields]]:grid-cols-3'
    },
    distribution: {
      equal: '',
      'wide-first': '[&>[data-slot=fields]]:grid-cols-[minmax(0,1fr)_minmax(0,5rem)]'
    }
  },
  defaultVariants: {
    columns: 1 as const,
    distribution: 'equal' as const
  }
}

export type PanelGridTheme = typeof panelGridTheme
export default panelGridTheme
