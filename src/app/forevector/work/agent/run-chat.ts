/**
 * Forevector: an agent run's own chat (`runs.ts`), on its file, with the design tools there and
 * the work tools, in the run's lane of that document (`lanes.ts`). It stays after the run ends,
 * so its conversation can still be read on this device.
 */
import {
  createChatInstance,
  disposeChatInstance,
  type AIChatInstance
} from '@/app/ai/chat/instance'
import type { EditorStore } from '@/app/editor/session'

import { createWorkAITools } from '../tools/ai'
import type { WorkCall } from '../tools/ai'
import { appWorkHost } from '../tools/app-host'
import type { WorkApproval } from '../tools/host'
import type { Task, TaskId } from '../types'
import { useWorkStore } from '../use'
import { taskLane } from './lanes'

/** Each run's chat, kept after it ends so its conversation can still be read here. */
const conversations = new Map<TaskId, AIChatInstance>()

/** The key a run's own chat goes by, which its questions name to be asked in its transcript. */
export function runConversationKey(taskId: TaskId): string {
  return `task:${taskId}`
}

/** The run's conversation on this device, to show in the agent pane. */
export function runConversation(taskId: TaskId): AIChatInstance | null {
  return conversations.get(taskId) ?? null
}

/** A new chat for `task`'s run, in place of an earlier run's; it sends its queue while `sendsQueue`. */
export function runChat(
  task: Task,
  store: EditorStore,
  options: {
    sendsQueue: () => boolean
    approve: (approval: WorkApproval, call: WorkCall) => Promise<boolean>
  }
): AIChatInstance {
  const existing = conversations.get(task.id)
  if (existing) void disposeChatInstance(existing)
  const instance = createChatInstance({
    conversationKey: runConversationKey(task.id),
    conversationName: () => `${task.handle} ${task.title}`,
    editor: () => store,
    notifyReplies: false,
    lane: taskLane(task.id),
    laneTask: () => task.title,
    sendsQueue: options.sendsQueue,
    toolset: {
      designTools: true,
      extra: () =>
        createWorkAITools({
          store: useWorkStore,
          host: appWorkHost,
          approve: options.approve,
          tasks: true
        })
    }
  })
  conversations.set(task.id, instance)
  return instance
}
