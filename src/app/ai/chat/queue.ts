import { computed, shallowRef, type ComputedRef } from 'vue'

import { revokeImagePreviewURL } from '@/app/ai/attachment/image/prepare'
import type { ChatSubmission } from '@/app/ai/chat/submission/types'

/**
 * How a message written while the agent works reaches it, as in pi: `steer` goes in as soon as
 * the current tool calls finish, and `follow-up` waits until the agent has finished all work.
 * An agent that cannot take a message mid-turn gets either once its turn ends.
 */
export type QueuedMessageKind = 'steer' | 'follow-up'

export interface QueuedMessage {
  id: string
  kind: QueuedMessageKind
  submission: ChatSubmission
}

/** One chat's waiting messages. Forevector: each chat instance (`instance.ts`) has its own. */
export interface MessageQueue {
  /** Messages the person wrote while the agent was working, in the order they wrote them. */
  readonly queuedMessages: ComputedRef<readonly QueuedMessage[]>
  /** Whether a message is waiting to go in mid-turn; the built-in chat ends its run for it. */
  hasSteeringMessage: () => boolean
  enqueueMessage: (submission: ChatSubmission, kind: QueuedMessageKind) => void
  /** The next message to send: steering first, then follow-ups, each in the order written. */
  takeNextMessage: () => ChatSubmission | null
  /** Takes every queued message back, oldest first, so the person can edit them. */
  takeBackMessages: () => ChatSubmission[]
  removeQueuedMessage: (id: string) => void
  /** Drops the queue, as when the conversation changes underneath it. */
  clearQueuedMessages: () => void
}

export function createMessageQueue(): MessageQueue {
  const items = shallowRef<readonly QueuedMessage[]>([])

  function removeQueuedMessage(id: string): void {
    const removed = items.value.find((item) => item.id === id)
    if (!removed) return
    items.value = items.value.filter((item) => item !== removed)
    for (const image of removed.submission.images) revokeImagePreviewURL(image.previewURL)
  }

  return {
    queuedMessages: computed(() => items.value),
    hasSteeringMessage: () => items.value.some((item) => item.kind === 'steer'),
    enqueueMessage(submission, kind) {
      items.value = [...items.value, { id: crypto.randomUUID(), kind, submission }]
    },
    takeNextMessage() {
      const next = items.value.find((item) => item.kind === 'steer') ?? items.value.at(0)
      if (!next) return null
      items.value = items.value.filter((item) => item !== next)
      return next.submission
    },
    takeBackMessages() {
      const taken = items.value.map((item) => item.submission)
      items.value = []
      return taken
    },
    removeQueuedMessage,
    clearQueuedMessages() {
      for (const item of items.value) removeQueuedMessage(item.id)
    }
  }
}

/** The editor chat's queue. */
const editorQueue = createMessageQueue()

export const queuedMessages = editorQueue.queuedMessages
export const hasSteeringMessage = editorQueue.hasSteeringMessage
export const enqueueMessage = editorQueue.enqueueMessage
export const takeNextMessage = editorQueue.takeNextMessage
export const takeBackMessages = editorQueue.takeBackMessages
export const removeQueuedMessage = editorQueue.removeQueuedMessage
export const clearQueuedMessages = editorQueue.clearQueuedMessages

/** The editor chat's queue as a whole, which its chat instance hands out. */
export const editorMessageQueue: MessageQueue = editorQueue
