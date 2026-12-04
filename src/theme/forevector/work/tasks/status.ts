/**
 * Forevector: a task's status and priority glyphs, Aura's `tasks-status.css` (aura-shell
 * `components/ui/tasks-status.css`) value for value:
 * - `badge`, `badgeLabel`: `.ui-tasks-status` (2-10, 18-22), the glyph 6 from a 12px muted name
 *   cut at 140.
 * - `trigger`: `.ui-tasks-status-trigger` (23-42), a 2px pad pulled back by 2, radius 4, lifted on
 *   hover, a 1px ring when focused.
 * - `priority`, `bar`: `.ui-tasks-priority` (43-57), three bars in the muted text at 30% with the lit
 *   ones whole, all red when urgent.
 */
export default {
  slots: {
    badge: 'inline-flex min-w-0 items-center gap-1.5 text-xs whitespace-nowrap text-muted',
    badgeLabel: 'max-w-35 truncate',
    trigger:
      '-m-0.5 inline-flex min-w-0 shrink-0 cursor-pointer items-center rounded border-0 bg-transparent p-0.5 text-inherit hover:bg-hover focus-visible:outline-1 focus-visible:outline-solid focus-visible:outline-ring',
    priority: 'inline-flex shrink-0 text-muted data-urgent:text-error',
    bar: 'fill-current opacity-30 data-on:opacity-100'
  }
}
