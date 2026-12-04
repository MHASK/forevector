/**
 * Forevector: the bar that floats over the Tasks tab while tasks are picked out, Aura's
 * `TaskSelectionBar` (aura-shell `components/ui/tasks-selection-bar.css:1-49`) value for value:
 * 12 above the bottom, centred, at most 720 or the width less 32, padded 6 6 6 12 with radius 8 on
 * the popover colour with a flyout's shadow, 13px; the count 500 in figures, a 16px divider, and
 * a 12px muted status, red when something failed.
 */
export default {
  slots: {
    bar: 'absolute start-1/2 bottom-3 z-30 flex max-w-[min(45rem,calc(100%-2rem))] -translate-x-1/2 items-center gap-1 rounded-lg border border-border bg-(--fv-menu-bg) py-1.5 ps-3 pe-1.5 text-[0.8125rem] text-surface shadow-(--menu-shadow) rtl:translate-x-1/2',
    count: 'pe-1 font-medium whitespace-nowrap tabular-nums',
    divider: 'mx-1 h-4 w-px shrink-0 bg-border',
    status:
      'min-w-0 truncate px-1.5 text-xs whitespace-nowrap text-muted data-[tone=error]:text-error'
  }
}
