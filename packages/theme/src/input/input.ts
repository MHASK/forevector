import { panelFieldBase, panelFieldState } from '#theme/panel/field/base'

/**
 * Forevector: a form's field is the measured elevated control too (no border, the control wash and
 * its shadow stack, a 2px focus outline), so dialogs and Settings match the panel.
 */
const defaultInputBase =
  'min-w-0 rounded-md border-0 bg-control text-gray-1 shadow-(--fv-shadow-control) outline-hidden placeholder:text-gray-3 focus:outline-2 focus:outline-solid focus:outline-ring disabled:cursor-not-allowed disabled:opacity-60'

export const inputAdornment = {
  root: 'relative flex min-w-0 shrink-0 items-center',
  leading: 'pointer-events-none absolute inset-y-0 inset-s-3 flex items-center text-muted',
  trailing: 'absolute inset-y-0 inset-e-2 flex items-center gap-1 text-muted'
}

/** A text or number field, in the app's default tone or the property panel's. */
export const inputTheme = {
  base: 'w-full tabular-nums',
  variants: {
    tone: {
      default: defaultInputBase,
      panel: panelFieldBase
    },
    size: {
      xs: 'h-6 px-1.5 text-xs',
      sm: 'h-7 px-2.5 text-xs',
      md: 'h-8 px-3 text-xs',
      lg: 'h-9 px-3 text-sm'
    },
    density: {
      compact: '',
      comfortable: 'h-12 px-3.5 text-base'
    },
    state: panelFieldState
  },
  defaultVariants: {
    tone: 'default' as const,
    size: 'xs' as const,
    state: 'idle' as const
  }
}
