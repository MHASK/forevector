import { useFileDialog } from '@vueuse/core'
import { onBeforeUnmount, shallowRef } from 'vue'

import { MAX_COMMENT_IMAGES } from '@open-pencil/scene-graph/comments'
import { useMessages } from '@open-pencil/vue/i18n'

import { isAttachableImageFile } from '@/app/ai/attachment/image/prepare'
import {
  commentImageRoom,
  CommentImageTooLargeError,
  prepareCommentImage,
  releaseCommentImageDrafts,
  type CommentImageDraft
} from '@/app/forevector/comments/images'
import { toast } from '@/app/shell/ui'

/**
 * Forevector: the pictures a comment's composer holds until it sends: picked with its image
 * button, pasted, or dropped, each shrunk to fit (`forevector/comments/images.ts`), at most
 * `MAX_COMMENT_IMAGES`. What it sends is taken; the rest are released with the composer.
 */
export function useCommentImages() {
  const messages = useMessages('comments')
  const images = shallowRef<CommentImageDraft[]>([])
  const preparing = shallowRef(0)
  const dialog = useFileDialog({
    accept: 'image/png,image/jpeg,image/webp,image/svg+xml',
    multiple: true,
    reset: true
  })

  async function add(files: readonly File[]): Promise<void> {
    const wanted = files.filter(isAttachableImageFile)
    const room = commentImageRoom(images.value.length + preparing.value)
    if (wanted.length > room) toast.error(messages.value.imageLimit({ count: MAX_COMMENT_IMAGES }))
    for (const file of wanted.slice(0, room)) {
      preparing.value++
      try {
        const draft = await prepareCommentImage(file)
        images.value = [...images.value, draft]
      } catch (error) {
        toast.error(
          error instanceof CommentImageTooLargeError
            ? messages.value.imageTooLarge
            : messages.value.imageFailed
        )
      } finally {
        preparing.value--
      }
    }
  }

  dialog.onChange((files) => {
    if (files) void add([...files])
    dialog.reset()
  })

  function remove(id: string): void {
    const removed = images.value.filter((image) => image.id === id)
    images.value = images.value.filter((image) => image.id !== id)
    releaseCommentImageDrafts(removed)
  }

  /** The pictures to send; the composer holds none after. */
  function take(): CommentImageDraft[] {
    const taken = images.value
    images.value = []
    return taken
  }

  function clear(): void {
    releaseCommentImageDrafts(take())
  }

  /** The image files a paste or drop carries, if any. */
  function filesOf(data: DataTransfer | null): File[] {
    return [...(data?.files ?? [])].filter(isAttachableImageFile)
  }

  onBeforeUnmount(clear)

  return { images, preparing, add, remove, take, clear, filesOf, pick: () => dialog.open() }
}
