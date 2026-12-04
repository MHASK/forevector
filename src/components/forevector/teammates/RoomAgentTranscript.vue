<script setup lang="ts">
import { computed } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'

import type { EntryStatus, TranscriptEntry } from '@/app/forevector/teammates/room-agent/protocol'
import { threaded } from '@/app/forevector/teammates/room-agent/use-room-agent'
import AppButton from '@/components/ui/button/AppButton.vue'

const { entries, host = false } = defineProps<{
  entries: readonly TranscriptEntry[]
  host?: boolean
}>()
const emit = defineEmits<{ approve: [id: string]; decline: [id: string] }>()

const t = useMessages('collaboration')
const shown = computed(() => threaded(entries))
const statusLabel = computed((): Record<EntryStatus, string> => ({
  approval: t.value.promptWaitingApproval,
  queued: t.value.promptQueued,
  running: t.value.promptRunning,
  done: '',
  declined: t.value.promptDeclined
}))
</script>

<template>
  <p v-if="entries.length === 0" class="mb-1.5 text-2xs text-muted">{{ t.noPromptsYet }}</p>
  <!-- Each prompt with the agent's answers under it, each saying who wrote to whom: "Nblessing → Claude Code · Mo". -->
  <ol v-else class="mb-1.5 max-h-48 overflow-y-auto" data-test-id="room-agent-transcript">
    <li
      v-for="entry in shown"
      :key="entry.id"
      class="border-b border-border py-1.5 last:border-b-0"
      data-test-id="room-agent-entry"
      :data-kind="entry.kind"
      :data-status="entry.status"
    >
      <div class="flex items-baseline justify-between gap-2 text-2xs text-muted">
        <span class="truncate">{{ t.promptFromTo({ from: entry.author, to: entry.to }) }}</span>
        <span v-if="statusLabel[entry.status]" class="shrink-0">
          {{ statusLabel[entry.status] }}
        </span>
      </div>
      <p class="text-xs break-words whitespace-pre-wrap text-surface">{{ entry.text }}</p>
      <!-- The host lets a waiting prompt through to its agent, or declines it. -->
      <div v-if="host && entry.status === 'approval'" class="mt-1 flex justify-end gap-1.5">
        <AppButton
          variant="ghost"
          data-test-id="room-agent-decline"
          @click="emit('decline', entry.id)"
        >
          {{ t.declinePrompt }}
        </AppButton>
        <AppButton
          color="primary"
          variant="solid"
          data-test-id="room-agent-approve"
          @click="emit('approve', entry.id)"
        >
          {{ t.approvePrompt }}
        </AppButton>
      </div>
    </li>
  </ol>
</template>
