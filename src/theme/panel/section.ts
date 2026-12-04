/**
 * Forevector: the measured properties section. Sections stack under a 1px separator each. The
 * head is a 32px row 12 in from either side, its title 12px at weight 500 in gray-1 over 1px of
 * padding, its buttons 24px squares with radius 6 and no gap, their icons in the title's colour.
 * Rows follow the head straight away on a 32px pitch (24px controls 8 apart, 4 above the first),
 * and the section ends 12 under the last control. An empty section is its head alone, 33px with
 * its line, title and buttons in gray-4, so a header and one row measure 73.
 */
const panelSectionTheme = {
  slots: {
    root: 'group/section border-b border-separator px-3 pb-2 text-gray-1 data-[disabled]:opacity-60 data-[empty]:pb-0',
    header:
      'flex h-8 min-w-0 items-center justify-between gap-2 text-gray-1 group-data-[empty]/section:text-gray-4',
    title:
      'inline-flex min-w-0 flex-1 cursor-default items-center gap-1.5 truncate border-0 bg-transparent p-0 pb-px text-start text-xs font-medium text-inherit',
    actions:
      'flex h-6 shrink-0 items-center justify-end gap-0 [&_[data-slot=icon-button]]:size-6 [&_[data-slot=icon-button]]:rounded-md [&_[data-slot=icon-button]]:text-inherit group-data-[empty]/section:[&_svg]:size-2.5',
    // Rows sit on a 32px pitch: 24px controls 8 apart, 4 under the head and 4 over the end.
    body: 'flex min-w-0 flex-col gap-2 pt-1 pb-1 data-[state=closed]:hidden'
  }
}

export type PanelSectionTheme = typeof panelSectionTheme
export default panelSectionTheme
