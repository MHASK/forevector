/**
 * Puts a capture on the clipboard, as HTML and as text alike: Tomadora's desktop app reads the
 * clipboard's text only, and a browser may clean copied HTML of the marker on the way.
 *
 * The copy runs in the page through `document.execCommand('copy')`, which the extension's
 * `clipboardWrite` permission allows with or without a click in the page; the asynchronous
 * clipboard is the fallback, for a page that has the focus.
 */

/** Whether the capture reached the clipboard. */
export async function writeCapture(document: Document, markup: string): Promise<boolean> {
  const copy = { written: false }
  const onCopy = (event: ClipboardEvent) => {
    if (!event.clipboardData) return
    event.clipboardData.setData('text/html', markup)
    event.clipboardData.setData('text/plain', markup)
    event.preventDefault()
    // The page's own copy handlers would put their text in place of the capture.
    event.stopImmediatePropagation()
    copy.written = true
  }
  document.addEventListener('copy', onCopy, true)
  try {
    if (document.execCommand('copy') && copy.written) return true
  } catch (error) {
    console.warn('[Tomadora Capture] Copying failed; trying the clipboard instead.', error)
  } finally {
    document.removeEventListener('copy', onCopy, true)
  }
  const view = document.defaultView
  if (!view?.navigator.clipboard || typeof view.ClipboardItem !== 'function') return false
  try {
    await view.navigator.clipboard.write([
      new view.ClipboardItem({
        'text/html': new Blob([markup], { type: 'text/html' }),
        'text/plain': new Blob([markup], { type: 'text/plain' })
      })
    ])
    return true
  } catch {
    return false
  }
}
