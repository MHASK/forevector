/**
 * Forevector, Wave 1: steering an agent run. What the person writes to a run while it works, from
 * its composer in the agent pane or in the task, waits in its chat's queue: a steer ends the
 * agent's turn once its current tool calls finish (the chat's `yieldWhen`), a follow-up waits
 * until its work is done. The run sends what waits after each reply (`runs.ts`), one message per
 * reply, steering first, as the chat panel sends a message, so its edits stay the run's.
 */
import type { Chat } from '@ai-sdk/vue'
import type { UIMessage } from 'ai'
import { computed, shallowRef } from 'vue'

import { messageStores } from '@open-pencil/vue/i18n'

import type { AIChatInstance } from '@/app/ai/chat/instance'
import type { QueuedMessageKind } from '@/app/ai/chat/queue'
import { useChatSubmission } from '@/app/ai/chat/submission/use'
import type { EditorStore } from '@/app/editor/session'

/** What a message that could not be sent says, as the chat panel words it. */
function submissionMessages() {
  const ai = messageStores.ai.get()
  return {
    openSettings: ai.openProviderSettingsAction,
    requestFailed: ai.chatRequestFailed,
    visionUnavailable: ai.visionModelUnavailable,
    cloudUnavailable: ai.chatCloudUnavailable,
    runSetup: ai.aiSetupRun,
    agentSetup: {
      'companion-missing': ai.chatPiCompanionMissing,
      'companion-outdated': ai.chatPiCompanionOutdated,
      'mcp-outdated': ai.chatMCPOutdated,
      'pi-sign-in': ai.chatPiSignIn,
      'pi-model': ai.chatPiModel
    }
  }
}

/** Sends what waits in `instance`'s queue on `chat`, until none waits or the run `ended`. */
export async function sendWaiting(options: {
  instance: AIChatInstance
  chat: Chat<UIMessage>
  store: EditorStore
  lane: string
  ended: () => boolean
}): Promise<void> {
  const { instance, chat } = options
  const submission = useChatSubmission({
    chat: shallowRef(chat),
    ensureChat: instance.ensureChat,
    flush: instance.history.flush,
    clearFailure: instance.clearFailure,
    getEditor: () => options.store,
    messages: computed(submissionMessages),
    reportError: (message) => console.warn('[Agent run]', message),
    openModelSettings: () => undefined,
    openSetup: () => undefined,
    lane: options.lane
  })
  for (;;) {
    if (options.ended() || chat.status === 'error') return
    const next = instance.queue.takeNextMessage()
    if (!next) return
    await submission.submit(next)
  }
}

/** Puts `text` in `instance`'s queue as a steer or a follow-up; false when there is none. */
export function enqueueSteer(
  instance: AIChatInstance,
  text: string,
  kind: QueuedMessageKind
): boolean {
  const message = text.trim()
  if (!message) return false
  instance.queue.enqueueMessage(
    { modelText: message, displayText: message, images: [], nodes: [] },
    kind
  )
  return true
}

/** The newest message waiting in `instance`'s queue, as the person wrote it. */
export function lastWaiting(instance: AIChatInstance): string | null {
  return instance.queue.queuedMessages.value.at(-1)?.submission.displayText ?? null
}
