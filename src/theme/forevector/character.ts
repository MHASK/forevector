/**
 * Forevector: the app's character. Art in characters is one mono face, muted, with one accent ink;
 * drawings are hairlines: 1px strokes, dashed guides, one accent point.
 */
export const asciiTheme = {
  slots: {
    root: 'relative flex w-full justify-center text-muted select-none',
    canvas: 'block shrink-0',
    // The theme's colours, read off these for the canvas: muted is the root's own.
    accent: 'hidden text-accent',
    surface: 'hidden text-surface'
  }
} as const

/** The onboarding hero: as wide as the page it heads. */
export const onboardingHeroTheme = {
  slots: {
    root: 'w-full'
  }
} as const

/**
 * What each line of a drawing is, set as `data-line`: `strong` the drawn object, `faint` a guide,
 * `guide` a dashed construction line, `dashed` a dashed line at full strength, `opaque` a shape
 * that hides what is behind it, `handle` a selection handle, `accent` the accent stroke, `point` the
 * one red point, `label` strong text, `specimen` large outlined letters. Other text is a dim mono
 * caption.
 */
export const hairlineTheme = {
  base: [
    'shrink-0 overflow-visible text-muted',
    '[&_*]:fill-none [&_*]:stroke-current [&_*]:[stroke-width:1] [&_*]:[vector-effect:non-scaling-stroke] [&_*]:[stroke-linecap:round] [&_*]:[stroke-linejoin:round]',
    '[&_[data-line~=strong]]:stroke-surface [&_[data-line~=faint]]:opacity-45 [&_[data-line~=guide]]:opacity-45 [&_[data-line~=guide]]:[stroke-dasharray:2_3] [&_[data-line~=dashed]]:[stroke-dasharray:3_2]',
    '[&_[data-line~=opaque]]:fill-[var(--fv-drawing-ground,var(--color-canvas))] [&_[data-line~=handle]]:fill-[var(--fv-drawing-ground,var(--color-canvas))] [&_[data-line~=handle]]:stroke-accent [&_[data-line~=accent]]:stroke-accent',
    '[&_[data-line~=point]]:fill-[var(--fv-dino)] [&_[data-line~=point]]:stroke-none',
    '[&_text]:fill-current [&_text]:stroke-none [&_text]:font-mono [&_text]:text-[0.5rem] [&_text]:opacity-70 [&_[data-line~=label]]:fill-surface [&_[data-line~=label]]:opacity-100',
    '[&_[data-line~=specimen]]:fill-none [&_[data-line~=specimen]]:stroke-surface [&_[data-line~=specimen]]:font-sans [&_[data-line~=specimen]]:text-[2.875rem] [&_[data-line~=specimen]]:font-semibold [&_[data-line~=specimen]]:opacity-100'
  ]
} as const

/** An empty state with a drawing over its heading and a line of help. */
export const emptyStateTheme = {
  slots: {
    root: 'flex flex-col items-center px-6 py-10 text-center',
    heading: 'mt-3 text-[0.8125rem] leading-5 font-medium text-surface',
    detail: 'mt-1 max-w-[16rem] text-xs leading-4 text-muted',
    actions: 'mt-4 flex items-center gap-2'
  }
} as const
