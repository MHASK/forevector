<script setup lang="ts">
import { tv } from 'tailwind-variants'
import { computed, useTemplateRef } from 'vue'

import { providerKind } from '@open-pencil/core/constants'
import { useSelectionState } from '@open-pencil/vue/editor/selection-state'
import { useMessages } from '@open-pencil/vue/i18n'

import { agentModeCategories } from '@/app/ai/agents/acp/options'
import { revokeImagePreviewURL } from '@/app/ai/attachment/image/prepare'
import { MAX_IMAGE_ATTACHMENTS } from '@/app/ai/attachment/image/types'
// Forevector: the queue of the chat instance the panel shows.
import { injectChatInstance } from '@/app/ai/chat/instance'
import type { ChatSubmission } from '@/app/ai/chat/submission/types'
import { chatAgentOptions } from '@/app/ai/chat/thinking'
import { editorChat, useAIChat } from '@/app/ai/chat/use'
import { useComposerCompletions } from '@/components/chat/composer/useComposerCompletions'
import ChatAgentAccess from '@/components/chat/input/ChatAgentAccess.vue'
import ChatAgentModeSelect from '@/components/chat/input/ChatAgentModeSelect.vue'
import { useAttachmentDrafts } from '@/components/chat/input/useAttachments'
import ComposerAddMenu from '@/components/forevector/chat/composer/ComposerAddMenu.vue'
import ComposerModelPicker from '@/components/forevector/chat/model/ComposerModelPicker.vue'
import composerTheme from '@/theme/forevector/chat/composer'

import ChatComposer from './ChatComposer.vue'

// Forevector: the model picker names the model, so only the provider's kind is read here.
const { providerID } = useAIChat()
const chatInstance = injectChatInstance(editorChat)
const { takeBackMessages } = chatInstance.queue
/**
 * Forevector: the conversation whose draft and sent messages the composer keeps, whether anything
 * has been sent in it, and the chat's own slot for a new conversation's draft.
 */
const conversation = computed(() => chatInstance.history.current.value?.id ?? null)
const conversationEmpty = computed(() => chatInstance.history.messages.value.length === 0)
const draftSlot = chatInstance.key ?? 'editor'
const { editor, selectedIds } = useSelectionState()
const ai = useMessages('ai')

const {
  status,
  disabled = false,
  sendDisabled = false,
  dragging = false
} = defineProps<{
  status: 'ready' | 'submitted' | 'streaming' | 'error'
  disabled?: boolean
  /** Forevector: the field stays writable, its draft kept, but nothing sends, as before AI is set up. */
  sendDisabled?: boolean
  /** Whether images are being dragged over the chat, which shows where they will go. */
  dragging?: boolean
}>()

const emit = defineEmits<{
  /** `afterWork`: while the agent works, wait until it has finished (Alt+Enter). */
  submit: [submission: ChatSubmission, afterWork: boolean]
  stop: []
  interrupt: []
  error: [message: string]
}>()

const attachments = useAttachmentDrafts({
  editor,
  selectedIds,
  reportError: (message) => emit('error', message)
})
const {
  images,
  canMentionSelection,
  selectionMentions,
  openImageDialog,
  addFiles,
  removeImage,
  handlePaste,
  takeSubmission,
  restoreSubmission
} = attachments

const composer = useTemplateRef<{
  restoreDraft: (text: string) => boolean
  insert: (text: string) => void
  focus: () => void
}>('composer')
const composerUI = tv(composerTheme)()

const completions = useComposerCompletions()

/** Up on the first line takes waiting messages back to edit, their images with them. */
function takeBack(): string | null {
  const taken = takeBackMessages()
  if (taken.length === 0) return null
  for (const submission of taken) restoreSubmission(submission)
  return taken.map((submission) => submission.displayText).join('\n')
}

/** Puts back an unsent message with its attachments; releases them if newer text replaced it. */
function restoreDraft(submission: ChatSubmission): void {
  if (composer.value?.restoreDraft(submission.displayText)) restoreSubmission(submission)
  else for (const image of submission.images) revokeImagePreviewURL(image.previewURL)
}

/** Why images dropped now would not be attached, or null when they would. */
const dropRefusal = computed(() => {
  if (disabled) return ai.value.dropImagesAfterReply
  if (images.value.length >= MAX_IMAGE_ATTACHMENTS) {
    return ai.value.dropImagesLimit({ count: MAX_IMAGE_ATTACHMENTS })
  }
  return null
})

/** Attaches images dropped on the chat, unless they cannot be attached right now. */
function dropFiles(files: File[]): void {
  if (dropRefusal.value) {
    emit('error', dropRefusal.value)
    return
  }
  void addFiles(files)
}

/** Whether images can be added now, by the ＋ menu, ⌘U, a paste or a drop. */
const canAttach = computed(() => !disabled && images.value.length < MAX_IMAGE_ATTACHMENTS)

defineExpose({ restoreDraft, dropFiles, focus: () => composer.value?.focus() })

/** An ACP agent, whose mode and access the composer offers by its own names. */
const isACPProvider = computed(() => providerKind(providerID.value) === 'acp')
/** Which of the agent's options is its mode, and which is access it keeps apart from it. */
const agentCategories = computed(() => agentModeCategories(chatAgentOptions.value ?? {}))
</script>

<template>
  <ChatComposer
    ref="composer"
    :status="status"
    :disabled="disabled"
    :send-disabled="sendDisabled"
    :completions="completions"
    :take-back="takeBack"
    :conversation="conversation"
    :conversation-empty="conversationEmpty"
    :draft-slot="draftSlot"
    :drag-over="dragging && !dropRefusal"
    :can-attach="canAttach"
    @submit="(text, afterWork) => emit('submit', takeSubmission(text), afterWork)"
    @stop="emit('stop')"
    @interrupt="emit('interrupt')"
    @paste="handlePaste"
    @attach="openImageDialog()"
  >
    <!-- Forevector: Aura's attachment chips (`.ui-attachment`), the image, its name, a remove. -->
    <template v-if="images.length" #attachment>
      <span
        v-for="(image, index) in images"
        :key="image.previewURL"
        :class="composerUI.attachment()"
        data-test-id="chat-attachment"
      >
        <img :src="image.previewURL" alt="" :class="composerUI.attachmentImage()" />
        <span :class="composerUI.attachmentName()">{{ image.file.name }}</span>
        <button
          type="button"
          :class="composerUI.attachmentRemove()"
          :aria-label="ai.removeImageAttachment({ name: image.file.name })"
          @click="removeImage(index)"
        >
          <icon-lucide-x aria-hidden="true" />
        </button>
      </span>
    </template>
    <template #tools>
      <ComposerAddMenu
        :disabled="disabled"
        :can-mention="canMentionSelection"
        :can-attach="canAttach"
        @mention="composer?.insert(selectionMentions())"
        @attach="openImageDialog()"
      />
    </template>
    <template #model>
      <div class="@container flex min-w-0 items-center gap-0.5">
        <!-- Forevector: Aura's model picker, agents and models in one menu with their Effort. -->
        <ComposerModelPicker />
        <template v-if="isACPProvider">
          <ChatAgentModeSelect v-if="agentCategories.mode" :category="agentCategories.mode" />
          <ChatAgentAccess v-if="agentCategories.access" :category="agentCategories.access" />
        </template>
      </div>
    </template>
  </ChatComposer>
</template>
