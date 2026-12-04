import type { EditorStore } from '@/app/editor/active-store'
import type { PlayerRequest } from '@/app/forevector/prototype/player/open'
import {
  prototypeLinkFor,
  type PrototypeLinkProblem,
  type PrototypeLinkResult
} from '@/app/forevector/prototype/viewer'
import { notificationMessages } from '@/app/i18n/notifications'
import { toast } from '@/app/shell/ui'
import { writeTauriClipboardText } from '@/app/tauri/clipboard'
import { isTauri } from '@/app/tauri/env'

import { usePrototypeLabels } from './labels'

/**
 * Copies text still being worked out. Browsers take a clipboard write only during the click, so
 * the write starts at once with a promise of the text, as `copyPendingText` does.
 */
async function writePending(text: Promise<string>): Promise<void> {
  if (isTauri()) {
    await writeTauriClipboardText(await text)
    return
  }
  if (typeof ClipboardItem === 'undefined') return navigator.clipboard.writeText(await text)
  const blob = text.then((value) => new Blob([value], { type: 'text/plain' }))
  await navigator.clipboard.write([new ClipboardItem({ 'text/plain': blob })])
}

/**
 * Forevector: Copy prototype link, for the Play menu and the player's bar: the file's prototype
 * link from a frame, the file shared into a room first when it is in none, as Share does.
 */
export function useCopyPrototypeLink() {
  const { t } = usePrototypeLabels()

  const problems = (): Record<PrototypeLinkProblem, string> => ({
    'not-set-up': t.value.prototypeLinkNotSetUp,
    'server-room': t.value.prototypeLinkServerRoom,
    'no-frame': t.value.nothingToPresent
  })

  async function copy(link: Promise<PrototypeLinkResult>): Promise<void> {
    const url = link.then((result) =>
      result.ok ? result.url : Promise.reject(new Error(result.problem))
    )
    try {
      await writePending(url)
      toast.info(t.value.prototypeLinkCopied)
    } catch (error) {
      const result = await link
      if (!result.ok) {
        toast.info(problems()[result.problem])
        return
      }
      console.warn('Copy prototype link failed', error)
      toast.error(notificationMessages.get().clipboardAccessBlocked)
    }
  }

  return {
    /** Copies the link of the file in `store`, from `request`'s frame or the player's start. */
    copyFor: (store: EditorStore, request: PlayerRequest | null = null) =>
      copy(prototypeLinkFor(store, request)),
    t
  }
}
