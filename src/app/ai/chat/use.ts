// Forevector: the editor's chat is one chat instance (`instance.ts`); Home's agent pane and each
// agent run have their own.
import { createChatInstance } from '@/app/ai/chat/instance'
import { propertiesTab } from '@/app/ai/chat/panel'
import { editorMessageQueue } from '@/app/ai/chat/queue'
import {
  apiKeyStatus,
  browserCredentialsRemembered,
  customAPIType,
  customBaseURL,
  customModelID,
  isConfigured,
  maxOutputTokens,
  modelID,
  providerDef,
  providerID,
  resolveAPIKey,
  setAPIKey
} from '@/app/ai/chat/storage'
import {
  pexelsKeyStatus,
  unsplashKeyStatus,
  setPexelsKey,
  setUnsplashKey,
  setRememberCredentials
} from '@/app/settings/credentials/media'

/** The editor's chat, on the document in front, its conversations keyed by that document. */
export const editorChat = createChatInstance({ queue: editorMessageQueue })
const { history } = editorChat

export function useAIChat() {
  return {
    providerID,
    providerDef,
    apiKeyStatus,
    browserCredentialsRemembered,
    setAPIKey,
    resolveAPIKey,
    modelID,
    customBaseURL,
    customModelID,
    customAPIType,
    maxOutputTokens,
    pexelsKeyStatus,
    setPexelsKey,
    setRememberCredentials,
    unsplashKeyStatus,
    setUnsplashKey,
    activeTab: propertiesTab,
    isConfigured,
    history,
    ensureChat: editorChat.ensureChat,
    resetChat: editorChat.resetChat,
    compactAgent: editorChat.compactAgent,
    chatFailure: editorChat.failure,
    clearChatFailure: editorChat.clearFailure
  }
}
