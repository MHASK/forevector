/**
 * The moments between work that carry the app's character: the mark waiting when the
 * app is offline, the torn frame on a lost page, people meeting in a room, and the one quiet status
 * line. Words beside art in characters are mono and muted, as the art is.
 */

/** The mark waiting over one plain line, and what to do about it. */
export const offlineTheme = {
  slots: {
    root: 'flex w-full flex-col items-center text-center',
    art: 'w-full',
    heading: 'mt-3 text-[0.8125rem] leading-5 font-medium text-surface',
    detail: 'mt-1 max-w-[22rem] text-balance text-xs leading-4 text-muted',
    actions: 'mt-4 flex items-center gap-2'
  },
  variants: {
    // In a popover or a row of files the mark stays small.
    size: {
      page: { art: 'max-w-[26rem]' },
      compact: { art: 'max-w-[15rem]', heading: 'mt-2 text-xs leading-4' }
    }
  },
  defaultVariants: { size: 'page' }
} as const

/** The torn frame over its line, and the way back to the files. */
export const lostTheme = {
  slots: {
    root: 'flex w-full flex-col items-center px-6 py-16 text-center',
    art: 'w-full max-w-[26rem]',
    heading: 'mt-4 text-[0.8125rem] leading-5 font-medium text-surface',
    detail: 'mt-1 max-w-[22rem] text-balance text-xs leading-4 text-muted',
    action: 'mt-5',
    // An address the app has no page for: the lost page fills the window.
    window:
      'flex h-full min-h-0 w-full items-center justify-center overflow-y-auto bg-canvas text-surface'
  }
} as const

/** A room's people as art over the words that say where the room stands. */
export const roomPeersTheme = {
  slots: {
    root: 'mb-3 flex flex-col items-stretch',
    art: 'w-full',
    caption: 'mt-2 font-mono text-[0.6875rem] leading-4 text-surface',
    detail: 'font-mono text-[0.6875rem] leading-4 text-muted',
    // A peer away: the drawing of two machines and the broken link, over a heading and one line.
    away: 'flex flex-col items-center py-1 text-center',
    heading: 'mt-2 text-xs leading-4 font-medium text-surface',
    awayDetail: 'mt-1 max-w-[15rem] text-balance text-xs leading-4 text-muted'
  }
} as const

/**
 * The room tab's own screen draws its art where `AppPlaceholder` puts an icon: the devices meeting
 * while the file is on its way, the mark waiting when the room's servers are out of reach.
 */
export const roomScreenArt = 'mb-4 size-auto w-[20rem] max-w-full rounded-none bg-transparent'

/** One quiet row in mono at a panel's foot: who is here and whether the work is saved. */
export const statusLineTheme = {
  slots: {
    root: 'mt-auto flex h-7 shrink-0 items-center gap-1.5 border-t border-border px-3 font-mono text-[0.6875rem] leading-4 text-muted select-none',
    text: 'min-w-0 truncate'
  }
} as const
