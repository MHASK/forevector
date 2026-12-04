/**
 * Forevector: a row of toggles in a panel (text formatting) on the measured segmented track: the
 * toggle wash with radius 7 and 1px inside it; a pressed toggle stands up as a selected segment.
 */
const panelToolbarTheme = {
  base: 'inline-flex w-fit items-center gap-0 rounded-[0.4375rem] bg-toggle p-px'
}

export type PanelToolbarTheme = typeof panelToolbarTheme
export default panelToolbarTheme
