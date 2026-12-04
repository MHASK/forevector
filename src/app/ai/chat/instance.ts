/**
 * Forevector: a chat with its own session, conversations and queue. The editor's chat is one,
 * on the document in front, its conversations keyed by that document (`use.ts`); Home's agent
 * pane has one keyed `home:<serverId>:<workspaceId>` or `home:device`, and each agent run one
 * keyed `task:<taskId>`, on the run's file. `ChatPanel.vue` shows the instance its parent
 * provides with `provideChatInstance`, else the editor's.
 */
import type { Chat } from '@ai-sdk/vue'
import { useEventListener } from '@vueuse/core'
import type { UIMessage } from 'ai'
import { hasInjectionContext, inject, markRaw, provide, shallowRef, type InjectionKey } from 'vue'

import { IS_BROWSER } from '@open-pencil/core/constants'

import { resumingAgent } from '@/app/ai/agents/acp/session'
import { createConversationHistory } from '@/app/ai/chat/history/controller'
import { conversationTitle } from '@/app/ai/chat/history/title'
import { createMessageQueue, type MessageQueue } from '@/app/ai/chat/queue'
import {
  createChatSessionManager,
  type ChatToolset,
  type ChatTransportFactory
} from '@/app/ai/chat/session'
import {
  credentialsReady,
  isACPProvider,
  isConfigured,
  isHarnessProvider,
  providerID,
  registerAIChatEffects
} from '@/app/ai/chat/storage'
import { designModelProfile } from '@/app/ai/models'
import { exposeChatTransportOverride } from '@/app/browser-bridge'
import { getActiveEditorStore } from '@/app/editor/active-store'
import type { EditorStore } from '@/app/editor/session'
import { onBeforeReload } from '@/app/shell/reload'

export interface ChatInstanceOptions {
  /** The key the chat's conversations go by; the document's identity when left out. */
  conversationKey?: string
  /** What the chat's history names the place its conversations belong to. */
  conversationName?: () => string
  /** The editor the chat works on; the document in front when left out. */
  editor?: () => EditorStore
  /** The chat's tools and prompt; the design tools on its editor's document when left out. */
  toolset?: ChatToolset
  /** The chat's waiting messages; a queue of its own when left out. */
  queue?: MessageQueue
  /** Whether a reply that ends notifies, as the editor's and Home's chats do. */
  notifyReplies?: boolean
  /**
   * The chat's lane in its document, so it replies beside the other chats there, each reply a run
   * of its own (`reply/run.ts`); an agent run's chat is its task's lane. `laneTask` is the task
   * its agent says it works on.
   */
  lane?: string
  laneTask?: () => string | undefined
  /**
   * Whether something else sends the chat's waiting messages now, as an agent run does while it
   * goes: a panel showing the chat then queues what the person writes and sends nothing itself.
   */
  sendsQueue?: () => boolean
}

function createInstance(options: ChatInstanceOptions) {
  const getEditor = options.editor ?? getActiveEditorStore
  const queue = options.queue ?? createMessageQueue()
  const key = options.conversationKey ?? null
  const session = createChatSessionManager({
    isConfigured,
    isACPProvider,
    isHarnessProvider,
    providerID,
    credentialsReady,
    getActiveEditorStore: getEditor,
    toolset: options.toolset,
    yieldWhen: queue.hasSteeringMessage,
    notifyReplies: options.notifyReplies,
    lane: options.lane,
    laneTask: options.laneTask
  })
  const name = options.conversationName
  const history = createConversationHistory({
    profileId: () => designModelProfile.value?.id ?? null,
    getEditor,
    ensureChat: session.ensureChat,
    resetChat: session.resetChat,
    backend: () => {
      if (isACPProvider.value) return 'acp'
      return isHarnessProvider.value ? 'harness' : 'direct'
    },
    resumingAgent: () => resumingAgent(providerID.value),
    title: conversationTitle,
    ...(key !== null && { identity: () => ({ id: key, name: name?.() ?? key }) })
  })
  /** The chat the instance last opened, so a panel shown later picks up a reply in progress. */
  const liveChat = shallowRef<Chat<UIMessage> | null>(null)
  async function ensureChat(): Promise<Chat<UIMessage> | null> {
    const chat = await history.ensureChat()
    if (chat) liveChat.value = markRaw(chat)
    return chat
  }
  async function resetChat(): Promise<void> {
    liveChat.value = null
    await history.newChat()
  }
  return {
    /** The fixed conversation key, or null for the editor's chat, keyed by its document. */
    key,
    /** Whether the chat follows the tab in front, as only the editor's does. */
    followsActiveTab: options.editor === undefined,
    getEditor,
    queue,
    /** The chat's lane in its document (`reply/run.ts`); undefined for the editor's chat. */
    lane: options.lane,
    sendsQueue: options.sendsQueue ?? (() => false),
    history,
    liveChat,
    ensureChat,
    resetChat,
    compactAgent: session.compactAgent,
    failure: session.failure,
    clearFailure: session.clearFailure,
    markTransportDirty: session.markTransportDirty,
    setOverrideTransport: session.setOverrideTransport
  }
}

export type AIChatInstance = ReturnType<typeof createInstance>

const instances = new Set<AIChatInstance>()
let overrideTransport: ChatTransportFactory | null = null

/** Makes a chat instance; `disposeChatInstance` ends it. */
export function createChatInstance(options: ChatInstanceOptions = {}): AIChatInstance {
  const instance = createInstance(options)
  if (overrideTransport) instance.setOverrideTransport(overrideTransport)
  instances.add(instance)
  return instance
}

/** Stops the instance's reply, saves its conversation, and forgets it. */
export async function disposeChatInstance(instance: AIChatInstance): Promise<void> {
  instances.delete(instance)
  await instance.history.dispose()
}

// A change to the model or its keys rebuilds every chat's transport before its next message.
registerAIChatEffects(() => {
  for (const instance of instances) instance.markTransportDirty()
})

// Stop the replies and save the conversations before the page goes. An announced reload waits
// for them; `pagehide` cannot, so other reloads save what they can.
onBeforeReload(({ asks }) =>
  // When leaving asks first, the conversations are saved before the question and the chats keep
  // running for a user who stays; leaving stops the replies from `pagehide`.
  Promise.all(
    [...instances].map((instance) => (asks ? instance.history.flush() : instance.history.dispose()))
  ).then(() => undefined)
)
if (IS_BROWSER) {
  useEventListener(window, 'pagehide', (event) => {
    // A page kept for back navigation comes back with its chats.
    if (event.persisted) return
    for (const instance of instances) void instance.history.dispose()
  })
  // A test's scripted transport answers every chat, the editor's, Home's and agent runs'.
  exposeChatTransportOverride((factory) => {
    overrideTransport = factory
    for (const instance of instances) instance.setOverrideTransport(factory)
  })
}

const CHAT_INSTANCE: InjectionKey<AIChatInstance> = Symbol('chat-instance')

/** Shows `instance` in the chat panels of this component's subtree. */
export function provideChatInstance(instance: AIChatInstance): void {
  provide(CHAT_INSTANCE, instance)
}

/** The instance a chat panel shows: the one its parent provides, else `fallback`. */
export function injectChatInstance(fallback: AIChatInstance): AIChatInstance {
  return (hasInjectionContext() ? inject(CHAT_INSTANCE, null) : null) ?? fallback
}
