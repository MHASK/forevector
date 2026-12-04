/**
 * Forevector: a task's details over Home, Aura's `FullscreenOverlay` (aura-shell
 * `components/FullscreenOverlay.tsx`, `components/ui/focus-overlay.css:1-26`) value for value:
 * - `overlay`: the dialog's own dim (`.ui-focus-backdrop`, `--fv-backdrop`), which a click does not
 *   close; Escape and the Esc chip are the way out.
 * - `content`: `.ui-focus-panel`, the dialog's panel inset 8 from the window rather than centred,
 *   with its hairline, radius 8 and depth (`--fv-dialog-shadow`), on the ground colour; the detail
 *   (`detail.ts`) fills it.
 */
export default {
  slots: {
    overlay: '',
    content: 'inset-2 h-auto max-h-none w-auto translate-x-0 translate-y-0 bg-canvas'
  }
} as const
