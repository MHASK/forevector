/**
 * Forevector: the file header's line after a save on a branch, under the detail line in its 12px
 * muted text (`sidebar.headerDetail`): where the save went and when the file changes, then a
 * quiet "Review & merge" in the sidebar's text color, as the branch menu's "Back to main".
 */
import { focusStyles } from '@open-pencil/theme'

export default {
  slots: {
    root: 'flex min-w-0 flex-col items-start gap-0.5 px-3 pt-1 text-xs leading-4 text-sidebar-muted',
    // Whole, wrapped: when the file changes is the point of the line.
    text: 'min-w-0 break-words',
    action: [
      '-mx-1 flex h-5 shrink-0 cursor-default items-center gap-1 rounded px-1 text-xs text-sidebar-fg hover:bg-hover',
      focusStyles.ring
    ],
    actionIcon: 'size-3 shrink-0'
  }
}
