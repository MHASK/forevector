/**
 * Forevector: "Fix with agent" as a comment's menus and card offer it (`fix.ts`): only on an open
 * thread, in a tab that can edit and comment, with a model set up; hidden otherwise.
 */
import type { CommentThread } from '@open-pencil/scene-graph'
import { errorMessage } from '@open-pencil/std/errors'

import { isConfigured } from '@/app/ai/chat/storage'
import { useComments } from '@/app/comments/use'
import { useActiveEditorStoreRef } from '@/app/editor/active-store'
import { toast } from '@/app/shell/ui'

import { canFixWithAgent, fixWithAgent } from './fix'

export function useCommentFix() {
  const store = useActiveEditorStoreRef()
  const comments = useComments()

  function canFix(thread: Pick<CommentThread, 'resolved' | 'deleted'>): boolean {
    return (
      comments.canComment.value && canFixWithAgent(store.value?.state, thread, isConfigured.value)
    )
  }

  async function fix(threadId: string): Promise<void> {
    try {
      await fixWithAgent(threadId, comments.author.value)
    } catch (error) {
      toast.error(errorMessage(error))
    }
  }

  return { canFix, fix }
}
