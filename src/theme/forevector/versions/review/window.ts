import { focusStyles } from '@open-pencil/theme'

/**
 * Forevector: the Review screen's frame, Aura's pull request view in its `FullscreenOverlay`
 * (aura-shell `components/FullscreenOverlay.tsx`), over the whole window as Settings is, with one
 * header and three columns under it (plans: `diff.md`, Simplified for design):
 * - `content`, `overlay`: the screen fills the window (`.ui-settings-layout`), without the focus
 *   panel's inset, edge or shadow.
 * - `header`: Aura's 40px bar (`.ui-changes-bar`), its ends padded 12, 8 apart, over a line.
 * - `close`, `kbd`: `.ui-focus-close` (focus-overlay.css:54-61) naming its key on `.ui-kbd`.
 * - `title`, `branch`, `branchArrow`: the task's title 13px/500, then `branch → main` in 12px mono,
 *   muted, as Aura's compare base.
 * - `actions`, `group`, `error`: Approve, Request changes and Merge at the end, 8 apart; Approve
 *   joined to its menu's chevron as `.ui-git-action-group`; the last failure 12px red.
 * - `body`: the three columns.
 * - `state`, `stateTitle`, `stateBody`: the screen's empty and failed states, `.ui-pr-empty`
 *   centred in the body.
 */
export default {
  slots: {
    content:
      'inset-0 flex h-dvh max-h-none w-screen translate-x-0 translate-y-0 flex-col rounded-none border-0 bg-canvas text-sm text-surface shadow-none',
    overlay: 'bg-transparent',
    header: 'flex h-10 shrink-0 items-center gap-2 border-b border-border bg-canvas px-3',
    close: 'shrink-0 gap-1.5 ps-1.5 text-muted hover:text-surface',
    kbd: 'inline-flex h-5 w-fit min-w-5 items-center justify-center rounded-lg border border-kbd-border bg-kbd px-1 font-mono text-[0.625rem] leading-none tracking-[0.04em] text-on-kbd',
    title: 'min-w-0 truncate text-[0.8125rem] font-medium',
    branch: 'flex min-w-0 shrink items-center gap-1 font-mono text-xs text-muted',
    branchName: 'min-w-0 truncate',
    branchArrow: 'size-3 shrink-0 text-faint',
    actions: 'ms-auto flex shrink-0 items-center gap-2',
    ended: 'ms-auto flex shrink-0 items-center gap-1.5 pe-1 text-xs text-muted [&>svg]:size-3.5',
    group: [
      'inline-flex items-center [&>*:first-child]:rounded-e-none [&>*:last-child]:-ms-px [&>*:last-child]:rounded-s-none',
      focusStyles.ring
    ],
    error: 'max-w-65 truncate text-xs text-error',
    body: 'flex min-h-0 flex-1',
    state: 'flex min-h-0 flex-1 flex-col items-center justify-center gap-3 p-7 text-center',
    stateTitle: 'text-sm font-medium text-surface',
    stateBody: 'max-w-120 text-[0.8125rem] leading-5 text-muted'
  }
}
