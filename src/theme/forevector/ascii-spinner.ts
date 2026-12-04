/**
 * Forevector: Aura's AsciiSpinner, from `.ui-activity-loader` (visual-refinements.css:38-71): six
 * 2px dots, three rows of two, each pulsing over 1.2s (`fv-activity-pulse`, theme/figma-ui3.css)
 * a sixth of the beat after the one before. With motion reduced they hold still at 75%.
 */
export default {
  slots: {
    root: 'inline-grid shrink-0 grid-cols-2 grid-rows-3 place-items-center align-middle',
    dot: 'block size-0.5 rounded-full bg-current animate-[fv-activity-pulse_1.2s_ease-in-out_infinite] motion-reduce:animate-none motion-reduce:opacity-75'
  }
} as const
