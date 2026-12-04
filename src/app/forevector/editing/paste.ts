import type { EditorStore } from '@/app/editor/active-store'
import { pasteClipboardHTML } from '@/app/editor/clipboard/paste/content'
import { readClipboardHTML } from '@/app/editor/clipboard/read'
import { notificationMessages } from '@/app/i18n/notifications'
import { toast } from '@/app/shell/ui'

/**
 * Paste over selection, as in Figma: the copied layers go on top of the selection, beside it
 * rather than inside a selected frame, at its x and y. With nothing selected it pastes as usual.
 */
export async function pasteClipboardOver(store: EditorStore) {
  try {
    const html = await readClipboardHTML()
    if (!html) {
      toast.error(notificationMessages.get().clipboardMissingDesignData)
      return
    }
    await pasteClipboardHTML(store, html, undefined, { overSelection: true })
  } catch (error) {
    console.warn('Paste over selection failed', error)
    toast.error(notificationMessages.get().clipboardAccessBlocked)
  }
}
