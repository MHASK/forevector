<script setup lang="ts">
import { tv } from 'tailwind-variants'
import { computed, ref } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'

import type { ApprovalMode } from '@/app/forevector/teammates/room-agent/protocol'
import { useRoomAgent } from '@/app/forevector/teammates/room-agent/use-room-agent'
import RoomAgentTranscript from '@/components/forevector/teammates/RoomAgentTranscript.vue'
import AppButton from '@/components/ui/button/AppButton.vue'
import AppInput from '@/components/ui/input/AppInput.vue'
import AppSelect from '@/components/ui/select/AppSelect.vue'
import sharePopoverTheme from '@/theme/forevector/share-popover'

const t = useMessages('collaboration')
const ui = tv(sharePopoverTheme)()
const {
  localAgents,
  share,
  sharedName,
  entries,
  remote,
  shareAgent,
  stopSharing,
  setPaused,
  setApproval,
  approve,
  decline,
  send
} = useRoomAgent()

const drafts = ref<Record<string, string>>({})
const OWN = 'own'

const approvalOptions = computed(() => [
  { value: 'first' as const, label: t.value.approveFirst },
  { value: 'every' as const, label: t.value.approveEvery },
  { value: 'none' as const, label: t.value.approveNone }
])
const approval = computed({
  get: (): ApprovalMode => share.value?.approval ?? 'first',
  set: (value: ApprovalMode) => setApproval(value)
})

function submit(key: string, hostPeerId: string | null) {
  const text = drafts.value[key]?.trim()
  if (!text) return
  send(hostPeerId, text)
  drafts.value = { ...drafts.value, [key]: '' }
}
</script>

<template>
  <!-- Forevector: Share's own section, 12 below its footnote in the popover's 12/16 type and
       32px controls, without a dividing line. -->
  <section class="mt-3" data-test-id="room-agent">
    <div class="mb-1.5 text-xs leading-4 font-medium text-gray-1">{{ t.sharedAgent }}</div>

    <!-- Sessions others in the room share: their transcript, and a box to prompt their agent. -->
    <div
      v-for="session in remote"
      :key="session.peerId"
      class="mb-3"
      data-test-id="room-agent-remote"
      :data-host="session.offer.host"
    >
      <p class="mb-1.5 text-xs leading-4 text-gray-2">
        {{ t.sharedBy({ agent: session.offer.agent ?? '', host: session.offer.host }) }}
        <template v-if="session.offer.paused">· {{ t.sharingPaused }}</template>
      </p>
      <RoomAgentTranscript :entries="session.entries" />
      <div class="flex items-center gap-1.5">
        <AppInput
          v-model="drafts[session.peerId]"
          tone="panel"
          size="md"
          class="min-w-0 flex-1 rounded-[0.46875rem] text-xs"
          :placeholder="t.askAgent({ agent: session.offer.agent ?? '' })"
          :disabled="session.offer.paused"
          data-test-id="room-agent-prompt"
          @enter="submit(session.peerId, session.peerId)"
        />
        <AppButton
          variant="outline"
          size="md"
          :class="ui.control()"
          :disabled="session.offer.paused"
          data-test-id="room-agent-send"
          @click="submit(session.peerId, session.peerId)"
        >
          {{ t.sendPrompt }}
        </AppButton>
      </div>
    </div>

    <!-- The agent this app shares: approvals, its transcript, a box to prompt it, and the controls. -->
    <div v-if="share" data-test-id="room-agent-hosted" :data-paused="share.paused">
      <p class="mb-1.5 text-xs leading-4 text-gray-2">
        {{ t.sharingYourAgent({ agent: sharedName ?? '' }) }}
        <template v-if="share.paused">· {{ t.sharingPaused }}</template>
      </p>
      <div class="mb-1.5" data-test-id="room-agent-approval" :data-approval="approval">
        <AppSelect
          v-model="approval"
          :label="t.promptApproval"
          :options="approvalOptions"
          size="md"
          :ui="{ trigger: 'w-full rounded-[0.46875rem] text-xs' }"
        />
      </div>
      <RoomAgentTranscript :entries="entries" host @approve="approve" @decline="decline" />
      <div class="flex items-center gap-1.5">
        <AppInput
          v-model="drafts[OWN]"
          tone="panel"
          size="md"
          class="min-w-0 flex-1 rounded-[0.46875rem] text-xs"
          :placeholder="t.askAgent({ agent: sharedName ?? '' })"
          data-test-id="room-agent-own-prompt"
          @enter="submit(OWN, null)"
        />
        <AppButton
          variant="outline"
          size="md"
          :class="ui.control()"
          data-test-id="room-agent-own-send"
          @click="submit(OWN, null)"
        >
          {{ t.sendPrompt }}
        </AppButton>
      </div>
      <div class="mt-1.5 flex justify-end gap-1.5">
        <AppButton
          variant="ghost"
          :class="ui.ghost()"
          data-test-id="room-agent-pause"
          @click="setPaused(!share.paused)"
        >
          {{ share.paused ? t.resumeSharing : t.pauseSharing }}
        </AppButton>
        <AppButton
          variant="ghost"
          :class="ui.ghost()"
          data-test-id="room-agent-stop"
          @click="stopSharing"
        >
          {{ t.stopSharingAgent }}
        </AppButton>
      </div>
    </div>

    <!-- Our agents that work in this file, any of which we may share with the room. -->
    <template v-else>
      <p class="mb-1.5 text-xs leading-4 text-gray-2">
        {{ localAgents.length ? t.shareAgentHint : t.noAgentToShare }}
      </p>
      <div
        v-for="agent in localAgents"
        :key="agent.id"
        class="flex items-center justify-between gap-2"
      >
        <span class="truncate text-xs text-gray-1">{{ agent.name }}</span>
        <AppButton
          variant="outline"
          :class="ui.control({ class: 'h-6' })"
          data-test-id="room-agent-share"
          :data-agent="agent.name"
          @click="shareAgent(agent.id)"
        >
          {{ t.shareAgent }}
        </AppButton>
      </div>
    </template>
  </section>
</template>
