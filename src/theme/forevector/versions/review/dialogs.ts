import { focusStyles } from '@open-pencil/theme'

/**
 * Forevector: the Review page's approval bar and its two dialogs, Aura's value for value
 * (aura-shell `pr/PrApprovalBar.tsx`, `pr/PrReviewDialog.tsx`, `pr/PrMergeDialog.tsx`,
 * `pr-review.css`):
 * - `bar`, `group`, `error`: the footer's actions 8 apart; `.ui-git-action-group`, Approve joined
 *   to its menu's chevron (the inner corners square, the second drawn over the first's edge); the
 *   last failure in red 12px, at most 260 wide.
 * - `body`: `.ui-pr-merge-body`, the merge's parts 16 apart.
 * - `choice`, `choiceRow`, `radio`, `choiceText`, `choiceNote`: how much to merge, each way a row
 *   with its radio (as the app's other choices draw one), 13px, its note muted 12px.
 * - `frames`, `frameRow`: the frames to pick, a list in a line radius 6, padded 8, at most 200 tall.
 * - `deps`, `depsTitle`, `dep`: what the merge brings in besides, muted 12px under an 11px/500
 *   title.
 * - `field`: the note's textarea, 5 rows.
 * - `failure`: why the merge didn't land, red 12px mono, as Aura's merge error.
 */
export default {
  slots: {
    bar: 'flex flex-wrap items-center justify-end gap-2',
    group:
      'inline-flex items-center [&>*:first-child]:rounded-e-none [&>*:last-child]:-ms-px [&>*:last-child]:rounded-s-none',
    error: 'max-w-65 truncate text-xs text-error',
    body: 'flex flex-col gap-4',
    choice: 'flex flex-col gap-2',
    choiceRow: [
      'group flex w-full cursor-pointer items-start gap-2 rounded-md border-0 bg-transparent p-0 text-start text-[0.8125rem] text-surface',
      focusStyles.ring
    ],
    radio:
      'mt-0.5 size-3.5 shrink-0 rounded-full border border-muted/60 group-data-[state=checked]:border-4 group-data-[state=checked]:border-surface',
    choiceText: 'flex min-w-0 flex-col',
    choiceNote: 'text-xs text-muted',
    frames:
      'flex max-h-50 flex-col gap-1 overflow-y-auto rounded-md border border-border p-2 text-[0.8125rem]',
    frameRow: 'flex min-w-0 items-center gap-2',
    frameName: 'min-w-0 flex-1 truncate',
    deps: 'flex flex-col gap-1 text-xs text-muted',
    depsTitle: 'm-0 text-[0.6875rem] font-medium text-faint',
    dep: 'flex min-w-0 items-baseline gap-2',
    depName: 'shrink-0 text-surface',
    field: 'min-h-24',
    failure: 'm-0 font-mono text-xs text-error [overflow-wrap:anywhere]',
    blocks: 'm-0 flex list-none flex-col gap-1 p-0 text-[0.8125rem] text-muted',
    block: 'flex items-center gap-2 [&_svg]:size-3.5 [&_svg]:text-warning'
  }
}
