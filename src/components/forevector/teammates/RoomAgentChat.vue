<script setup lang="ts">
import { ScrollAreaRoot, ScrollAreaScrollbar, ScrollAreaThumb, ScrollAreaViewport } from 'reka-ui'
import { computed, ref } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'

import type { RoomChatSession } from '@/app/forevector/teammates/room-agent/chat'
import { roomChatId } from '@/app/forevector/teammates/room-agent/chat'
import type { EntryStatus } from '@/app/forevector/teammates/room-agent/protocol'
import { threaded, useRoomAgent } from '@/app/forevector/teammates/room-agent/use-room-agent'
import ChatComposer from '@/components/chat/ChatComposer.vue'
import ChatMarkdown from '@/components/chat/ChatMarkdown.vue'
import { useScrollFollowing } from '@/components/chat/transcript/useScrollFollowing'
import { chatReplyTheme } from '@/components/chat/ui'
import AppButton from '@/components/ui/button/AppButton.vue'
import AppPlaceholder from '@/components/ui/feedback/AppPlaceholder.vue'

const { session } = defineProps<{ session: RoomChatSession }>()

const t = useMessages('collaboration')
const reply = chatReplyTheme()
const { share, sharedName, entries, remote, approve, decline, send } = useRoomAgent()

const remoteSession = computed(() =>
  session.hostPeerId === null
    ? null
    : (remote.value.find((candidate) => candidate.peerId === session.hostPeerId) ?? null)
)
const host = computed(() => session.hostPeerId === null)
const shown = computed(() =>
  threaded(host.value ? entries.value : (remoteSession.value?.entries ?? []))
)
const agent = computed(() =>
  host.value ? (sharedName.value ?? '') : (remoteSession.value?.offer.agent ?? '')
)
const paused = computed(() =>
  host.value ? (share.value?.paused ?? false) : (remoteSession.value?.offer.paused ?? false)
)
const statusLabel = computed((): Record<EntryStatus, string> => ({
  approval: t.value.promptWaitingApproval,
  queued: t.value.promptQueued,
  running: t.value.promptRunning,
  done: '',
  declined: t.value.promptDeclined
}))

const content = ref<HTMLDivElement>()
const viewportComponent = ref<{ viewportElement?: HTMLElement }>()
const viewport = computed(() => viewportComponent.value?.viewportElement)
const { arrivedState } = useScrollFollowing(
  viewport,
  content,
  computed(() => false)
)
</script>

<template>
  <!-- Forevector: a room's shared agent session in the chat's place, in the chat's own look:
       prompts as requests, the agent's answers as replies, and the chat's composer to prompt it.
       Who wrote to whom and where a prompt stands sit over each, in the transcript's muted 2xs. -->
  <div
    class="flex min-h-0 flex-1 flex-col"
    data-test-id="room-agent-chat"
    :data-host="host ? '' : (remoteSession?.offer.host ?? '')"
  >
    <ScrollAreaRoot class="relative min-h-0 flex-1">
      <ScrollAreaViewport
        ref="viewportComponent"
        class="h-full px-3 pt-3 data-overflow-end:mask-b-from-[calc(100%-2rem)] [&>div]:h-full"
        :data-overflow-end="(shown.length && !arrivedState.bottom) || undefined"
      >
        <AppPlaceholder v-if="shown.length === 0" :label="t.noPromptsYet" :ui="{ root: 'h-full' }">
          <template #icon>
            <icon-lucide-message-circle class="size-5" />
          </template>
        </AppPlaceholder>
        <div v-else ref="content" class="flex flex-col gap-3 pb-5">
          <div
            v-for="entry in shown"
            :key="entry.id"
            data-test-id="room-agent-entry"
            :data-kind="entry.kind"
            :data-status="entry.status"
            :class="entry.kind === 'prompt' ? 'flex flex-col items-end gap-1' : 'space-y-1'"
          >
            <p class="flex max-w-[85%] gap-1.5 px-1 text-2xs text-muted">
              <span class="truncate">{{
                t.promptFromTo({ from: entry.author, to: entry.to })
              }}</span>
              <span v-if="statusLabel[entry.status]" class="shrink-0"
                >· {{ statusLabel[entry.status] }}</span
              >
            </p>
            <div
              v-if="entry.kind === 'prompt'"
              class="max-w-[85%] rounded-xl rounded-ee-md bg-accent px-3 py-2 text-xs leading-relaxed break-words whitespace-pre-wrap text-on-accent"
            >
              {{ entry.text }}
            </div>
            <div v-else :class="reply.bubble()">
              <ChatMarkdown :content="entry.text" />
            </div>
            <!-- The host lets a waiting prompt through to its agent, or declines it. -->
            <div v-if="host && entry.status === 'approval'" class="flex gap-1.5">
              <AppButton
                size="xs"
                variant="ghost"
                data-test-id="room-agent-decline"
                @click="decline(entry.id)"
              >
                {{ t.declinePrompt }}
              </AppButton>
              <AppButton
                size="xs"
                color="primary"
                variant="solid"
                data-test-id="room-agent-approve"
                @click="approve(entry.id)"
              >
                {{ t.approvePrompt }}
              </AppButton>
            </div>
          </div>
        </div>
      </ScrollAreaViewport>
      <ScrollAreaScrollbar orientation="vertical" class="flex w-1.5 touch-none p-px select-none">
        <ScrollAreaThumb class="relative flex-1 rounded-full bg-muted/30" />
      </ScrollAreaScrollbar>
    </ScrollAreaRoot>
    <p v-if="paused" role="status" class="px-3 py-2 text-xs text-muted">
      {{ t.sharingPaused }}
    </p>
    <!-- The chat's composer, its draft kept per session; a paused session takes no prompt. -->
    <ChatComposer
      status="ready"
      :send-disabled="paused || !agent"
      :conversation="roomChatId(session.hostPeerId)"
      draft-slot="room-agent"
      @submit="(text) => send(session.hostPeerId, text)"
    />
  </div>
</template>
