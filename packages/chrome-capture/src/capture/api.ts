/**
 * What the capture script leaves in the page for the popup and the background to call
 * (`./entry.ts`), under `CAPTURE_GLOBAL` on the extension's own view of the page.
 */

/** The name the capture script is reached by in the page. */
export const CAPTURE_GLOBAL = 'tomadoraCapture'

/** A capture's scope: the whole page, or one element. */
export type CaptureScope = 'page' | 'element'

/** How a copy went: copied, or held for the popup to copy, or why not. */
export type CopyOutcome =
  | { ok: true; copied: true; scope: CaptureScope }
  | { ok: true; copied: false; scope: CaptureScope; markup: string }
  | { ok: false; reason: 'too-large' | 'failed'; message?: string }

export interface CaptureAPI {
  /** Copies the whole page; with `note`, says how it went at the top of the page too. */
  copyPage(options?: { note?: boolean }): Promise<CopyOutcome>
  /** Starts picking an element, which is copied once clicked. */
  pickElement(): void
}
