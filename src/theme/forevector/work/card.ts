import { floatingMotion, floatingSurface } from '@/theme/overlay'

/**
 * Forevector: a card of work, Aura's `WorkspacePreviewCard` (aura-shell
 * `components/ui/workspace-preview-card.tsx:90-131`) drawn value for value from its rules in
 * `components/ui/workflow-patterns.css:87-104, 171-236` and `interface.css:1000-1012`: a 12px muted
 * line with what it belongs to, its change counts in 11px mono (Aura's `Churn`) and the stage's glyph
 * at its end; the name at 14px weight 500; one 12px muted line of summary; and a footer 20 below
 * with its actions, a link chip and the time at 11px at its end. Over it in a preview, the file's
 * picture, which Aura's has no use for.
 */
export default {
  slots: {
    // `.ui-workspace-card-content` (:186-192). Its text sets no leading; the user's 23.png measures
    // each line at the font's own (cards 102, 113 with a button, 124 with a summary at its 1.47
    // scale), so every line here but the summary's 16 is set to it.
    root: 'flex min-w-0 flex-col gap-1.5 text-start leading-[normal]',
    // `.ui-workspace-card-meta` (:193-199).
    meta: 'flex items-center gap-2 text-xs leading-[normal] text-muted',
    // `> span:first-child` (:200-205), cut short with an ellipsis. Aura's rule grows it to push the
    // counts to the glyph; its Dashboard (the user's 23.png) keeps the counts beside the name and
    // pushes only the glyph to the end, so the glyph takes the space here.
    lead: 'min-w-0 truncate',
    stage: 'ms-auto',
    // Aura's `Churn` at the card's 11px (`.ui-workspace-card-meta .ui-diff-count`, :206-208).
    diff: 'text-2xs leading-3.5',
    // `.ui-workspace-card-title` (:209-215).
    title: 'truncate text-sm leading-[normal] font-medium',
    // `.ui-workspace-card-summary` (:216-224).
    summary: 'm-0 truncate text-xs leading-4 text-muted',
    // `footer` (:225-230).
    footer: 'mt-5 flex items-center gap-2',
    // `.ui-git-action-group` (:87-104): its buttons joined into one, radius 4 at the outer ends.
    actions:
      'inline-flex shrink-0 items-center [&_button]:gap-1 [&_button]:whitespace-nowrap [&>button+button]:-ms-px [&>button+button]:rounded-s-none [&>button:has(+button)]:rounded-e-none',
    // `.ui-workspace-card-pr` (:237-250).
    link: 'flex cursor-pointer items-center gap-0.5 border-0 bg-transparent p-0 text-2xs leading-[normal] text-muted hover:text-surface',
    linkIcon: 'size-2.5 shrink-0',
    // Who is on it, before the time: the plan's faces (plans/work-system.md section 4).
    people: 'flex shrink-0 items-center',
    // `footer time` (:231-236).
    time: 'ms-auto text-2xs leading-[normal] whitespace-nowrap text-muted',

    // The file's picture in a preview: 16:10 on the sidebar colour in a 1px line with radius 8,
    // the picture contained, 6 over the card.
    picture:
      'mb-1.5 grid aspect-16/10 place-items-center overflow-hidden rounded-lg border border-border bg-panel',
    image: 'size-full object-contain',
    placeholder: 'size-6 text-faint',
    // `.ui-workspace-hover.aura-menu-surface` (:171-182): 340 wide, padded 12, radius 6, Aura's
    // menu shadow, over everything at 60.
    hover: [
      floatingSurface,
      floatingMotion,
      'z-60 max-h-(--reka-hover-card-content-available-height) w-[21.25rem] max-w-[min(21.25rem,calc(100vw-1.5rem))] min-w-[min(17.5rem,calc(100vw-1.5rem))] overflow-y-auto rounded-md p-3 shadow-[0_0.25rem_0.5rem_rgb(0_0_0/0.2)]'
    ]
  }
}
