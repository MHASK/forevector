import { shallowRef } from 'vue'

import { closeNoteOf } from '@/app/forevector/close-note'
import { IS_TAURI } from '@/constants'

import { confirmDocumentClose, type ClosableDocument, type CloseChoice } from './controller'
import { chooseNativeDocumentClose } from './native'

// Forevector: `note` is a line about the document, as a branch's work not yet merged (close-note.ts).
export const closePrompt = shallowRef<{ documentName: string; note?: string | null } | null>(null)
let resolvePrompt: ((choice: CloseChoice) => void) | null = null
let pending = Promise.resolve()

export function answerClosePrompt(choice: CloseChoice): void {
  const resolve = resolvePrompt
  resolvePrompt = null
  closePrompt.value = null
  resolve?.(choice)
}

export function requestDocumentClose(document: ClosableDocument, documentName: string) {
  const result = pending.then(() =>
    confirmDocumentClose(document, async () => {
      const note = closeNoteOf(document)
      if (IS_TAURI) return chooseNativeDocumentClose(documentName, undefined, note)
      return new Promise<CloseChoice>((resolve) => {
        resolvePrompt = resolve
        closePrompt.value = { documentName, note }
      })
    })
  )
  pending = result.then(
    () => undefined,
    () => undefined
  )
  return result
}
