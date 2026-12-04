/**
 * Forevector: a comment thread, Aura's thread card value for value (aura-shell
 * `pr/thread/PrThreadCard.tsx` + `pr-thread.css`, `ui/diff-review.css`):
 * - `card` + `active` + `resolved`: a card radius 8 with a line; the open one with `--ui-ring` at
 *   its edge; a resolved thread at 60%.
 * - `comment`, `head`, `avatar`, `author`, `time`, `round`, `body`: its comments padded 10 12 in
 *   13px, the head 8 apart with a 20px face (10px capitals), the name at 500 and the time 11px
 *   muted, the round 11px faint at the end, the body 28 in.
 * - `cardActions`, `composer`, `field`, `composerActions`, `composerTarget`: Show replies, Resolve
 *   and Reply 4 apart; `.ui-diff-review-comment` (padded 12 12 16, 13px) and its input (a line,
 *   radius 6, at least 64 tall), its buttons 8 apart, 8 under; what it is on, 12px muted.
 * - `nav`, `navTop`, `navBottom`, `navButton`, `navCount`, `navKey`: `.ui-diff-review-nav`,
 *   Previous and Next comment centred 8 from the top and the bottom, their counts muted.
 * - `error`: a failed write, 12px red.
 */
export default {
  slots: {
    card: 'w-full overflow-hidden rounded-lg border border-border bg-card text-surface',
    comment: 'px-3 py-2.5 text-[0.8125rem]',
    head: 'flex min-w-0 items-center gap-2',
    avatar:
      'grid size-5 shrink-0 place-items-center rounded-full bg-muted-fill text-[0.625rem] font-medium uppercase',
    author: 'min-w-0 truncate font-medium',
    time: 'shrink-0 text-[0.6875rem] text-muted',
    round: 'ms-auto shrink-0 text-[0.6875rem] text-faint',
    body: 'mt-1 ps-7 whitespace-pre-wrap [overflow-wrap:anywhere]',
    cardActions: 'flex items-center gap-1 px-2 pb-2',
    composer: 'px-3 pt-3 pb-4 text-[0.8125rem]',
    composerTarget: 'mb-2 truncate text-xs text-muted',
    field: 'min-h-16 rounded-md',
    composerActions: 'mt-2 flex items-center justify-end gap-2',
    nav: 'pointer-events-none absolute inset-x-0 z-30 flex justify-center',
    navTop: 'top-2',
    navBottom: 'bottom-2',
    navButton: 'pointer-events-auto bg-canvas',
    navCount: 'text-muted tabular-nums',
    navKey:
      'inline-flex h-5 w-fit min-w-5 items-center justify-center rounded-lg border border-kbd-border bg-kbd px-1 font-mono text-[0.625rem] leading-none tracking-[0.04em] text-on-kbd',
    error: 'px-3 pb-2 text-xs text-error'
  },
  variants: {
    active: {
      true: { card: 'border-ring' },
      false: {}
    },
    resolved: {
      true: { card: 'opacity-60' },
      false: {}
    }
  }
}
