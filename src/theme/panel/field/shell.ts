import { panelFieldBase } from '@open-pencil/theme'

/**
 * A panel field that shows a value without editing it as a number: Auto in a gap field, a typed
 * scale, a slot's state. Its leading, value, and trailing parts line up with a number field's,
 * so a trailing menu sits on the same 20px rhythm.
 */
const panelFieldShellTheme = {
  slots: {
    // Forevector: the measured field's 24px prefix cell in the control-icon grey, 12/16 values.
    root: [panelFieldBase, 'flex items-center overflow-hidden text-xs'],
    leading:
      'flex w-6 shrink-0 items-center justify-center self-stretch text-control-icon select-none [&_svg]:size-3 [&>*]:pointer-events-none',
    value: 'flex min-w-0 flex-1 items-center gap-1.5 truncate text-gray-1',
    trailing: 'flex shrink-0 items-center self-stretch'
  },
  variants: {
    /** Without a leading icon the value keeps the field's inner padding. */
    leading: {
      true: {},
      false: { value: 'ps-1.5' }
    },
    /** Without a trailing control the value keeps the field's inner padding. */
    trailing: {
      true: {},
      false: { value: 'pe-1.5' }
    }
  }
}

export type PanelFieldShellTheme = typeof panelFieldShellTheme
export default panelFieldShellTheme
