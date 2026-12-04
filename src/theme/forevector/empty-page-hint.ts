/**
 * Forevector: a brand-new page's one line, "Press F and drag to draw a frame", in plain text
 * centred on the canvas a little above the middle, under its tools. It sits on the page's own
 * colour, which a file keeps whatever the app's theme: on a page lit against the theme (a light
 * page in the dark theme, or a dark one in the light) its ink is the panel's colour, which is the
 * theme's opposite of its text.
 */
export const emptyPageHintTheme = {
  slots: {
    root: 'pointer-events-none absolute inset-0 flex items-center justify-center pb-[10vh] select-none',
    hint: 'text-xs text-muted',
    key: 'font-semibold text-surface'
  },
  variants: {
    inverse: {
      true: {
        root: '[--color-muted:color-mix(in_oklab,var(--color-panel)_60%,transparent)] [--color-surface:var(--color-panel)]'
      },
      false: {}
    }
  }
} as const
