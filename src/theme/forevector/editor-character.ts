/**
 * Forevector: the character in the editor's working moments: the Agent scan in the chat, text an
 * agent types in, and the empty canvas's gesture.
 */

/**
 * Text typed in: what is not typed yet keeps its place, unseen, so the line never reflows; the
 * block cursor sits after what is typed and, once all of it is, blinks at a breath's pace.
 */
export const typedTextTheme = {
  slots: {
    rest: 'text-transparent',
    cursor: [
      'ms-px inline-block h-[1.1em] w-[0.55em] translate-y-[0.2em] bg-current opacity-70',
      'data-[waiting=true]:motion-safe:animate-caret-blink'
    ]
  }
} as const

/** The Agent scan: the card being drawn, and under it the step, prompt first, in the accent. */
export const agentScanTheme = {
  slots: {
    root: 'flex w-full flex-col items-center gap-1.5 py-2 motion-safe:animate-in motion-safe:fade-in motion-safe:duration-500',
    art: 'max-w-[18rem]',
    caption:
      'flex max-w-full min-w-0 items-baseline gap-1.5 font-mono text-3xs leading-4 text-muted',
    prompt: 'shrink-0 text-accent',
    step: 'min-w-0 truncate'
  }
} as const

/**
 * The empty canvas's gesture, centred on the canvas a little above the middle, under its tools.
 * It sits on the page's own colour, which a file keeps whatever the app's theme: on a page lit
 * against the theme (a light page in the dark theme, or a dark one in the light) its ink is the
 * panel's colour, which is the theme's opposite of its text.
 */
export const canvasEmptyHintTheme = {
  slots: {
    root: 'pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-3 pb-[10vh] select-none',
    art: 'max-w-[20rem]',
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
