import { panelFieldBase } from '@open-pencil/theme'

/**
 * Forevector: the measured number field. Its 24px prefix cell (a letter at 12/500 or a 12px icon,
 * in the control-icon grey) is the scrub handle and shows the resize cursor; with no prefix the
 * value keeps 6 from the edge. Values are 12/16 in gray-1 with tabular digits, so a value holds its
 * width while it is scrubbed. A trailing menu or variable button is a 20px cell flush with the end.
 * The variable button shows while the field is hovered or focused, bound, or its picker is open,
 * so an 80px field keeps its width for the value and the chevron. A disabled field, such as an
 * in-flow layer's X and Y, keeps its place with its value dimmed to gray-3 and no scrub cursor.
 */
const numberFieldTheme = {
  slots: {
    root: [
      panelFieldBase,
      'group flex min-h-6 flex-1 cursor-default items-center font-sans text-xs tabular-nums data-[disabled]:cursor-auto data-[editing]:cursor-auto'
    ],
    leading:
      'flex w-6 shrink-0 cursor-ew-resize items-center justify-center self-stretch text-xs font-medium text-control-icon select-none empty:w-1.5 group-data-[disabled]:cursor-auto group-data-[editing]:cursor-auto [&_svg]:size-3 [&>*]:pointer-events-none [&>span]:text-xs [&>span]:font-medium',
    /**
     * While editing, the input is as wide as its text, so the unit stays right after the number
     * as it does at rest: an invisible copy of the text sets the width and the input lies over it.
     * Both take the caller's `field` classes, so padding set there applies to each.
     */
    sizer: 'relative flex min-w-0 items-center self-stretch overflow-hidden',
    field:
      'absolute inset-0 size-full min-w-0 cursor-text border-none bg-transparent p-0 pe-px font-[inherit] text-xs text-gray-1 outline-none selection:bg-focus/40',
    mirror: 'pointer-events-none invisible static block size-auto overflow-hidden whitespace-pre',
    gap: 'min-w-0 flex-1 self-stretch',
    display: 'flex min-w-0 flex-1 items-center overflow-hidden text-xs select-none',
    mixed: 'flex-1 font-sans text-gray-2',
    value: 'min-w-0 truncate text-gray-1 group-data-[disabled]:text-gray-3',
    trailing: [
      'flex shrink-0 items-center self-stretch',
      '[&>[data-slot=anchor]]:hidden group-hover:[&>[data-slot=anchor]]:inline-flex group-focus-within:[&>[data-slot=anchor]]:inline-flex',
      '[&>[data-slot=anchor]:has([data-open])]:inline-flex [&>[data-slot=anchor]:has([data-state=bound])]:inline-flex [&>[data-slot=anchor]:has([data-state=unresolved])]:inline-flex'
    ],
    suffix: 'shrink-0 pe-1.5 text-gray-1'
  },
  variants: {
    /** Trailing controls are 20px cells that bring their own spacing after the unit. */
    suffix: {
      true: { display: 'pe-0', suffix: 'pe-0.5' },
      false: { display: 'pe-1.5' }
    }
  }
}

export type NumberFieldTheme = typeof numberFieldTheme
export default numberFieldTheme
