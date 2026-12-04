import { focusStyles } from '@open-pencil/theme'

const bindingFieldTheme = {
  slots: {
    root: 'min-w-0',
    // Forevector: the measured token chip, 18 tall with radius 5, padded 1 3, on the chip grey,
    // its name 12/400 in gray-1.
    pill: 'flex h-4.5 min-w-0 flex-1 items-center overflow-hidden rounded-[0.3125rem] bg-chip px-0.75 py-px text-gray-1 outline-none',
    pillLabel: 'min-w-0 flex-1 truncate text-xs font-normal',
    trigger: [
      'flex h-6 w-5 shrink-0 cursor-pointer items-center justify-center rounded-md border-0 bg-transparent text-gray-2 hover:text-gray-1 data-[open]:text-gray-1 disabled:opacity-0 data-[disabled]:opacity-0',
      focusStyles.ring
    ],
    createForm: 'flex items-center gap-1.5 p-1',
    createInput:
      'h-6 min-w-0 flex-1 rounded-md border-0 bg-control px-1.5 text-xs text-gray-1 shadow-(--fv-shadow-control) outline-hidden placeholder:text-gray-3 focus:outline-2 focus:outline-solid focus:outline-ring'
  },
  variants: {
    state: {
      unbound: {},
      bound: {
        trigger: 'text-surface opacity-100'
      },
      unresolved: { trigger: 'text-error opacity-100', pill: 'bg-error-bg text-error' },
      mixed: {}
    },
    open: {
      true: {
        trigger: 'text-gray-1 opacity-100'
      },
      false: {}
    },
    disabled: {
      true: {
        pill: 'bg-surface/5 text-muted opacity-60',
        trigger: 'pointer-events-none opacity-0'
      },
      false: {}
    },
    derived: {
      true: {
        pill: 'bg-surface/5 text-muted'
      },
      false: {}
    }
  },
  defaultVariants: {
    state: 'unbound' as const,
    open: false,
    disabled: false,
    derived: false
  }
}

export type BindingFieldTheme = typeof bindingFieldTheme
export default bindingFieldTheme
