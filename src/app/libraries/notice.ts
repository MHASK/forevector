import type { EditorStore } from '@/app/editor/session'
import { useLibraryService } from '@/app/libraries/service'
import { onTabDocumentShown } from '@/app/tabs/open/show'

/**
 * Reads, once a document is open, whether libraries it uses published something newer; nothing
 * changes in the document until the person reviews it. Forevector: no toast as the file opens;
 * the updates read here mark the Assets panel's libraries button with their count
 * (`useLibraryEntry`), which opens the review.
 */
async function noticeLibraryUpdates(editor: EditorStore): Promise<void> {
  if (![...editor.graph.enabledLibraries.values()].some((binding) => binding.enabled)) return
  const service = useLibraryService()
  // A Cloud document reads its own workspace's libraries.
  service.bindEditor(editor)
  // A library that can't be read now is reported when the person opens the libraries.
  await service.refresh(editor).catch(() => false)
}

/** Watches documents opening for library updates; returns what stops it. */
export function watchLibraryUpdatesOnOpen(): () => void {
  const { off } = onTabDocumentShown((editor) => {
    void noticeLibraryUpdates(editor)
  })
  return off
}
