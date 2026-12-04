/**
 * The editor page's script: frames the web app with this page's origin as its embedder, connects
 * to it through `@open-pencil/embed`, and relays between the app and the extension. The app's
 * messages are heard only from the app's origin and frame (`connectOpenPencil`); the extension's
 * only from this page's own origin, which is where the editor posts them from.
 */
import { withQuery } from 'ufo'

import { connectOpenPencil, type OpenPencilEditor } from '@open-pencil/embed'
import { errorMessage } from '@open-pencil/std/errors'

import { readHostMessage, type HeardHostMessage, type ViewMessage } from '../messages'

/** How long the app may take to answer before the page says it is not answering. */
const UNREACHABLE_AFTER_MS = 15_000

// oxlint-disable-next-line @open-pencil/structure/no-mixed-case-acronym-identifiers -- VS Code's own name.
const host = acquireVsCodeApi()
// oxlint-disable-next-line unicorn/require-post-message-target-origin -- VS Code's webview API takes no origin.
const tell = (message: ViewMessage) => host.postMessage(message)

function showStatus(text: string | null): void {
  const status = document.getElementById('status')
  if (!status) return
  status.hidden = text === null
  if (text !== null) status.textContent = text
}

/** Saves the app asked for, waiting for the extension to keep them. */
const saves = new Map<number, { resolve: () => void; reject: (error: Error) => void }>()
let nextSave = 1

function keep(file: File): Promise<void> {
  const id = nextSave++
  return file.arrayBuffer().then(
    (buffer) =>
      new Promise<void>((resolve, reject) => {
        saves.set(id, { resolve, reject })
        tell({ type: 'save', id, bytes: new Uint8Array(buffer) })
      })
  )
}

async function answer(editor: OpenPencilEditor, message: HeardHostMessage): Promise<void> {
  switch (message.type) {
    case 'open':
      try {
        const file = new File([Uint8Array.from(message.bytes)], message.name)
        await editor.open(file, { save: true })
        tell({ type: 'opened' })
      } catch (error) {
        tell({ type: 'open-failed', message: errorMessage(error) })
      }
      return
    case 'export':
      try {
        const file = await editor.export()
        tell({ type: 'exported', id: message.id, bytes: new Uint8Array(await file.arrayBuffer()) })
      } catch (error) {
        tell({ type: 'export-failed', id: message.id, message: errorMessage(error) })
      }
      return
    case 'saved':
      saves.get(message.id)?.resolve()
      saves.delete(message.id)
      return
    case 'save-failed':
      saves.get(message.id)?.reject(new Error(message.message))
      saves.delete(message.id)
  }
}

async function start(address: string): Promise<void> {
  const { body } = document
  const frame = document.createElement('iframe')
  frame.title = 'Tomadora'
  frame.allow = 'clipboard-read; clipboard-write'
  frame.src = withQuery(address, { embedder: location.origin })
  body.append(frame)
  // Still waiting after this, and still connecting if the app starts later.
  const patience = setTimeout(
    () => showStatus(body.dataset.unreachable ?? null),
    UNREACHABLE_AFTER_MS
  )
  const editor = await connectOpenPencil(frame, {
    save: async ({ file }) => {
      await keep(file)
      return {}
    }
  })
  clearTimeout(patience)
  showStatus(null)
  editor.on('edited', ({ edited }) => tell({ type: 'edited', edited }))
  // The app started again inside the frame, as after a reload: it needs the document again.
  editor.on('ready', () => tell({ type: 'connected' }))
  window.addEventListener('message', (event) => {
    if (event.origin !== location.origin) return
    const message = readHostMessage(event.data)
    if (message) void answer(editor, message)
  })
  tell({ type: 'connected' })
}

const address = document.body.dataset.appUrl
if (address) void start(address)
