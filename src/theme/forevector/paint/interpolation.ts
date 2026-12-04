/**
 * Forevector: the gradient options' Interpolation row (measured reference, § 15).
 *
 * - The label and a select on the popover's grid, the select taking the rest of the row.
 * - Each menu row is two lines: the choice in gray-1 and its colour space in gray-2 under it,
 *   both white under the pointer, the space a little dimmer.
 */
export default {
  slots: {
    /**
     * The popover grows from the measured 186 to 216: the reference sets 11px type, ours is 12, at
     * which "Interpolation" and "Average color" need the room to show whole.
     */
    widened: 'w-[13.5rem]',
    row: 'grid grid-cols-[auto_minmax(0,1fr)] items-center gap-2 text-xs text-gray-2 [&>span]:truncate',
    option: 'flex flex-col py-0.5',
    name: 'text-gray-1 in-data-[highlighted]:text-on-menu-highlight',
    space: 'text-2xs text-gray-2 in-data-[highlighted]:text-on-menu-highlight/80'
  }
} as const
