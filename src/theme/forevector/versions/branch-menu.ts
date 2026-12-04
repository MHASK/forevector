/**
 * Forevector: the file header's branch menu, after Aura's (aura-shell `nav/HeaderBranch.tsx` and
 * `components/ui/branch-switcher.css`). The button sits in the header's detail line, in its 12px
 * muted text: a branch glyph, the name in the mono face, and a chevron, at most 13.75rem wide (220);
 * it gives way before the file's place does.
 * Beside it, once the branch the tab shows was closed or merged, a quiet "Back to main" in the
 * same muted text, which only moves the view when pressed.
 * A row is Aura's branch row: a 14px glyph set 3 down, a check on the line the tab is on, the name
 * 13/20 mono, and a 12/16 muted detail line under it; rows align to their top. The check says which
 * branch is current, with no "Current" chip beside the name (user: no chips or badges); "Current"
 * is read out to screen readers only.
 */
import { focusStyles } from '@open-pencil/theme'

export default {
  slots: {
    trigger: [
      'flex h-5 max-w-55 min-w-0 shrink-8 cursor-default items-center gap-1 rounded px-1 text-xs text-sidebar-muted hover:bg-hover hover:text-sidebar-fg data-[state=open]:bg-hover data-[state=open]:text-sidebar-fg',
      focusStyles.ring
    ],
    triggerIcon: 'size-3 shrink-0',
    back: [
      'flex h-5 shrink-0 cursor-default items-center gap-1 rounded px-1 text-xs text-sidebar-muted hover:bg-hover hover:text-sidebar-fg',
      focusStyles.ring
    ],
    triggerName: 'min-w-0 truncate font-mono',
    content: 'w-80',
    row: 'items-start py-1.5',
    rowIcon: 'mt-0.75 size-3.5 shrink-0 text-muted data-[current]:text-surface',
    rowMain: 'flex min-w-0 flex-1 flex-col gap-0.5',
    rowLine: 'flex min-w-0 items-center gap-2',
    rowName: 'min-w-0 truncate font-mono text-[0.8125rem] leading-5',
    rowDetail: 'flex min-w-0 items-center gap-1.5 text-xs leading-4 text-muted',
    rowDetailText: 'min-w-0 truncate',
    action: 'items-start',
    actionMain: 'flex min-w-0 flex-1 flex-col',
    actionDetail: 'text-xs leading-4 text-muted',
    naming: 'px-1 py-1',
    namingInput:
      'h-7 w-full min-w-0 rounded border border-input-border bg-transparent px-2 text-sm leading-5 text-surface outline-hidden focus-visible:border-panel-focus'
  }
}
