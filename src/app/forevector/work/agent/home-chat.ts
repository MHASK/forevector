/**
 * Forevector: the chat in Home's agent pane, after Aura's conversation beside Home
 * (`components/home/useHomeAura.ts`): one per place Home shows, `home:<serverId>:<workspaceId>`
 * for a team, else `home:device`, with the work tools and no document of its own. A run's
 * conversation picked to read ("Open conversation") takes the pane's place until the person goes
 * back to Home's own.
 */
import { shallowRef } from 'vue'

import { createChatInstance, type AIChatInstance } from '@/app/ai/chat/instance'
import { designModelProfile } from '@/app/ai/models'
import { getActiveEditorStore } from '@/app/editor/active-store'
import type { EditorStore } from '@/app/editor/session'
import { getTabsSnapshot } from '@/app/tabs'

import { createWorkAITools } from '../tools/ai'
import { appWorkHost } from '../tools/app-host'
import { useWorkStore } from '../use'
import { requestApproval } from './approvals'
import { revealAgentPane } from './pane'
import { renderHomePrompt } from './prompts'
import { runConversation } from './runs'

export const HOME_DEVICE_CONVERSATION = 'home:device'

/** The key of Home's chat for a team's workspace on a server, or for this device. */
export function homeConversationKey(serverId: string | null, workspaceId: string | null): string {
  return serverId && workspaceId ? `home:${serverId}:${workspaceId}` : HOME_DEVICE_CONVERSATION
}

/** Home's own editor, which has no document: the chat's tools never reach one through it. */
function homeStore(): EditorStore {
  return getTabsSnapshot().find((tab) => tab.kind === 'home')?.store ?? getActiveEditorStore()
}

const homeChats = new Map<string, AIChatInstance>()

/** Home's chat for `key`, made the first time it is asked for. */
export function homeChat(key: string, context: () => { project?: string } = () => ({})) {
  let instance = homeChats.get(key)
  if (instance) return instance
  instance = createChatInstance({
    conversationKey: key,
    conversationName: () => 'Home',
    editor: homeStore,
    toolset: {
      designTools: false,
      extra: () =>
        createWorkAITools({
          store: useWorkStore,
          host: appWorkHost,
          approve: (approval, call) =>
            requestApproval({
              ...call,
              agent: designModelProfile.value?.name ?? 'Agent',
              approval
            })
        }),
      instructions: () => renderHomePrompt(context())
    }
  })
  homeChats.set(key, instance)
  return instance
}

/** The run whose conversation the pane shows in place of Home's own, if any. */
export const paneRun = shallowRef<string | null>(null)

/** Shows a run's conversation in the agent pane, on Home. False when it is not on this device. */
export function showRunConversation(taskId: string): boolean {
  if (!runConversation(taskId)) return false
  paneRun.value = taskId
  revealAgentPane()
  return true
}

/** Back to Home's own conversation. */
export function showHomeConversation(): void {
  paneRun.value = null
}
