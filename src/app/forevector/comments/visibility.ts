/**
 * Forevector: ⇧C shows or hides the comments on the canvas and says which with a toast, "Comments
 * hidden" or "Comments shown", as the measured reference does (plans/figma-comments-spec.md §1.1).
 * Pressing it again replaces the last one rather than stacking another.
 */
import { messageStores } from '@open-pencil/vue/i18n'

import { useComments } from '@/app/comments/use'
import { toast } from '@/app/shell/ui'

export function toggleCommentsWithToast(): void {
  const comments = useComments()
  const shown = !comments.showOnCanvas.value
  comments.toggleOnCanvas()
  const text = messageStores['comments/canvas'].get()
  const said = new Set<string>([text.commentsHidden, text.commentsShown])
  for (const entry of toast.toasts.value) if (said.has(entry.message)) toast.remove(entry.id)
  toast.info(shown ? text.commentsShown : text.commentsHidden)
}
