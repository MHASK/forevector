import { useLocalStorage } from '@vueuse/core'
import { computed, toValue, watch, type MaybeRefOrGetter } from 'vue'

import {
  CHAT_DRAFT_PREFIX,
  CHAT_HISTORY_PREFIX,
  composerKey,
  parseHistory,
  pushHistory
} from './drafts'
import { createPromptRecall, type RecallStep } from './recall'

/** Storage written only by this composer, and read back only when the conversation changes. */
const OWN_KEYS = { listenToStorageChanges: false, writeDefaults: false } as const

/**
 * Forevector: what the chat composer remembers of a conversation, as Aura's does: the message half
 * typed in it, kept as it changes and brought back when the conversation is shown again, and the
 * messages sent in it, walked with the arrow keys. A conversation nothing has been sent in yet is
 * not kept by the chat, so a reload starts another; its draft is also kept in the chat's own
 * new-message slot, which a new conversation opens with.
 */
export function useComposerMemory(options: {
  /** The conversation shown; null before the chat has one. */
  conversation: MaybeRefOrGetter<string | null>
  /** Whether nothing has been sent in it yet. */
  empty: MaybeRefOrGetter<boolean>
  /** The chat's name for its new-message slot, such as Home's pane or the editor's chat. */
  slot: string
  /** Puts a draft in the field when another conversation is shown. */
  restore: (draft: string) => void
}) {
  const recall = createPromptRecall()
  /** Conversations sent in since they were shown, before the chat's own record says so. */
  const sentIn = new Set<string>()
  const conversation = () => toValue(options.conversation)
  const fresh = () => {
    const id = conversation()
    return id === null || (toValue(options.empty) && !sentIn.has(id))
  }

  const freshKey = composerKey(CHAT_DRAFT_PREFIX, `new:${options.slot}`)
  const freshDraft = useLocalStorage<string | null>(freshKey, null, OWN_KEYS)
  const draft = useLocalStorage<string | null>(
    computed(() => {
      const id = conversation()
      return id === null ? freshKey : composerKey(CHAT_DRAFT_PREFIX, id)
    }),
    null,
    OWN_KEYS
  )
  const ring = useLocalStorage<string[]>(
    computed(() => composerKey(CHAT_HISTORY_PREFIX, conversation() ?? `new:${options.slot}`)),
    [],
    { ...OWN_KEYS, serializer: { read: parseHistory, write: (value) => JSON.stringify(value) } }
  )

  /** The conversation's draft, or the new-message slot's while nothing has been sent in it. */
  function stored(): string {
    return draft.value || (fresh() ? freshDraft.value : null) || ''
  }

  // After the storage has followed the conversation to its keys.
  watch(
    conversation,
    () => {
      recall.reset()
      options.restore(stored())
    },
    { flush: 'post' }
  )

  return {
    /** The draft of the conversation shown now, for the field to open with. */
    initial: stored,
    /** Keeps the field's text as the conversation's draft; empty drops it. */
    save(text: string) {
      draft.value = text || null
      if (fresh()) freshDraft.value = text || null
    },
    /** A message went out: it joins the ring, the drafts it came from go, and any walk ends. */
    sent(text: string) {
      ring.value = pushHistory(ring.value, text)
      draft.value = null
      freshDraft.value = null
      const id = conversation()
      if (id !== null) sentIn.add(id)
      recall.reset()
    },
    step: (direction: 'up' | 'down', current: string): RecallStep | null =>
      recall.step(direction, ring.value, current)
  }
}
