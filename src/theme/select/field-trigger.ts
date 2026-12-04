import { focusStyles } from '@open-pencil/theme'

/**
 * The menu button at the end of a field. It is the same 20px cell as the variable button beside it,
 * so a field's trailing controls sit on one rhythm and share hover and open states. Forevector: the
 * measured chevron cell, 20 wide and the field's full 24 tall, its 8px chevron in gray-2 that turns
 * gray-1 under the pointer or while its menu is open; no fill of its own.
 */
const selectFieldTriggerTheme = {
  slots: {
    root: [
      'flex h-6 shrink-0 cursor-pointer items-center justify-center gap-0.5 rounded-md border-0 bg-transparent text-xs text-gray-2 hover:text-gray-1 focus:text-gray-1 data-[state=open]:text-gray-1',
      focusStyles.ring
    ],
    chevron: 'h-4 w-4 shrink-0'
  },
  variants: {
    /** A trigger that names the chosen mode, such as Hug, grows to fit it. */
    labelled: {
      true: { root: 'ps-1 pe-0.5' },
      false: { root: 'w-5' }
    }
  }
}

export type SelectFieldTriggerTheme = typeof selectFieldTriggerTheme
export default selectFieldTriggerTheme
