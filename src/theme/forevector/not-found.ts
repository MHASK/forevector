/**
 * Forevector: where a lost address lands, in plain words: one line, why if it is known, and the
 * way to the files, centred. An address the app has no page for fills the window with it.
 */
export const notFoundTheme = {
  slots: {
    root: 'flex w-full flex-col items-center px-6 py-16 text-center',
    heading: 'text-[0.8125rem] leading-5 font-medium text-surface',
    detail: 'mt-1 max-w-[22rem] text-balance text-xs leading-4 text-muted',
    action: 'mt-5',
    window:
      'flex h-full min-h-0 w-full items-center justify-center overflow-y-auto bg-canvas text-surface'
  }
} as const
