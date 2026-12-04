import { panelFieldBase } from '@open-pencil/theme'

/**
 * A paint row: swatch, value, opacity, and variable button in one field. Forevector: the measured
 * colour row, one elevated control: a 24px cell holding the 16px swatch, the hex in uppercase, and
 * inside its end a 48px opacity field in gray-2, right-aligned 6 from its edge, with no fill or
 * line of its own; a variable button follows in its 20px cell.
 */
export default {
  slots: {
    root: 'flex flex-1 items-center overflow-hidden',
    preview: 'flex w-6 shrink-0 items-center justify-center self-stretch',
    value: 'flex min-w-0 flex-1 items-center pe-1 uppercase',
    divider: 'hidden',
    opacity:
      'h-full w-12 flex-none shrink-0 text-gray-2 [&_[data-slot=number]]:text-gray-2 [&_[data-slot=unit]]:pe-0 [&_[data-slot=unit]]:text-gray-2',
    binding: 'flex shrink-0 items-center'
  },
  variants: {
    /**
     * `panel` stands on the properties panel's field; `form` on the inputs of forms such as the
     * variables inspector, so a colour reads like the fields beside it there.
     */
    tone: {
      panel: {
        root: [panelFieldBase, 'text-xs'],
        preview: '',
        value: '',
        binding: ''
      },
      form: {
        root: [panelFieldBase, 'h-7 text-xs'],
        preview: 'w-7',
        value: 'ps-0.5',
        binding: 'pe-1'
      }
    }
  },
  defaultVariants: { tone: 'panel' }
} as const
