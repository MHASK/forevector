import { focusStyles } from '@open-pencil/theme'

/**
 * Forevector: the Review screen's right column, Notes over the Conversation (plans: `diff.md`,
 * Simplified for design), in Aura's pull request parts (aura-shell `ui/pr-overview.css`
 * `.ui-pr-activity*`, `ui/conflicts.css`, `ui/pr-thread.css`):
 * - `column`, `head`, `title`, `count`: 360 wide, after a line; its 40px bar naming it 12px/600.
 * - `notes`, `note`, `noteText`, `noteActions`: the Notes, padded 12 and 8 apart, over a line;
 *   each a card radius 6 with a line, padded 8 12, 12px, its actions after it.
 * - `conflicts`, `conflict`, `conflictName`, `conflictChoice`: a conflicting layer a row, its name
 *   ellipsed, Keep main and Keep this at its end.
 * - `feed`, `entry`, `entryIcon`, `entryBody`, `entryTime`, `entryNote`: `.ui-pr-activity li`:
 *   12 apart, padded 12 0, 13px, a 16px muted icon, the time 11px muted on its own line, a note
 *   in the text colour 8 under.
 * - `round`: a round marker, a line each side of 11px faint words.
 * - `composer`, `field`, `composerActions`: the comment box at the bottom over a line, padded 12.
 * - `empty`: nothing said yet, muted.
 */
export default {
  slots: {
    column: 'flex w-90 shrink-0 flex-col border-s border-border',
    head: 'flex h-10 shrink-0 items-center gap-2 border-b border-border px-3',
    title: 'm-0 min-w-0 flex-1 truncate text-xs font-semibold',
    count: 'font-mono text-[0.6875rem] text-faint tabular-nums',
    notes: 'flex shrink-0 flex-col gap-2 border-b border-border p-3',
    note: 'flex flex-col gap-2 rounded-md border border-border bg-card px-3 py-2 text-xs',
    noteRow: 'flex min-w-0 items-start gap-2 [&>svg]:mt-0.5 [&>svg]:size-3.5 [&>svg]:shrink-0',
    noteText: 'min-w-0 flex-1 [overflow-wrap:anywhere]',
    noteLink: [
      'cursor-pointer border-0 bg-transparent p-0 text-start text-surface underline-offset-2 hover:underline',
      focusStyles.ring
    ],
    conflicts: 'm-0 flex list-none flex-col gap-1 p-0',
    conflict: 'flex min-w-0 items-center gap-2',
    conflictName: 'min-w-0 flex-1 truncate',
    conflictChoice: 'shrink-0 text-[0.6875rem] text-muted',
    feed: 'm-0 min-h-0 flex-1 list-none overflow-y-auto px-3 py-0',
    entry: 'flex gap-3 py-3 text-[0.8125rem]',
    entryIcon: 'mt-0.5 size-4 shrink-0 text-muted',
    entryBody: 'flex min-w-0 flex-1 flex-col items-start [overflow-wrap:anywhere]',
    entryRow: 'flex min-w-0 flex-1 flex-wrap items-baseline gap-x-1 [overflow-wrap:anywhere]',
    entryTime: 'block text-[0.6875rem] text-muted',
    entryNote: 'mt-2 whitespace-pre-wrap text-surface',
    entryThread: 'mt-2 w-full',
    round:
      'flex items-center gap-2 py-3 text-[0.6875rem] text-faint before:h-px before:flex-1 before:bg-border after:h-px after:flex-1 after:bg-border',
    composer: 'shrink-0 border-t border-border p-3',
    field: 'min-h-16',
    composerActions: 'mt-2 flex items-center justify-end gap-2',
    empty: 'py-6 text-center text-xs text-muted'
  }
}
