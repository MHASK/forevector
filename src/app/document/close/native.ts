import { message } from '@tauri-apps/plugin-dialog'
import type { MessageDialogOptions, MessageDialogResult } from '@tauri-apps/plugin-dialog'

import { messageStores } from '@open-pencil/vue/i18n'

import type { CloseChoice } from './controller'

export type NativeMessageDialog = (
  message: string,
  options?: MessageDialogOptions
) => Promise<MessageDialogResult>

/** Desktop uses the platform alert so the choice matches the rest of the operating system. */
export async function chooseNativeDocumentClose(
  documentName: string,
  show: NativeMessageDialog = message,
  // Forevector: a line about the document, as a branch's work not yet merged (close-note.ts).
  note: string | null = null
): Promise<CloseChoice> {
  const files = messageStores.files.get()
  const common = messageStores.common.get()
  const description = note
    ? `${files.saveBeforeClosingDescription}\n\n${note}`
    : files.saveBeforeClosingDescription
  const result = await show(description, {
    title: files.saveBeforeClosing({ name: documentName }),
    kind: 'warning',
    buttons: { yes: common.save, no: files.discard, cancel: common.cancel }
  })
  if (result === common.save) return 'save'
  if (result === files.discard) return 'discard'
  return 'cancel'
}
