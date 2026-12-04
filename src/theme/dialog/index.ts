import { focusStyles } from '@open-pencil/theme'

/**
 * Forevector: Aura's dialog, ported from `.ui-dialog-*` in aura-shell's `components/ui/interface.css`
 * (`ui/dialog.tsx`, `ui/alert-dialog.tsx`). A #0008 scrim (`.ui-dialog-overlay`, no blur); the card
 * (`.ui-dialog-content`) centred, min(512px, 100vw - 32px) wide and at most 100dvh - 32px tall, on
 * the sheet colour (`--ui-sheet`) with a 1px `--ui-border` edge, radius 8 and 0 16px 48px #0004,
 * padded 24. The header (`.ui-dialog-header`) is a column, 6 between the title (18px, weight 550,
 * line height 1.4) and the description (14px, line height 1.5, muted), 20 above what follows. The
 * footer (`.ui-dialog-footer`) sits 24 under the body, its buttons at the end 8 apart, the main
 * action last. The close button (`.ui-dialog-close`) is a 24px square, radius 4, muted, 12 from the
 * top and end. Aura's dialogs open and close at once.
 *
 * Aura pads the card and lets it scroll; here the padding is laid on the header, body and footer
 * instead, so a long body scrolls between a header and footer that stay in view, and a full-bleed
 * dialog (Settings) can clear its own body.
 */
export default {
  slots: {
    overlay: 'fixed inset-0 z-40 bg-(--fv-backdrop)',
    content:
      'fixed top-1/2 left-1/2 z-50 flex max-h-[calc(100dvh-2rem)] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-lg border border-border bg-panel-secondary text-sm text-surface shadow-(--fv-dialog-shadow) outline-none',
    header: 'flex shrink-0 flex-col gap-1.5 px-6 pt-6',
    heading: 'flex min-w-0 items-center gap-2 pe-6',
    title:
      'm-0 min-w-0 flex-1 text-lg leading-[1.4] font-[550] text-surface data-[visually-hidden=true]:sr-only',
    description: 'm-0 text-sm leading-normal text-muted',
    close: [
      'absolute inset-e-3 top-3 grid size-6 shrink-0 cursor-pointer place-items-center rounded border-0 bg-transparent text-muted hover:bg-hover hover:text-surface',
      focusStyles.ring
    ],
    body: 'min-h-0 flex-1 overflow-y-auto px-6 pt-5 last:pb-6',
    /** Its actions sit at the end, the main action last. */
    footer: 'flex shrink-0 items-center justify-end gap-2 p-6',
    /** A separate action at the start, such as Delete or Copy codes; never Cancel. */
    footerStart: 'me-auto flex min-w-0 items-center gap-2',
    /** A strip of a dialog's own layout between header and footer, lined up with them. */
    pane: ''
  },
  variants: {
    size: {
      /** Aura's small dialog (`.ui-rename-chat`, 384). */
      sm: { content: 'w-[min(24rem,calc(100vw-2rem))]' },
      /** Aura's dialog (512). */
      md: { content: 'w-[min(32rem,calc(100vw-2rem))]' },
      /** Settings-sized windows (650). */
      wide: { content: 'w-[min(40.625rem,calc(100vw-2rem))]' },
      lg: { content: 'w-[min(46rem,calc(100vw-2rem))]' },
      xl: { content: 'w-[min(64rem,calc(100vw-2rem))]' },
      /** Nearly the whole window, for editors such as the variables dialog when expanded. */
      screen: { content: 'w-[98vw]' }
    },
    /** Aura centres every dialog; `top` stays for callers and centres too. */
    placement: {
      center: {},
      top: {}
    },
    height: {
      auto: {},
      tall: { content: 'h-[min(75vh,48rem)]' },
      full: { content: 'h-[80vh] max-h-[80vh]' },
      screen: { content: 'h-[96vh] max-h-[96vh]' }
    }
  },
  defaultVariants: { placement: 'center' }
} as const
