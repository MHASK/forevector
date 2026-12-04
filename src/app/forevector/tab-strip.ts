/**
 * Forevector: the desktop window's tab strip as Figma's desktop app lays it out (measured in the
 * scratchpad's plans/desktop-tabs-spec.md). Every tab starts at 64 and takes an equal share of
 * the room, up to the width its name needs (a name runs to 200 at most); tabs never get narrower
 * than 64, so past that the row scrolls. As the tabs narrow they drop what no longer fits: below
 * 100 a tab hides its file icon, and below 80 only the tab in front keeps its close button.
 */

/** The room left for the macOS window buttons, ended by a separator line. */
export const TRAFFIC_LIGHTS_SPACER_PX = 80

/** The width a tab hides its file icon below. */
export const TAB_ICON_MIN_WIDTH_PX = 100

/** The width an inactive tab stops offering its close button below. */
export const TAB_CLOSE_MIN_WIDTH_PX = 80

/** What the strip keeps out of the tabs' room: the window buttons, Home, and the + button. */
const RESERVED_WIDTH_PX = 100

/** Whether `count` tabs could each be `tabWidth` wide in a strip `stripWidth` wide. */
export function tabsFitAt(tabWidth: number, count: number, stripWidth: number): boolean {
  return count * tabWidth < stripWidth - RESERVED_WIDTH_PX
}
