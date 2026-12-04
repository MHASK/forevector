/**
 * Forevector: a file's or task's stage glyph, Aura's `.ui-workspace-stage` (aura-shell
 * `components/ui/workflow-patterns.css:252-278`) value for value: 14px in the muted text, In
 * progress in `--ui-yellow` (`warning`), In review in `--ui-green` (`success`), and Done a check
 * 10px wide at stroke 3 on a disc of `--ui-link` (`--fv-link`, fixed, as Aura's: not the user's accent setting) in the page colour, padded 2.
 */
export default {
  slots: {
    root: 'group/stage inline-flex size-3.5 shrink-0 text-muted data-[stage=done]:rounded-full data-[stage=done]:bg-(--fv-link) data-[stage=done]:p-0.5 data-[stage=done]:text-canvas data-[stage=in-progress]:text-warning data-[stage=in-review]:text-success',
    icon: 'size-3.5 group-data-[stage=done]/stage:size-2.5 group-data-[stage=done]/stage:*:stroke-3'
  }
}
