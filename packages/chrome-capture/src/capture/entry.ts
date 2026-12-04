/**
 * The script the extension runs in the tab it was given, when someone clicks it or presses one of
 * its keys: it leaves its `CaptureAPI` on its own view of the page (`./api.ts`), which the popup
 * and the background then call. Running it again keeps the first one.
 */
import { CAPTURE_GLOBAL, type CaptureAPI, type CopyOutcome } from './api'
import { writeCapture } from './clipboard'
import { showNote, startPicker } from './picker'
import { CaptureTooLargeError, captureElement, capturePage, type Capture } from './serialize'

function message(name: string): string {
  return chrome.i18n.getMessage(name) || name
}

async function copy(take: () => Capture): Promise<CopyOutcome> {
  let captured: Capture
  try {
    captured = take()
  } catch (error) {
    if (error instanceof CaptureTooLargeError) return { ok: false, reason: 'too-large' }
    return { ok: false, reason: 'failed', message: error instanceof Error ? error.message : '' }
  }
  const { markup, meta } = captured
  if (await writeCapture(document, markup)) return { ok: true, copied: true, scope: meta.scope }
  return { ok: true, copied: false, scope: meta.scope, markup }
}

function noteFor(outcome: CopyOutcome): string {
  if (!outcome.ok)
    return message(outcome.reason === 'too-large' ? 'statusTooLarge' : 'statusFailed')
  return message(outcome.copied ? 'statusCopied' : 'statusFailed')
}

const api: CaptureAPI = {
  async copyPage({ note = false } = {}) {
    const outcome = await copy(() => capturePage(document))
    if (note) showNote(document, noteFor(outcome))
    return outcome
  },
  pickElement() {
    startPicker(document, {
      hint: message('pickerHint'),
      onPick: async (element) =>
        showNote(document, noteFor(await copy(() => captureElement(element))))
    })
  }
}

if (Reflect.get(globalThis, CAPTURE_GLOBAL) === undefined)
  Reflect.set(globalThis, CAPTURE_GLOBAL, api)
