/**
 * Running the capture in a tab the extension was given, by a click on it or one of its keys
 * (`activeTab`): the capture script first, then a call to what it left in the page.
 */
import { CAPTURE_GLOBAL, type CaptureAPI, type CopyOutcome } from './capture/api'

/** The capture script as the build writes it beside this one. */
const CAPTURE_SCRIPT = 'capture.js'

/** The tab's page could not be reached, as browser pages and the extension store cannot. */
export class RestrictedPageError extends Error {
  constructor(cause: unknown) {
    super('This page cannot be captured', { cause })
    this.name = 'RestrictedPageError'
  }
}

async function inject(tabId: number): Promise<void> {
  try {
    await chrome.scripting.executeScript({ target: { tabId }, files: [CAPTURE_SCRIPT] })
  } catch (error) {
    throw new RestrictedPageError(error)
  }
}

/** Copies the tab's whole page; with `note`, the page says how it went. */
export async function copyPageIn(tabId: number, note = false): Promise<CopyOutcome> {
  await inject(tabId)
  const results = await chrome.scripting.executeScript({
    target: { tabId },
    // Runs in the page, so it names the capture by the name it is given, not by an import.
    func: (name: string, withNote: boolean): Promise<CopyOutcome> | CopyOutcome => {
      const found: unknown = Reflect.get(globalThis, name)
      if (typeof found !== 'object' || found === null || !('copyPage' in found)) {
        return { ok: false, reason: 'failed' }
      }
      return (found as CaptureAPI).copyPage({ note: withNote })
    },
    args: [CAPTURE_GLOBAL, note]
  })
  return results.at(0)?.result ?? { ok: false, reason: 'failed' }
}

/** Starts picking an element in the tab's page. */
export async function pickIn(tabId: number): Promise<void> {
  await inject(tabId)
  await chrome.scripting.executeScript({
    target: { tabId },
    func: (name: string) => {
      const found: unknown = Reflect.get(globalThis, name)
      if (typeof found === 'object' && found !== null && 'pickElement' in found) {
        ;(found as CaptureAPI).pickElement()
      }
    },
    args: [CAPTURE_GLOBAL]
  })
}
