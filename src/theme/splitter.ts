/**
 * Forevector: the edge between panels drawn as Aura's `PaneResizer` (aura-shell
 * `components/ui/resizable.tsx`:165-190): a 4px band straddling the panels' shared 1px line,
 * clear until the pointer is on it, then `--ui-border` (`hover:bg-line`), and the accent while it
 * has keyboard focus (`focus-visible:bg-accent`). The line itself stays the panels' border.
 */
const splitterTheme = {
  slots: {
    handle:
      'group relative z-10 shrink-0 touch-none bg-transparent outline-hidden data-[state=drag]:bg-border data-[state=hover]:bg-border focus-visible:bg-accent',
    divider: 'pointer-events-none absolute bg-border'
  },
  variants: {
    direction: {
      horizontal: {
        handle: '-mx-0.5 w-1 cursor-col-resize',
        divider: 'inset-y-0 left-1/2 w-px -translate-x-1/2'
      },
      vertical: {
        handle: '-my-0.5 h-1 cursor-row-resize',
        divider: 'inset-x-0 top-1/2 h-px -translate-y-1/2'
      }
    }
  }
}

export type SplitterTheme = typeof splitterTheme
export default splitterTheme
