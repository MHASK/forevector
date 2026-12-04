import { focusStyles } from '@open-pencil/theme'

/**
 * Forevector: the version history in the right sidebar, in Aura's trace timeline look
 * (`ui/trace-timeline.css`, `trace/time-machine.css`), sized for the sidebar:
 * - `panel`, `list`: the sidebar's column on the ground colour, the list scrolling under the header.
 * - `day`: a day's heading, `.ui-trace-caption`'s 12px/450 muted.
 * - `timeline`, `item`: the entries padded 8, each joined to the next by a hairline at 13px.
 * - `entry`, `marker`, `entryText`, `entryTitle`, `entryDetail`: padded 8, rounded 6, 12 between
 *   marker and text, hover and the shown one on `--ui-hover`; an 11px ring, filled when shown;
 *   the title 13px/450 on two lines at most, the detail 12px muted.
 * - `actions`: the entry's menu at its end, shown on hover, focus, or while shown.
 * - `footer`, `viewing`: the shown entry's bar under the list: its name, Back to current, Restore.
 * - `status`: a muted line, as loading or a failed list.
 */
export default {
  slots: {
    panel: 'flex min-h-0 flex-1 flex-col bg-canvas',
    list: 'min-h-0 flex-1 overflow-y-auto pb-2',
    day: 'px-4 pt-3 pb-1 text-xs font-[450] text-muted',
    timeline: 'm-0 list-none px-2',
    item: 'group/item relative [&:not(:last-child)]:before:absolute [&:not(:last-child)]:before:inset-s-3.25 [&:not(:last-child)]:before:top-5 [&:not(:last-child)]:before:-bottom-3 [&:not(:last-child)]:before:w-px [&:not(:last-child)]:before:bg-border',
    entry: [
      'flex w-full min-w-0 cursor-pointer gap-3 rounded-md border-0 bg-transparent p-2 pe-8 text-start text-inherit hover:bg-hover disabled:cursor-default disabled:hover:bg-transparent',
      focusStyles.ringInset
    ],
    marker: 'relative z-1 mt-0.75 size-2.75 shrink-0 rounded-full border border-faint bg-canvas',
    entryText: 'min-w-0 flex-1',
    entryTitle: 'line-clamp-2 text-[0.8125rem] leading-4.5 font-[450] text-surface',
    entryDetail:
      'mt-1 flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-muted [&_svg]:size-3 [&_svg]:shrink-0',
    actions:
      'invisible absolute top-1.5 inset-e-1 group-focus-within/item:visible group-hover/item:visible',
    footer: 'flex shrink-0 flex-col gap-2 border-t border-border p-3',
    viewing: 'min-w-0 truncate text-xs text-muted',
    buttons: 'flex items-center justify-end gap-2',
    status: 'px-4 py-3 text-xs text-muted'
  },
  variants: {
    active: {
      true: { entry: 'bg-hover', marker: 'border-surface bg-surface', actions: 'visible' },
      false: {}
    },
    absent: {
      true: { entryTitle: 'text-muted', marker: 'border-dashed' },
      false: {}
    }
  },
  defaultVariants: { active: false, absent: false }
}
