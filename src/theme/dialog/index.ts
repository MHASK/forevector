/**
 * Forevector: Figma's modal, measured in research/figma-overlays.md. A 40px header with the title
 * at 16 and a 24px close button 8 from the end, over a 1px line; the body padded 8 16; a 40px
 * footer whose 24px buttons sit at the end, Cancel first. The card is radius-large (13px) on the
 * panel colour with the modal elevation, over a 50% black scrim. Figma opens and closes its modals
 * at once, without a fade or zoom.
 */
export default {
  slots: {
    overlay: 'fixed inset-0 z-40 bg-(--fv-backdrop)',
    content:
      'fixed left-1/2 z-50 flex max-h-[80vh] -translate-x-1/2 flex-col overflow-hidden rounded-[0.8125rem] bg-panel text-2xs text-surface shadow-(--fv-modal-shadow) outline-none',
    header: 'flex h-10 shrink-0 items-center gap-2 border-b border-border pe-2 ps-4',
    heading: 'flex min-w-0 flex-1 items-center',
    title:
      'min-w-0 truncate text-2xs leading-4 font-[550] text-surface data-[visually-hidden=true]:sr-only',
    /** Text under the header, set as the body's first paragraph, as Figma writes it. */
    description: 'shrink-0 px-4 pt-2 text-2xs leading-4 text-surface',
    close:
      'flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-[0.3125rem] border-none bg-transparent text-surface hover:bg-hover',
    body: 'min-h-0 flex-1 overflow-y-auto px-4 py-2',
    /** Its actions sit at the end, Cancel first and the main action last. */
    footer:
      'flex h-10 shrink-0 items-center justify-end gap-2 border-t border-border py-2 pe-2 ps-4',
    /** A separate action at the start, such as Delete or Copy codes; never Cancel. */
    footerStart: 'me-auto flex min-w-0 items-center gap-2',
    /** A strip of a dialog's own layout between header and footer, lined up with them. */
    pane: ''
  },
  variants: {
    size: {
      /** Figma's rename dialogs (320). */
      sm: { content: 'w-[min(20rem,92vw)]' },
      /** Figma's share, move, invite, and delete dialogs (480). */
      md: { content: 'w-[min(30rem,94vw)]' },
      /** Figma's settings and team members windows (650). */
      wide: { content: 'w-[min(40.625rem,94vw)]' },
      lg: { content: 'w-[min(46rem,94vw)]' },
      xl: { content: 'w-[min(64rem,96vw)]' },
      /** Nearly the whole window, for editors such as the variables dialog when expanded. */
      screen: { content: 'w-[98vw]' }
    },
    /**
     * Figma centres a short dialog, such as Rename or Delete, and hangs a dialog whose content
     * grows, such as Share or Settings, 10% of the window from the top.
     */
    placement: {
      center: { content: 'top-1/2 -translate-y-1/2' },
      top: { content: 'top-[10vh]' }
    },
    /** A full-height window hangs where Figma hangs its tall dialogs; it follows `placement`. */
    height: {
      auto: {},
      tall: { content: 'h-[min(75vh,48rem)]' },
      full: { content: 'top-[10vh] h-[80vh] max-h-[80vh] translate-y-0' },
      screen: { content: 'top-[2vh] h-[96vh] max-h-[96vh] translate-y-0' }
    }
  },
  defaultVariants: { placement: 'center' }
} as const
