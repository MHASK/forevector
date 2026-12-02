/** Keys Motion mode's timeline takes for itself while it has focus. */
const TIMELINE_KEYS = new Set(['Delete', 'Backspace', 'Space'])

/**
 * Whether a key pressed inside Motion mode's timeline is the timeline's own: Delete and Backspace
 * remove its selected keyframes rather than the selected layers, and Space plays it.
 */
export function motionTimelineHoldsKey(event: KeyboardEvent): boolean {
  if (!TIMELINE_KEYS.has(event.code)) return false
  return event
    .composedPath()
    .some((target) => target instanceof HTMLElement && target.hasAttribute('data-motion-timeline'))
}
