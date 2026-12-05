import { createPageLayouts, type Editor } from '@onnich/core'
import { documentThumbnailSubject } from '@onnich/core/io/formats/fig'

/**
 * Draws the cover of a document's recovery copies with `draw`, again only once the cover page
 * changed, not for each copy: drawing it costs as much as writing the copy. Null until `draw`
 * gives a cover, such as before the document has a canvas to draw it with. `draw`
 * takes slices of the main thread, so the page may change while it draws; a change meanwhile
 * has the next copy draw it again.
 */
export function createRecoveryCover(editor: Editor, draw: () => Promise<Uint8Array | null>) {
  const coverPages = createPageLayouts(editor)
  let last: { pageId: string; nodeIds: string; bytes: Uint8Array } | null = null

  return async (): Promise<Uint8Array | null> => {
    const subject = documentThumbnailSubject(editor.graph)
    if (!subject) return null
    const { pageId } = subject
    // Choosing another thumbnail changes what the cover shows without changing its page.
    const nodeIds = subject.nodeIds?.join(',') ?? ''
    if (last?.pageId === pageId && last.nodeIds === nodeIds && coverPages.isCurrent(pageId))
      return last.bytes
    // Recorded as the drawing starts, so a change while it draws is not taken as drawn.
    coverPages.record(pageId)
    const bytes = await draw()
    last = bytes ? { pageId, nodeIds, bytes } : null
    return bytes
  }
}
